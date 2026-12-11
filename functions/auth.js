const { onCall } = require("firebase-functions/v2/https");
const { getAuth } = require("firebase-admin/auth");
const { FieldValue } = require("firebase-admin/firestore");
const { db, ROLES } = require("./lib/config");
const { failIf } = require("./lib/helpers");
const { audit } = require("./lib/audit");
const { enforceRateLimit } = require("./lib/rateLimit");

//Copies the role from the profile into the login token. The profile role can't be edited by users
exports.syncRole = onCall(async (request) => {
    failIf(!request.auth, "unauthenticated", "Please log in again.");
    const uid = request.auth.uid;
    await enforceRateLimit(uid, "syncRole");

    const profile = (await db.doc(`users/${uid}`).get()).data();
    failIf(!ROLES.includes(profile?.role), "failed-precondition", "Profile not found.");
    if (request.auth.token.role !== profile.role) {
        await getAuth().setCustomUserClaims(uid, { role: profile.role });
        await audit({ actorId: uid, action: "role.sync", targetType: "user", targetId: uid, details: { from: request.auth.token.role ?? null, to: profile.role } });
    }

    //The address can change through the verification link (typo at registration): the stored copies follow the login
    const email = request.auth.token.email;
    if (email && profile.email !== email) {
        await db.doc(`users/${uid}`).update({ email, updatedAt: FieldValue.serverTimestamp() });
        const privateRef = db.doc(`trainers/${uid}/private/profile`);
        if ((await privateRef.get()).exists) await privateRef.update({ email });
    }
    return { role: profile.role };
});