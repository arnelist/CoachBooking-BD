const { onCall } = require("firebase-functions/v2/https");
const { FieldValue, Timestamp } = require("firebase-admin/firestore");
const { db, WAITLIST_MAX, KEEP_EXPIRED_DAYS, DAY_MS } = require("./lib/config");
const { requireRole, requireVerifiedEmail, failIf, isId } = require("./lib/helpers");
const { enforceRateLimit } = require("./lib/rateLimit");
const { entryRef, closeOffer } = require("./lib/waitlist");
const { clientHasClash } = require("./lib/holds");

function timeslotIdOf(request) {
    const id = request.data?.timeslotId;
    failIf(!isId(id), "invalid-argument", "Timeslot is missing.");
    return id;
}

//The client joins the queue of a time that is taken right now. The entry ID is timeslot + client, so nobody can join twice
exports.joinWaitlist = onCall(async (request) => {
    const uid = requireRole(request, "client", "Only clients can join a waitlist.");
    requireVerifiedEmail(request);
    await enforceRateLimit(uid, "joinWaitlist");
    const timeslotId = timeslotIdOf(request);

    const user = (await db.doc(`users/${uid}`).get()).data();
    failIf(user?.deleting, "failed-precondition", "This account is being deleted.");
    const ref = entryRef(timeslotId, uid);
    await db.runTransaction(async (tx) => {
        const slot = (await tx.get(db.doc(`timeslots/${timeslotId}`))).data();
        failIf(!slot || slot.startAt.toMillis() <= Date.now(), "not-found", "This time is no longer available.");
        failIf(slot.status === "free", "failed-precondition", "This time is available, you can book it now.");
        const trainer = (await tx.get(db.doc(`trainers/${slot.trainerId}`))).data();
        failIf(!trainer || trainer.status !== "approved" || !trainer.active, "failed-precondition", "This trainer is not available.");
        const location = (await tx.get(db.doc(`locations/${trainer.locationId}`))).data();
        failIf((await tx.get(ref)).exists, "already-exists", "You are already on the waitlist for this time.");
        //The client's own booking or unpaid hold of this time
        if (slot.reservationId) {
            const own = (await tx.get(db.doc(`reservations/${slot.reservationId}`))).data();
            failIf(own?.clientId === uid, "failed-precondition", "You have already booked this time.");
        }
        failIf(await clientHasClash(tx, uid, slot), "failed-precondition", "You already have a session at this time.");
        const mine = await tx.get(db.collection("waitlist").where("clientId", "==", uid).limit(WAITLIST_MAX));
        failIf(mine.size >= WAITLIST_MAX, "resource-exhausted", `You can wait for at most ${WAITLIST_MAX} times at once.`);
        tx.create(ref, {
            timeslotId, clientId: uid, clientName: `${user.firstName} ${user.lastName}`,
            trainerId: slot.trainerId, trainerName: `${trainer.firstName} ${trainer.lastName}`,
            locationName: location?.name ?? "", date: slot.date, startTime: slot.startTime, endTime: slot.endTime,
            status: "waiting",
            createdAt: FieldValue.serverTimestamp(),
            deleteAt: Timestamp.fromMillis(slot.endAt.toMillis() + KEEP_EXPIRED_DAYS * DAY_MS),
        });
    });
    return { ok: true };
});

//Leaving the queue. A client who holds an offer uses declineOffer instead
exports.leaveWaitlist = onCall(async (request) => {
    const uid = requireRole(request, "client", "Only clients can leave a waitlist.");
    await enforceRateLimit(uid, "leaveWaitlist");
    const ref = entryRef(timeslotIdOf(request), uid);
    await db.runTransaction(async (tx) => {
        const entry = (await tx.get(ref)).data();
        failIf(entry?.status === "offered", "failed-precondition", "This time is offered to you. Decline the offer instead.");
        if (entry) tx.delete(ref);
    });
    return { ok: true };
});

//The client does not want the offered time: it goes to the next client in the queue
exports.declineOffer = onCall(async (request) => {
    const uid = requireRole(request, "client", "Only clients can decline an offer.");
    await enforceRateLimit(uid, "declineOffer");
    await closeOffer(timeslotIdOf(request), uid);
    return { ok: true };
});
