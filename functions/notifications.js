const crypto = require("crypto");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { FieldValue, Timestamp } = require("firebase-admin/firestore");
const { db, EXPO_TOKEN_PATTERN, MAX_DEVICES_PER_USER, DEVICE_TTL_DAYS } = require("./lib/config");
const { deleteDocs } = require("./lib/helpers");
const { enforceRateLimit } = require("./lib/rateLimit");

//The document ID is a hash of the token, so registering the same phone twice only refreshes it
const deviceId = (token) => 
    crypto.createHash("sha256").update(token).digest("hex").slice(0, 32);

function requireToken(request) {
    if (!request.auth) throw new HttpsError("unauthenticated", "Please log in again.");
    const token = request.data?.token;
    if (typeof token !== "string" || !EXPO_TOKEN_PATTERN.test(token)) {
        throw new HttpsError("invalid-argument", "Push token is not valid.");
    }
    return token;
}

exports.registerPushToken = onCall(async (request) => {
    const token = requireToken(request);
    const uid = request.auth.uid;
    await enforceRateLimit(uid, "registerPushToken");
    const platform = request.data?.platform === "ios" ? "ios" : "android";

    //Phone that another acc used before must stop notifying that acc
    const sameToken = await db.collectionGroup("devices").where("token", "==", token).get();
    await deleteDocs(sameToken.docs.filter((d) => d.ref.parent.parent.id !== uid));

    //At most 5 devices per user, oldest ones are dropped
    const own = db.collection(`users/${uid}/devices`);
    const existing = await own.orderBy("updatedAt").get();
    const ref = own.doc(deviceId(token));
    if (!existing.docs.some((d) => d.id === ref.id) && existing.size >= MAX_DEVICES_PER_USER) {
        await deleteDocs(existing.docs.slice(0, existing.size - MAX_DEVICES_PER_USER + 1));
    }
    await ref.set({
        token,
        platform,
        updatedAt: FieldValue.serverTimestamp(),
        //Every app start refreshes this, so only phones that are no longer used expire
        deleteAt: Timestamp.fromMillis(Date.now() + DEVICE_TTL_DAYS * 24 * 3600 * 1000),
    });
    return { ok: true };
});

exports.unregisterPushToken = onCall(async (request) => {
    const token = requireToken(request);
    await db.doc(`users/${request.auth.uid}/devices/${deviceId(token)}`).delete();
    return { ok: true };
});
