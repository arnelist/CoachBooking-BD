const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { getAuth } = require("firebase-admin/auth");
const { db, ROLES } = require("./lib/config");

//Copies the role from the profile into the login token. The profile role can't be edited by users
exports.syncRole = onCall(async (request) => {
    if (!request.auth) throw new HttpsError("unauthenticated", "Please log in again.");
    const uid = request.auth.uid;

    const profile = (await db.doc(`users/${uid}`).get()).data();
    if (!ROLES.includes(profile?.role)) {
        throw new HttpsError("failed-precondition", "Profile not found.");
    }
    if (request.auth.token.role !== profile.role) {
        await getAuth().setCustomUserClaims(uid, { role: profile.role });
    }
    return { role: profile.role };
});