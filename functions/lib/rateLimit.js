const { HttpsError } = require("firebase-functions/v2/https");
const { Timestamp } = require("firebase-admin/firestore");
const { db, RATE_LIMITS } = require("./config");

//Counts the calls of one user in a time window. Too many calls are rejected before any work is done.
//The counter document is removed by a Firestore TTL policy (rateLimits.deleteAt)
async function enforceRateLimit(uid, action) {
    const { max, seconds } = RATE_LIMITS[action];
    const ref = db.doc(`rateLimits/${uid}_${action}`);

    await db.runTransaction(async (tx) => {
        const now = Date.now();
        const data = (await tx.get(ref)).data();
        const inWindow = data && data.windowStart.toMillis() + seconds * 1000 > now;
        const count = inWindow ? data.count : 0;
        if (count >= max) {
            throw new HttpsError("resource-exhausted", "Too many requests. Please wait a moment and try again.");
        }
        tx.set(ref, {
            count: count + 1,
            windowStart: inWindow ? data.windowStart : Timestamp.fromMillis(now),
            deleteAt: Timestamp.fromMillis(now + seconds * 1000 + 3600 * 1000),
        });
    });
}

module.exports = { enforceRateLimit };
