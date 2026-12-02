const { HttpsError } = require("firebase-functions/v2/https");
const { FieldValue, Timestamp } = require("firebase-admin/firestore");
const { db, KEEP_EXPIRED_DAYS } = require("./config");
const { stripe } = require("./helpers");
const { refundReservation } = require("./payments");

//Free unpaid reservation, free timeslot
async function releaseHold(reservationId, reason) {
    const reservationRef = db.doc(`reservations/${reservationId}`);

    const released = await db.runTransaction(async (tx) => {
        const reservation = (await tx.get(reservationRef)).data();
        if (!reservation || reservation.status !== "pending") return false; //paid or undone

        const slotRef = db.doc(`timeslots/${reservation.timeslotId}`);
        const slot = (await tx.get(slotRef)).data();

        tx.update(reservationRef, {
            status: "expired",
            expiredReason: reason,
            updatedAt: FieldValue.serverTimestamp(),
            deleteAt: Timestamp.fromMillis(Date.now() + KEEP_EXPIRED_DAYS * 24 * 3600 * 1000),
        });

        if (slot && slot.status === "held" && slot.reservationId === reservationId) {
            tx.update(slotRef, { status: "free", reservationId: null, holdExpiresAt: null });
        }
        return true;
    });
    if (!released) return false;

    //Cancel unpaid PaymentIntents, so an annulled reservation can't be paid
    const payments = await db
        .collection("payments")
        .where("reservationId", "==", reservationId)
        .where("status", "==", "pending")
        .get();
    for (const p of payments.docs) {
        try {
            await stripe().paymentIntents.cancel(p.id);
            await p.ref.update({ status: "failed" });
        } catch (e) {
            //Already paid or processing - the webhook will refund it
            console.warn("Could not cancel PaymentIntent", p.id, e.message);
        }
    }
    return true;
}

//Cancel confirmed reservation: free time and refund payment
async function cancelConfirmedReservation(reservationId, validate, fields = {}) {
    const reservationRef = db.doc(`reservations/${reservationId}`);

    await db.runTransaction(async (tx) => {
        const reservation = (await tx.get(reservationRef)).data();
        if (!reservation) throw new HttpsError("not-found", "Reservation not found.");
        //Throw HttpsError when caller may not cancel
        validate(reservation);
        if (reservation.status !== "confirmed") {
            throw new HttpsError("failed-precondition", "This reservation can no longer be cancelled.");
        }

        const slotRef = db.doc(`timeslots/${reservation.timeslotId}`);
        const slot = (await tx.get(slotRef)).data();

        tx.update(reservationRef, {
            ...fields,
            status: "cancelled",
            updatedAt: FieldValue.serverTimestamp(),
        });
        //Time becomes available to others again
        if (slot && slot.reservationId === reservationId) {
            tx.update(slotRef, { status: "free", reservationId: null, holdExpiresAt: null });
        }
    });

    //Cancelled even if Stripe fails, retryRefunds will finish the refund
    try {
        await refundReservation(reservationId);
    } catch (e) {
        console.error("Refund failed, will retry", reservationId, e);
    }
}

module.exports = { releaseHold, cancelConfirmedReservation };
