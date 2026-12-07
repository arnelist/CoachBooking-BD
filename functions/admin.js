const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { FieldValue } = require("firebase-admin/firestore");
const { getAuth } = require("firebase-admin/auth");
const { db, STRIPE_SECRET_KEY } = require("./lib/config");
const { refundReservation } = require("./lib/payments");
const { cancelConfirmedReservation } = require("./lib/holds");
const { removeTrainerData } = require("./lib/trainers");
const { requireRole } = require("./lib/helpers");
const { audit } = require("./lib/audit");
const { getStorage } = require("firebase-admin/storage");

const requiredText = (value, max) => typeof value === "string" && value.trim() !== "" && value.trim().length <= max;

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

        const [trainerSnap, userSnap] = await Promise.all([
            db.doc(`trainers/${trainerId}`).get(),
            db.doc(`users/${trainerId}`).get(),
        ]);
        //Also works when a previous attempt deleted only part of the data
        if (!trainerSnap.exists && userSnap.data()?.role !== "trainer") {
            throw new HttpsError("not-found", "Trainer not found.");
        }

        const refundedPackageCents = await removeTrainerData(trainerId, { adminId, action: "trainer.delete" });
        try {
            await getAuth().deleteUser(trainerId);
        } catch (e) {
            if (e.code !== "auth/user-not-found") throw e;
        }
        await userSnap.ref.delete();
        await getStorage().bucket().file(`avatars/${trainerId}/avatar.jpg`).delete({ ignoreNotFound: true });

        await audit({
            actorId: adminId, action: "trainer.delete", targetType: "trainer", targetId: trainerId,
            details: { refundedPackageCents },
        });
        return { ok: true };
    }
);

//Admin changes a role: client or trainer -> admin, admin -> client.
//A trainer loses the trainer data first (clients get their money back), the account stays
exports.setUserRole = onCall(
    { secrets: [STRIPE_SECRET_KEY], timeoutSeconds: 300 },
    async (request) => {
        const adminId = requireRole(request, "admin", "Only administrators can change roles.");
        const { userId, role } = request.data ?? {};
        if (typeof userId !== "string" || userId === "" || !["admin", "client"].includes(role)) {
            throw new HttpsError("invalid-argument", "User or role is invalid.");
        }
        if (userId === adminId) throw new HttpsError("failed-precondition", "You cannot change your own role.");

        const userRef = db.doc(`users/${userId}`);
        const from = (await userRef.get()).data()?.role;
        if (!from) throw new HttpsError("not-found", "User not found.");
        if (from === role || (role === "client" && from !== "admin")) {
            throw new HttpsError("failed-precondition", "This role change is not allowed.");
        }

        let refundedPackageCents = 0;
        if (from === "trainer") {
            refundedPackageCents = await removeTrainerData(userId, { adminId, action: "user.role" });
        }
        await userRef.update({ role, updatedAt: FieldValue.serverTimestamp() });
        //The role is also in the login token: set it and sign the user out of old sessions
        await getAuth().setCustomUserClaims(userId, { role });
        await getAuth().revokeRefreshTokens(userId);

        await audit({
            actorId: adminId, action: "user.role", targetType: "user", targetId: userId,
            details: { from, to: role, refundedPackageCents },
        });
        return { ok: true };
    }
);

//Support refund: the whole payment of a reservation goes back to the client.
//A future booking is cancelled too, so the time becomes free again
exports.adminRefund = onCall(
    { secrets: [STRIPE_SECRET_KEY], timeoutSeconds: 120 },
    async (request) => {
        const adminId = requireRole(request, "admin", "Only administrators can refund payments.");
        const { reservationId, reason } = request.data ?? {};
        if (typeof reservationId !== "string" || reservationId === "" || !requiredText(reason, 200)) {
            throw new HttpsError("invalid-argument", "Reservation and reason are required.");
        }

        const reservation = (await db.doc(`reservations/${reservationId}`).get()).data();
        if (!reservation) throw new HttpsError("not-found", "Reservation not found.");
        if (reservation.paymentStatus !== "paid") {
            throw new HttpsError("failed-precondition", "There is no paid amount to refund.");
        }

        if (reservation.status === "confirmed" && reservation.startAt.toMillis() > Date.now()) {
            await cancelConfirmedReservation(reservationId, () => {}, { cancelledBy: "admin", cancelReason: reason.trim() });
        }
        //If Stripe failed above, the nightly retry finishes it; calling again is safe (idempotency key)
        await refundReservation(reservationId);

        await audit({
            actorId: adminId, action: "payment.refund", targetType: "reservation", targetId: reservationId,
            details: { reason: reason.trim() },
        });
        return { ok: true };
    }
);

//Moderation: the administrator removes an inappropriate profile photo
exports.removeProfilePhoto = onCall(async (request) => {
    const adminId = requireRole(request, "admin", "Only administrators can remove photos.");
    const userId = request.data?.userId;
    if (typeof userId !== "string" || userId === "") throw new HttpsError("invalid-argument", "User is missing.");
    await getStorage().bucket().file(`avatars/${userId}/avatar.jpg`).delete({ ignoreNotFound: true });
    await audit({ actorId: adminId, action: "photo.remove", targetType: "user", targetId: userId });
    return { ok: true };
});