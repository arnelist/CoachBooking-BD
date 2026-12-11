const { FieldValue } = require("firebase-admin/firestore");
const { getStorage } = require("firebase-admin/storage");
const { HttpsError } = require("firebase-functions/v2/https");
const { db, DELETED_TRAINER_NAME } = require("./config");
const { refundReservation } = require("./payments");
const { refundPackage } = require("./packages");
const { notify } = require("./notify");
const { releaseHold, cancelConfirmedReservation } = require("./holds");
const { deleteDocs } = require("./helpers");
const { audit } = require("./audit");

const TRAINER_REMOVED_REASON = "The trainer is no longer available.";

//Removes everything a trainer owns (timeslots, reservations, CV, trainer profile) after the money is returned.
//The login account and users/{uid} stay, the caller decides what happens to them.
//Used when a trainer is deleted and when a trainer becomes an administrator. Returns the refunded package money in cents
async function removeTrainerData(trainerId, { adminId, action }) {
    const trainerRef = db.doc(`trainers/${trainerId}`);
    const failed = (message) => audit({ actorId: adminId, action, targetType: "trainer", targetId: trainerId, outcome: "failed" })
        .then(() => { throw new HttpsError("unavailable", message); });

    //1. No new bookings
    if ((await trainerRef.get()).exists) {
        await trainerRef.update({ active: false, updatedAt: FieldValue.serverTimestamp() });
    }

    const reservationsQuery = db.collection("reservations").where("trainerId", "==", trainerId);

    //2. Unfinished payments are cancelled, future ones are refunded
    const now = Date.now();
    for (const d of (await reservationsQuery.get()).docs) {
        const r = d.data();
        try {
            if (r.status === "pending") {
                await releaseHold(d.id, "cancelled");
            } else if (r.status === "confirmed" && r.startAt.toMillis() > now) {
                await cancelConfirmedReservation(d.id, () => {}, { cancelReason: TRAINER_REMOVED_REASON });
            }
        } catch (e) {
            //Status changed meanwhile (e.g. client cancelled himself) - nothing to do
            if (e.code !== "failed-precondition") throw e;
        }
    }

    //3. Data is deleted only after money is actually returned
    const unrefunded = await reservationsQuery
        .where("status", "==", "cancelled")
        .where("paymentStatus", "in", ["paid", "credit"]) //a credit that was not returned counts too
        .get();
    try {
        for (const d of unrefunded.docs) await refundReservation(d.id);
    } catch (e) {
        console.error("Refund failed while removing trainer data", trainerId, e);
        await failed("Some payments could not be refunded. The trainer is deactivated, please try again later.");
    }

    let refundedPackageCents = 0;
    const packages = await db.collection("creditPackages")
        .where("trainerId", "==", trainerId).where("status", "==", "active").get();
    try {
        for (const d of packages.docs) {
            const amountCents = await refundPackage(d.id);
            refundedPackageCents += amountCents;
            if (amountCents > 0) {
                await notify(d.data().clientId, {
                    id: `packagerefund_${d.id}`, kind: "reservation", title: "Credits refunded",
                    body: `${(amountCents / 100).toFixed(2)} EUR for your unused sessions`, data: { type: "account" },
                });
            }
        }
    } catch (e) {
        console.error("Package refund failed while removing trainer data", trainerId, e);
        await failed("Some package payments could not be refunded. The trainer is deactivated, please try again later.");
    }

    //4. Trainer data
    await deleteDocs((await reservationsQuery.get()).docs);
    await deleteDocs((await db.collection("timeslots").where("trainerId", "==", trainerId).get()).docs);
    //Weekly template, waitlist entries and the reviews of the trainer (they carry client names)
    await db.doc(`scheduleTemplates/${trainerId}`).delete();
    for (const collection of ["waitlist", "reviews"]) {
        await deleteDocs((await db.collection(collection).where("trainerId", "==", trainerId).get()).docs);
    }
    //Chat history is kept for the client (retention policy is not decided yet), only the trainer's name is removed
    const writer = db.bulkWriter();
    (await db.collection("conversations").where("trainerId", "==", trainerId).get()).docs
        .forEach((d) => writer.update(d.ref, { trainerName: DELETED_TRAINER_NAME }));
    await writer.close();
    await getStorage().bucket().file(`trainers/${trainerId}/cv.pdf`).delete({ ignoreNotFound: true });
    //Sub-collections are not deleted together with the parent document
    await trainerRef.collection("private").doc("profile").delete();
    await trainerRef.delete();
    return refundedPackageCents;
}

module.exports = { removeTrainerData };
