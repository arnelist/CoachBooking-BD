const { onCall } = require("firebase-functions/v2/https");
const { Timestamp } = require("firebase-admin/firestore");
const { db, STRIPE_SECRET_KEY } = require("./lib/config");
const { requireRole, requireVerifiedEmail, failIf } = require("./lib/helpers");
const { enforceRateLimit } = require("./lib/rateLimit");
const { getAuth } = require("firebase-admin/auth");
const { removeClientData } = require("./lib/clients");
const { audit } = require("./lib/audit");

//Timestamps become ISO strings, so the exported JSON is readable
function plain(value) {
    if (value instanceof Timestamp) return value.toDate().toISOString();
    if (Array.isArray(value)) return value.map(plain);
    if (value && typeof value === "object") {
        return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, plain(v)]));
    }
    return value;
}
const rows = (snap) => snap.docs.map((d) => ({ id: d.id, ...plain(d.data()) }));

exports.exportMyData = onCall(async (request) => {
    const uid = requireRole(request, "client", "Only clients can export their data.");
    requireVerifiedEmail(request);
    await enforceRateLimit(uid, "exportMyData");

    const profile = await db.doc(`users/${uid}`).get();
    failIf(!profile.exists, "not-found", "Profile not found.");
    const own = (collection) => db.collection(collection).where("clientId", "==", uid).get();

    const [reservations, packages, ledger, conversations, tickets, notifications, reviews, waitlist] = await Promise.all([
        own("reservations"),
        own("creditPackages"),
        own("creditLedger"),
        own("conversations"),
        db.collection("tickets").where("userId", "==", uid).get(),
        db.collection(`users/${uid}/notifications`).get(),
        own("reviews"),
        own("waitlist"),
    ]);

    //Messages and ticket messages are sub-collections
    const withChildren = (parents, child) => Promise.all(parents.docs.map(async (d) => ({
        id: d.id, ...plain(d.data()), [child]: rows(await d.ref.collection(child).get()),
    })));

    return {
        exportedAt: new Date().toISOString(),
        profile: { id: uid, ...plain(profile.data()) },
        reservations: rows(reservations),
        creditPackages: rows(packages),
        creditLedger: rows(ledger),
        conversations: await withChildren(conversations, "messages"),
        tickets: await withChildren(tickets, "ticketMessages"),
        notifications: rows(notifications),
        reviews: rows(reviews),
        waitlist: rows(waitlist),
    };
});

exports.deleteAccount = onCall({ secrets: [STRIPE_SECRET_KEY], timeoutSeconds: 300 }, async (request) => {
    const uid = requireRole(request, "client", "Only clients can delete their account here.");
    failIf(request.data?.confirm !== "DELETE", "invalid-argument", "Type DELETE to confirm.");
    //Recent login: the token must have been issued by a login within the last 5 minutes
    failIf(Date.now() / 1000 - request.auth.token.auth_time > 300, "failed-precondition", "Please log in again to delete your account.");
    await enforceRateLimit(uid, "deleteAccount");

    await removeClientData(uid, { actorId: uid, action: "account.delete" });
    await getAuth().deleteUser(uid);
    await audit({ actorId: uid, action: "account.delete", targetType: "user", targetId: uid });
    return { ok: true };
});