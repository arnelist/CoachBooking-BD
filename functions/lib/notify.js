const { FieldValue, Timestamp } = require("firebase-admin/firestore");
const { db, NOTIFICATION_TTL_DAYS } = require("./config");
const { sendPush } = require("./push");
const { sendEmail } = require("./email");

const ALREADY_EXISTS = 6; //Firestore error code

//Creates the in-app notification, then sends the push. The document ID is the event ID,
//so a retried trigger cannot notify the user twice. Returns false if the event was already handled
async function notify(uid, { id, kind, title, body, data = {}, email }) {
    try {
        await db.doc(`users/${uid}/notifications/${id}`).create({
            kind, title, body, data,
            readAt: null,
            createdAt: FieldValue.serverTimestamp(),
            deleteAt: Timestamp.fromMillis(Date.now() + NOTIFICATION_TTL_DAYS * 24 * 60 * 60 * 1000),
        });
    } catch (e) {
        if (e.code === ALREADY_EXISTS) return false;
        throw e;
    }
    await sendPush(uid, kind, { title, body, data });
    if (email) {
        await sendEmail(uid, email);
    }
    return true;
}

module.exports = { notify };