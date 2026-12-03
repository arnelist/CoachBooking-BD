const { FieldValue } = require("firebase-admin/firestore");
const { db } = require("./config");
const { stripe } = require("./helpers");
const { returnCredit } = require("./packages");

//Payment success: confirm reservation, or refund if annulled meanwhile
async function confirmReservation(intent, reservationId) {
    const reservationRef = db.doc(`reservations/${reservationId}`);
    const paymentRef = db.doc(`payments/${intent.id}`);

    const confirmed = await db.runTransaction(async (tx) => {
        const reservation = (await tx.get(reservationRef)).data();
        if (!reservation) return false;
        if (reservation.status === "confirmed") return true;
        if (reservation.status !== "pending") return false;

        const slotRef = db.doc(`timeslots/${reservation.timeslotId}`);
        const slot = (await tx.get(slotRef)).data();
        if (!slot || slot.reservationId !== reservationId) return false;

        tx.update(reservationRef, {
            status: "confirmed",
            paymentStatus: "paid",
            updatedAt: FieldValue.serverTimestamp(),
        });
        tx.update(slotRef, { 
            status: "booked",
            holdExpiresAt: null,
        });
        tx.update(paymentRef, { status: "succeeded" });
        return true;
    });

    if (!confirmed) {
        await stripe().refunds.create({ payment_intent: intent.id }, { idempotencyKey: `refund-${intent.id}` });
        await paymentRef.update({ status: "refunded" });
        await reservationRef.update({ 
            paymentStatus: "refunded", 
            updatedAt: FieldValue.serverTimestamp() 
        }).catch(() => {});
    }
}

//Refund every successful payment
async function refundReservation(reservationId) {
    const reservation = (await db.doc(`reservations/${reservationId}`).get()).data();
    //Paid with a credit: no money to refund, the credit goes back to the package
    if (reservation?.paymentStatus === "credit") {
        await returnCredit(reservationId);
        return;
    }
    const payments = await db
        .collection("payments")
        .where("reservationId", "==", reservationId)
        .where("status", "==", "succeeded")
        .get();
    
    for (const p of payments.docs) {
        try {
            await stripe().refunds.create(
                { payment_intent: p.id },
                { idempotencyKey: `refund-${p.id}` }
            );
        } catch (e) {
            //Already refunded
            if (e.code !== "charge_already_refunded") throw e;
        }
        await p.ref.update({ status: "refunded" });
    }

    await db.doc(`reservations/${reservationId}`).update({
        paymentStatus: "refunded",
        updatedAt: FieldValue.serverTimestamp(),
    });
}

module.exports = { confirmReservation, refundReservation };
