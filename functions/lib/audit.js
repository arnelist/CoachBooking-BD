const { Timestamp, FieldValue } = require("firebase-admin/firestore");
const { db, AUDIT_KEEP_DAYS } = require("./config");

//Append-only record of an administrator action. Only IDs are stored, never names, emails or payment data.
//A fixed id (the event id of a trigger) makes a retried event write the entry only once
async function audit({ id, actorId, action, targetType, targetId, outcome = "success", details = {} }) {
    const ref = id ? db.doc(`auditLog/${id}`) : db.collection("auditLog").doc();
    await ref.create({
        actorId, action, targetType, targetId, outcome, details,
        createdAt: FieldValue.serverTimestamp(),
        deleteAt: Timestamp.fromMillis(Date.now() + AUDIT_KEEP_DAYS * 24 * 3600 * 1000),
    }).catch((e) => {
        //A retry of the same event: the entry exists already
        if (e.code !== 6) throw e;
    });
}

module.exports = { audit };