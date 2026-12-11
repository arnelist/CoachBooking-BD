const { getStorage } = require("firebase-admin/storage");
const { HttpsError } = require("firebase-functions/v2/https");
const { db, DELETED_USER_NAME } = require("./config");
const { refundReservation } = require("./payments");
const { refundPackage } = require("./packages");
const { releaseHold, cancelConfirmedReservation } = require("./holds");
const { deleteDocs } = require("./helpers");
const { audit } = require("./audit");
const { closeOffer } = require("./waitlist");

//Removes everything a client owns after the money is returned. The login account is deleted by the caller.
//Every step can be repeated, so a failed attempt is simply tried again
async function removeClientData(clientId, { actorId, action }) {
    const failed = (message) => audit({ actorId, action, targetType: "user", targetId: clientId, outcome: "failed" })
        .then(() => { throw new HttpsError("unavailable", message); });

    //1. Mark the account, so the app can show it as being deleted
    await db.doc(`users/${clientId}`).set({ deleting: true }, { merge: true });

    const reservationsQuery = db.collection("reservations").where("clientId", "==", clientId);

    //2. Unfinished payments are cancelled, future confirmed reservations are cancelled with a refund
    const now = Date.now();
    for (const d of (await reservationsQuery.get()).docs) {
        const r = d.data();
        try {
            if (r.status === "pending") {
                await releaseHold(d.id, "cancelled");
            } else if (r.status === "confirmed" && r.startAt.toMillis() > now) {
                await cancelConfirmedReservation(d.id, () => {});
            }
        } catch (e) {
            if (e.code !== "failed-precondition") throw e;
        }
    }

    //3. Money first: nothing is deleted before the refunds went through
    try {
        const unrefunded = await reservationsQuery.where("status", "==", "cancelled").where("paymentStatus", "in", ["paid", "credit"]).get();
        for (const d of unrefunded.docs) await refundReservation(d.id);
        const packages = await db.collection("creditPackages").where("clientId", "==", clientId).where("status", "==", "active").get();
        for (const d of packages.docs) await refundPackage(d.id);
    } catch (e) {
        console.error("Refund failed while removing client data", clientId, e);
        await failed("Some payments could not be refunded. Please try again later.");
    }

    //4. Names are anonymized, the records stay for the trainer and for accounting
    const writer = db.bulkWriter();
    for (const d of (await reservationsQuery.get()).docs) {
        const { trainerId, clientName } = d.data();
        writer.update(d.ref, { clientName: DELETED_USER_NAME });
        //The trainer's notifications quote the name too (booking, cancellation, messages). The conversation ID is the reservation ID
        if (clientName === DELETED_USER_NAME) continue;
        const notifications = db.collection(`users/${trainerId}/notifications`);
        const hits = [
            ...(await notifications.where("data.reservationId", "==", d.id).get()).docs,
            ...(await notifications.where("data.conversationId", "==", d.id).get()).docs,
        ];
        const hide = (text) => text.split(clientName).join(DELETED_USER_NAME);
        hits.forEach((n) => writer.update(n.ref, { title: hide(n.data().title), body: hide(n.data().body) }));
    }
    (await db.collection("conversations").where("clientId", "==", clientId).get()).docs
        .forEach((d) => writer.update(d.ref, { clientName: DELETED_USER_NAME }));
    await writer.close();

    //4b. Reviews keep their rating (the trainer's average stays right) but lose the name and the comment
    for (const d of (await db.collection("reviews").where("clientId", "==", clientId).get()).docs) {
        await d.ref.update({ clientName: DELETED_USER_NAME, comment: "", clientId: DELETED_USER_NAME });
    }
    //The client's chat messages and photos are deleted, the conversation stays for the trainer without the preview
    const bucket = getStorage().bucket();
    for (const c of (await db.collection("conversations").where("clientId", "==", clientId).get()).docs) {
        for (const m of (await c.ref.collection("messages").where("senderId", "==", clientId).get()).docs) {
            await bucket.file(`chats/${c.id}/${m.id}.jpg`).delete({ ignoreNotFound: true });
            await m.ref.delete();
        }
        await c.ref.update({ lastMessage: "", clientId: DELETED_USER_NAME });
    }

    //5. Own data (sub-collections are not deleted together with the parent document)
    await getStorage().bucket().file(`avatars/${clientId}/avatar.jpg`).delete({ ignoreNotFound: true });
    //An offered time goes to the next client in the queue, the other entries are simply deleted
    const entries = await db.collection("waitlist").where("clientId", "==", clientId).get();
    for (const d of entries.docs) {
        if (d.data().status === "offered") await closeOffer(d.data().timeslotId, clientId);
    }
    await deleteDocs((await db.collection("waitlist").where("clientId", "==", clientId).get()).docs);
    await deleteDocs((await db.collection("photoAccess").where("clientId", "==", clientId).get()).docs);
    await deleteDocs((await db.collection(`users/${clientId}/devices`).get()).docs);
    await deleteDocs((await db.collection(`users/${clientId}/notifications`).get()).docs);
    for (const t of (await db.collection("tickets").where("userId", "==", clientId).get()).docs) {
        await deleteDocs((await t.ref.collection("ticketMessages").get()).docs);
        await t.ref.delete();
    }
    await db.doc(`users/${clientId}`).delete();
}

module.exports = { removeClientData };