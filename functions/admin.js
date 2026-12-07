const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { FieldValue } = require("firebase-admin/firestore");
const { getAuth } = require("firebase-admin/auth");
const { getStorage } = require("firebase-admin/storage");
const { db, STRIPE_SECRET_KEY, DELETED_TRAINER_NAME } = require("./lib/config");
const { refundReservation } = require("./lib/payments");
const { refundPackage } = require("./lib/packages");
const { notify } = require("./lib/notify");
const { releaseHold, cancelConfirmedReservation } = require("./lib/holds");
const { deleteDocs, requireRole } = require("./lib/helpers");
const { audit } = require("./lib/audit");

const TRAINER_REMOVED_REASON = "The trainer is no longer available.";

//Admin deleted trainer (includes acc and reservations)
//Future paid reservations are refunded
exports.deleteTrainer = onCall(
    { secrets: [STRIPE_SECRET_KEY], timeoutSeconds: 300 },
    async (request) => {
        const adminId = requireRole(request, "admin", "Only administrators can delete trainers.");
        const trainerId = request.data?.trainerId;
        if (typeof trainerId !== "string" || trainerId === "") {
            throw new HttpsError("invalid-argument", "Trainer is missing.");
        }

        const trainerRef = db.doc(`trainers/${trainerId}`);
        const userRef = db.doc(`users/${trainerId}`);
        const [trainerSnap, userSnap] = await Promise.all([trainerRef.get(), userRef.get()]);
        //Also works when a previous attempt deleted only part of the data
        if (!trainerSnap.exists && userSnap.data()?.role !== "trainer") {
            throw new HttpsError("not-found", "Trainer not found.");
        }

        //1. No new bookings
        if (trainerSnap.exists) {
            await trainerRef.update({ active: false, updatedAt: FieldValue.serverTimestamp() });
        }

        const reservationsQuery = db.collection("reservations").where("trainerId", "==", trainerId);

        //2. Unfinished payments are cancelled, future ones are refunded
        const reservations = await reservationsQuery.get();
        const now = Date.now();
        for (const d of reservations.docs) {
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
            .where("paymentStatus", "==", "paid")
            .get();
        try {
            for (const d of unrefunded.docs) await refundReservation(d.id);
        } catch (e) {
            console.error("Refund failed while deleting trainer", trainerId, e);
            await audit({ actorId: adminId, action: "trainer.delete", targetType: "trainer", targetId: trainerId, outcome: "failed" });
            throw new HttpsError(
                "unavailable",
                "Some payments could not be refunded. The trainer is deactivated, please try again later."
            );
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
            console.error("Package refund failed while deleting trainer", trainerId, e);
            await audit({ actorId: adminId, action: "trainer.delete", targetType: "trainer", targetId: trainerId, outcome: "failed" });
            throw new HttpsError(
                "unavailable",
                "Some package payments could not be refunded. The trainer is deactivated, please try again later."
            );
        }

        //4. Trainer data
        await deleteDocs((await reservationsQuery.get()).docs);
        await deleteDocs((await db.collection("timeslots").where("trainerId", "==", trainerId).get()).docs);
        //Chat history is kept for the client (retention policy is not decided yet), only the trainer's name is removed
        const conversations = await db.collection("conversations").where("trainerId", "==", trainerId).get();
        const writer = db.bulkWriter();
        conversations.docs.forEach((d) => writer.update(d.ref, { trainerName: DELETED_TRAINER_NAME }));
        await writer.close();
        await getStorage().bucket().file(`trainers/${trainerId}/cv.pdf`).delete({ ignoreNotFound: true });
        try {
            await getAuth().deleteUser(trainerId);
        } catch (e) {
            if (e.code !== "auth/user-not-found") throw e;
        }
        //Sub-collections are not deleted together with the parent document
        await trainerRef.collection("private").doc("profile").delete();
        await Promise.all([trainerRef.delete(), userRef.delete()]);

        await audit({
            actorId: adminId, action: "trainer.delete", targetType: "trainer", targetId: trainerId,
            details: { refundedPackageCents },
        });
        return { ok: true };
    }
);
