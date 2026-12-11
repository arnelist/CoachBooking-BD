const { Timestamp } = require("firebase-admin/firestore");
const { db, OFFER_MINUTES } = require("./config");
const { notify } = require("./notify");
const { clientHasClash } = require("./holds");

const entryRef = (timeslotId, clientId) => db.doc(`waitlist/${timeslotId}_${clientId}`);
//Candidates tried for one freed time (someone with a clashing session is removed and the next one is tried)
const OFFER_ATTEMPTS = 20;

//The client who has waited longest for this time
const firstWaiting = (tx, timeslotId) => tx.get(
    db.collection("waitlist").where("timeslotId", "==", timeslotId).where("status", "==", "waiting").orderBy("createdAt").limit(1)
);

//The time just became free: the first client in the queue gets it for OFFER_MINUTES, nobody else can book it meanwhile.
//The offer (who and until when) is on the client's own entry, the timeslot only shows "offered", so other users learn nothing.
//Only a free slot is offered, so a repeated trigger changes nothing. One candidate per transaction:
//someone who now has a clashing session is removed and the next one is tried
async function offerNext(timeslotId) {
    const slotRef = db.doc(`timeslots/${timeslotId}`);
    for (let attempt = 0; attempt < OFFER_ATTEMPTS; attempt++) {
        const result = await db.runTransaction(async (tx) => {
            const slot = (await tx.get(slotRef)).data();
            if (!slot || slot.status !== "free" || slot.startAt.toMillis() <= Date.now()) return { done: true };

            const queue = await firstWaiting(tx, timeslotId);
            const next = queue.docs[0];
            if (!next) return { done: true };
            if (await clientHasClash(tx, next.data().clientId, slot)) {
                tx.delete(next.ref);
                return { done: false };
            }
            const expiresAt = Timestamp.fromMillis(Date.now() + OFFER_MINUTES * 60 * 1000);
            tx.update(slotRef, { status: "offered" });
            tx.update(next.ref, { status: "offered", offerExpiresAt: expiresAt });
            return { done: true, entry: next.data(), expiresAt };
        });
        if (result.entry) {
            const e = result.entry;
            await notify(e.clientId, {
                id: `offer_${timeslotId}_${result.expiresAt.toMillis()}`, kind: "reservation",
                title: "A time is available",
                body: `${e.trainerName}, ${e.date} ${e.startTime}. Book within ${OFFER_MINUTES} minutes`,
                data: { type: "reservation" },
            });
        }
        if (result.done) return;
    }
}

//The offer ends without a booking (declined, or the time ran out): the client leaves the queue, the next one is offered
//expiredOnly: only if the time really ran out
async function closeOffer(timeslotId, clientId, { expiredOnly = false } = {}) {
    const slotRef = db.doc(`timeslots/${timeslotId}`);
    const ref = entryRef(timeslotId, clientId);
    const closed = await db.runTransaction(async (tx) => {
        const entry = (await tx.get(ref)).data();
        const slot = (await tx.get(slotRef)).data();
        if (entry?.status !== "offered") return false;
        if (expiredOnly && entry.offerExpiresAt.toMillis() > Date.now()) return false;
        tx.delete(ref);
        if (slot?.status === "offered") tx.update(slotRef, { status: "free" });
        return true;
    });
    if (closed) await offerNext(timeslotId);
    return closed;
}

//Is the first client of the queue somebody else? Then a free slot is not for this client (the offer is on its way)
async function queueHasOtherFirst(tx, timeslotId, clientId) {
    const first = await firstWaiting(tx, timeslotId);
    return !first.empty && first.docs[0].data().clientId !== clientId;
}

module.exports = { entryRef, offerNext, closeOffer, queueHasOtherFirst };
