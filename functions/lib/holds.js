const { FieldValue, Timestamp } = require("firebase-admin/firestore");
const { db, KEEP_EXPIRED_DAYS, DAY_MS } = require("./config");
const { stripe, failIf } = require("./helpers");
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
            deleteAt: Timestamp.fromMillis(Date.now() + KEEP_EXPIRED_DAYS * DAY_MS),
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
        failIf(!reservation, "not-found", "Reservation not found.");
        //Throw HttpsError when caller may not cancel
        validate(reservation);
        failIf(reservation.status !== "confirmed", "failed-precondition", "This reservation can no longer be cancelled.");

        const slotRef = db.doc(`timeslots/${reservation.timeslotId}`);
        const slot = (await tx.get(slotRef)).data();
        //A new time that the trainer proposed is given back
        const proposedRef = reservation.proposal ? db.doc(`timeslots/${reservation.proposal.timeslotId}`) : null;
        const proposed = proposedRef ? (await tx.get(proposedRef)).data() : null;

        tx.update(reservationRef, {
            ...fields,
            status: "cancelled",
            ...(reservation.proposal ? { proposal: FieldValue.delete(), proposalExpiresAt: FieldValue.delete() } : {}),
            updatedAt: FieldValue.serverTimestamp(),
        });
        if (proposed?.status === "proposed" && proposed.reservationId === reservationId) {
            tx.update(proposedRef, { status: "free", reservationId: null });
        }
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

//The client already has a paid or checked-in session that overlaps the slot. Unpaid holds don't count, they are replaced
//ignoreId: a reservation that is being moved does not clash with its own new time
async function clientHasClash(tx, clientId, slot, ignoreId = null) {
    const sameDay = await tx.get(
        db.collection("reservations").where("clientId", "==", clientId).where("date", "==", slot.date)
    );
    return sameDay.docs.some((d) => {
        const r = d.data();
        return d.id !== ignoreId && ["confirmed", "checkedIn"].includes(r.status)
            && slot.startAt.toMillis() < r.endAt.toMillis() && r.startAt.toMillis() < slot.endAt.toMillis();
    });
}

const NO_PROPOSAL = { proposal: FieldValue.delete(), proposalExpiresAt: FieldValue.delete() };

//The time a trainer proposed for this reservation (null if none). Read it before the first write of the transaction
const readProposedSlot = async (tx, reservation) =>
    reservation.proposal ? (await tx.get(db.doc(`timeslots/${reservation.proposal.timeslotId}`))).data() : null;

//Gives the proposed time back and removes the proposal. Called inside a transaction, after all reads
function dropProposal(tx, reservationRef, reservationId, proposal, slot) {
    if (slot?.status === "proposed" && slot.reservationId === reservationId) {
        tx.update(db.doc(`timeslots/${proposal.timeslotId}`), { status: "free", reservationId: null });
    }
    tx.update(reservationRef, { ...NO_PROPOSAL, updatedAt: FieldValue.serverTimestamp() });
}

module.exports = { releaseHold, cancelConfirmedReservation, dropProposal, readProposedSlot, clientHasClash, NO_PROPOSAL };
