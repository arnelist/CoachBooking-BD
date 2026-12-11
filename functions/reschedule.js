const { onCall } = require("firebase-functions/v2/https");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const { FieldValue, Timestamp } = require("firebase-admin/firestore");
const { db, PROPOSAL_HOURS } = require("./lib/config");
const { requireRole, requireVerifiedEmail, failIf, isId } = require("./lib/helpers");
const { enforceRateLimit } = require("./lib/rateLimit");
const { queueHasOtherFirst } = require("./lib/waitlist");
const { dropProposal, clientHasClash, NO_PROPOSAL } = require("./lib/holds");
const { notify } = require("./lib/notify");

const reservationIdOf = (request) => {
    const id = request.data?.reservationId;
    failIf(!isId(id), "invalid-argument", "Reservation is missing.");
    return id;
};

//The trainer proposes a new time. The session stays where it is until the client accepts.
//The new time is held ("proposed") for the client, so nobody else can book it meanwhile
exports.proposeReschedule = onCall(async (request) => {
    const uid = requireRole(request, "trainer", "Only trainers can propose a new time.");
    requireVerifiedEmail(request);
    await enforceRateLimit(uid, "proposeReschedule");
    const reservationId = reservationIdOf(request);
    const timeslotId = request.data?.timeslotId;
    failIf(!isId(timeslotId), "invalid-argument", "Time is missing.");

    const reservationRef = db.doc(`reservations/${reservationId}`);
    const newSlotRef = db.doc(`timeslots/${timeslotId}`);
    const reservation = await db.runTransaction(async (tx) => {
        const r = (await tx.get(reservationRef)).data();
        failIf(!r || r.trainerId !== uid, "not-found", "Reservation not found.");
        failIf(r.status !== "confirmed" || r.startAt.toMillis() <= Date.now(), "failed-precondition", "This reservation can no longer be rescheduled.");
        failIf(r.proposal, "failed-precondition", "A proposal for this session is already waiting for the client.");

        const slot = (await tx.get(newSlotRef)).data();
        failIf(!slot || slot.trainerId !== uid || slot.status !== "free" || slot.startAt.toMillis() <= Date.now(), "already-exists", "This time is no longer free. Please choose another one.");
        //The client paid for this length at this place
        failIf(slot.endAt.toMillis() - slot.startAt.toMillis() !== r.endAt.toMillis() - r.startAt.toMillis(), "failed-precondition", "Choose a time of the same length.");
        failIf(slot.locationId !== r.locationId, "failed-precondition", "Choose a time at the same location.");
        failIf(await clientHasClash(tx, r.clientId, slot, reservationId), "failed-precondition", "The client has another session at this time.");
        //A time that still has a waitlist is for the first person in the queue
        failIf(await queueHasOtherFirst(tx, timeslotId, r.clientId), "already-exists", "Clients are waiting for this time. Please choose another one.");

        const expiresAt = Timestamp.fromMillis(Math.min(Date.now() + PROPOSAL_HOURS * 3600 * 1000, r.startAt.toMillis()));
        tx.update(newSlotRef, { status: "proposed", reservationId });
        tx.update(reservationRef, {
            proposal: {
                timeslotId, date: slot.date, startTime: slot.startTime, endTime: slot.endTime,
                startAt: slot.startAt, endAt: slot.endAt, expiresAt,
            },
            proposalExpiresAt: expiresAt,
            updatedAt: FieldValue.serverTimestamp(),
        });
        return { ...r, newDate: slot.date, newTime: slot.startTime };
    });
    await notify(reservation.clientId, {
        id: `proposal_${reservationId}_${timeslotId}`, kind: "reservation",
        title: "New time proposed",
        body: `${reservation.trainerName}: ${reservation.date} ${reservation.startTime} → ${reservation.newDate} ${reservation.newTime}. Open Reservations to accept or decline`,
        data: { type: "reservation", reservationId },
    });
    return { ok: true };
});

//The client accepts (the session moves) or declines (the session stays, the proposed time is freed)
exports.respondReschedule = onCall(async (request) => {
    const uid = requireRole(request, "client", "Only clients can answer a proposal.");
    requireVerifiedEmail(request);
    await enforceRateLimit(uid, "respondReschedule");
    const reservationId = reservationIdOf(request);
    const accept = request.data?.accept === true;

    const reservationRef = db.doc(`reservations/${reservationId}`);
    const r = await db.runTransaction(async (tx) => {
        const reservation = (await tx.get(reservationRef)).data();
        failIf(!reservation || reservation.clientId !== uid, "not-found", "Reservation not found.");
        const { proposal } = reservation;
        failIf(!proposal || reservation.status !== "confirmed", "failed-precondition", "There is no proposal to answer.");
        const newSlotRef = db.doc(`timeslots/${proposal.timeslotId}`);
        const newSlot = (await tx.get(newSlotRef)).data();

        if (!accept) {
            dropProposal(tx, reservationRef, reservationId, proposal, newSlot);
            return reservation;
        }
        failIf(proposal.expiresAt.toMillis() <= Date.now() || reservation.startAt.toMillis() <= Date.now(), "failed-precondition", "This proposal has expired.");
        failIf(newSlot?.status !== "proposed" || newSlot.reservationId !== reservationId, "failed-precondition", "This time is no longer available.");
        failIf(await clientHasClash(tx, uid, newSlot, reservationId), "failed-precondition", "You have another session at this time.");

        const oldSlotRef = db.doc(`timeslots/${reservation.timeslotId}`);
        const oldSlot = (await tx.get(oldSlotRef)).data();
        const conversationRef = db.doc(`conversations/${reservationId}`);
        const conversationExists = (await tx.get(conversationRef)).exists;

        //The chat of this reservation (if started) shows the new time
        if (conversationExists) {
            tx.update(conversationRef, { date: proposal.date, startTime: proposal.startTime, endTime: proposal.endTime });
        }
        tx.update(newSlotRef, { status: "booked", reservationId, holdExpiresAt: null });
        if (oldSlot?.reservationId === reservationId) {
            tx.update(oldSlotRef, { status: "free", reservationId: null, holdExpiresAt: null });
        }
        tx.update(reservationRef, {
            timeslotId: proposal.timeslotId,
            date: proposal.date, startTime: proposal.startTime, endTime: proposal.endTime,
            startAt: proposal.startAt, endAt: proposal.endAt,
            rescheduled: true,
            ...NO_PROPOSAL,
            updatedAt: FieldValue.serverTimestamp(),
        });
        return reservation;
    });

    await notify(r.trainerId, {
        id: `proposal_${accept ? "accepted" : "declined"}_${reservationId}_${r.proposal.timeslotId}`, kind: "reservation",
        title: accept ? "New time accepted" : "New time declined",
        body: accept ? `${r.clientName} accepted ${r.proposal.date} ${r.proposal.startTime}` : `${r.clientName} kept ${r.date} ${r.startTime}`,
        data: { type: "reservation", reservationId },
    });
    return { ok: true };
});

//Every 15 minutes, a proposal the client did not answer ends and the time is free again
exports.expireProposals = onSchedule(
    { schedule: "every 15 minutes", timeZone: "Europe/Vilnius" },
    async () => {
        const snap = await db.collection("reservations").where("proposalExpiresAt", "<=", Timestamp.now()).get();
        for (const d of snap.docs) {
            await db.runTransaction(async (tx) => {
                const r = (await tx.get(d.ref)).data();
                if (!r?.proposal || r.proposal.expiresAt.toMillis() > Date.now()) return;
                const slot = (await tx.get(db.doc(`timeslots/${r.proposal.timeslotId}`))).data();
                dropProposal(tx, d.ref, d.id, r.proposal, slot);
            }).catch((e) => console.error("Proposal expiry failed", d.id, e));
        }
    }
);
