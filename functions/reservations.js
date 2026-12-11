const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { FieldValue, Timestamp } = require("firebase-admin/firestore");
const { stripe, requireRole, requireVerifiedEmail, failIf, isId } = require("./lib/helpers");
const { releaseHold, cancelConfirmedReservation, clientHasClash } = require("./lib/holds");
const { db, STRIPE_SECRET_KEY, HOLD_MINUTES, MAX_OPEN_HOLDS, CURRENCY, CANCEL_HOURS, MIN_PAYMENT_CENTS } = require("./lib/config");
const { enforceRateLimit } = require("./lib/rateLimit");
const { sessionPriceCents } = require("./lib/packages");
const { entryRef, queueHasOtherFirst } = require("./lib/waitlist");

//Once reservation starts, timeslot is blocked for others
exports.createReservation = onCall({ secrets: [STRIPE_SECRET_KEY] }, async (request) => {
    const uid = requireRole(request, "client", "Only clients can book trainings.");
    requireVerifiedEmail(request);
    await enforceRateLimit(uid, "createReservation");

    const useCredit = request.data?.useCredit === true;
    const timeslotId = request.data?.timeslotId;
    //The price the client saw. A trainer may change the rate between the list and the payment
    const expectedPriceCents = request.data?.expectedPriceCents;
    failIf(!isId(timeslotId), "invalid-argument", "Timeslot is missing.");

    const user = (await db.doc(`users/${uid}`).get()).data();
    failIf(user.deleting, "failed-precondition", "This account is being deleted.");
    const slotRef = db.doc(`timeslots/${timeslotId}`);
    const reservationRef = db.collection("reservations").doc();

    const { priceCents, paidWithCredit } = await db.runTransaction(async (tx) => {
        //First read, then write
        const slot = (await tx.get(slotRef)).data();
        failIf(!slot, "not-found", "This time is no longer available.");
        const now = Date.now();
        //A time offered from the waitlist can be booked only by that client, until the offer runs out.
        //A free time that still has a queue is not for someone who is not first (the offer is being sent)
        const entry = (await tx.get(entryRef(timeslotId, uid))).data();
        const mine = slot.status === "offered" && entry?.status === "offered" && entry.offerExpiresAt.toMillis() > now;
        const jumpsQueue = slot.status === "free" && await queueHasOtherFirst(tx, timeslotId, uid);
        failIf((slot.status !== "free" && !mine) || jumpsQueue, "already-exists", "Someone has just booked this time. Please choose another one or try again later.");
        failIf(slot.startAt.toMillis() <= now, "failed-precondition", "This time has already passed.");

        const trainer = (await tx.get(db.doc(`trainers/${slot.trainerId}`))).data();
        failIf(!trainer || trainer.status !== "approved" || !trainer.active, "failed-precondition", "This trainer is not available.");

        //Location is taken from trainer. Admin could have modified it after timeslot creation
        const location = (await
        tx.get(db.doc(`locations/${trainer.locationId}`))).data();
        failIf(!location || !location.active, "failed-precondition", "This location is not available.");

        //The client can't have two paid sessions at the same time. Unpaid holds are replaced, so they don't count
        failIf(await clientHasClash(tx, uid, slot), "failed-precondition", "You already have a session at this time.");

        const holds = await tx.get(db.collection("reservations").where("clientId", "==", uid).where("status", "==", "pending").limit(MAX_OPEN_HOLDS));
        failIf(holds.size >= MAX_OPEN_HOLDS, "resource-exhausted", `You have ${MAX_OPEN_HOLDS} unpaid bookings. Pay or cancel one first.`);

        //Price is calculated here from the hourly rate and the slot length, never taken from the app
        const durationMinutes = Math.round((slot.endAt.toMillis() - slot.startAt.toMillis()) / 60000);
        const priceCents = sessionPriceCents(trainer.hourlyRateCents, durationMinutes);
        failIf(!Number.isInteger(priceCents) || priceCents < MIN_PAYMENT_CENTS, "failed-precondition", "The price of this session is not valid.");
        failIf(expectedPriceCents !== undefined && expectedPriceCents !== priceCents, "failed-precondition", `The price has changed to ${(priceCents / 100).toFixed(2)} EUR. Please check it and try again.`);

        const holdExpiresAt = Timestamp.fromMillis(now + HOLD_MINUTES * 60 * 1000);

        //Paying with a credit: take the package that expires first and still has a credit of this length
        let creditPackage = null;
        if (useCredit) {
            const packages = await tx.get(
                db.collection("creditPackages")
                    .where("clientId", "==", uid)
                    .where("trainerId", "==", slot.trainerId)
                    .where("status", "==", "active")
            );
            creditPackage = packages.docs
                .filter((d) => d.data().expiresAt.toMillis() > now && d.data().credits?.[durationMinutes] > 0)
                .sort((a, b) => a.data().expiresAt.toMillis() - b.data().expiresAt.toMillis())[0] ?? null;
            failIf(!creditPackage, "failed-precondition", "You have no credit for this session. Pay by card instead.");
        }

        tx.update(slotRef, creditPackage
            ? { status: "booked", reservationId: reservationRef.id, holdExpiresAt: null }
            : { status: "held", reservationId: reservationRef.id, holdExpiresAt });
        tx.delete(entryRef(timeslotId, uid)); //the client's own waitlist entry, if any
        tx.set(reservationRef, {
            clientId: uid,
            clientName: `${user.firstName} ${user.lastName}`,
            trainerId: slot.trainerId,
            trainerName: `${trainer.firstName} ${trainer.lastName}`,
            locationId: trainer.locationId,
            locationName: location.name,
            timeslotId,
            date: slot.date,
            startTime: slot.startTime,
            endTime: slot.endTime,
            startAt: slot.startAt,
            endAt: slot.endAt,
            durationMinutes,
            hourlyRateCents: trainer.hourlyRateCents,
            priceCents,
            status: creditPackage ? "confirmed" : "pending",
            paymentStatus: creditPackage ? "credit" : "unpaid",
            packageId: creditPackage ? creditPackage.id : null,
            holdExpiresAt: creditPackage ? null : holdExpiresAt,
            createdAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
        });
        if (creditPackage) {
            //credits can't go below zero
            tx.update(creditPackage.ref, {
                [`credits.${durationMinutes}`]: FieldValue.increment(-1),
                updatedAt: FieldValue.serverTimestamp(),
            });
            //Fixed ID makes second "used" entry impossible to same reservation
            tx.create(db.doc(`creditLedger/used_${reservationRef.id}`), {
                packageId: creditPackage.id, clientId: uid, trainerId: slot.trainerId,
                reservationId: reservationRef.id, type: "used", minutes: durationMinutes,
                createdAt: FieldValue.serverTimestamp(),
            });
        }
        return { priceCents, paidWithCredit: !!creditPackage };
    });

    //Credit needs no card payment and creates no hold, so the client's other unpaid hold stays
    if (paidWithCredit) return { reservationId: reservationRef.id, paidWithCredit: true };

    //Client can only hold one unfinished transaction at once. Older ones are released only now,
    //so a failed attempt (slot taken) does not cost the client the hold they already have
    const older = await db
        .collection("reservations")
        .where("clientId", "==", uid)
        .where("status", "==", "pending")
        .get();
    await Promise.all(
        older.docs.filter((d) => d.id !== reservationRef.id).map((d) => releaseHold(d.id, "replaced"))
    );

    try {
        const intent = await stripe().paymentIntents.create(
            {
                amount: priceCents,
                currency: CURRENCY,
                automatic_payment_methods: { enabled: true },
                metadata: { reservationId: reservationRef.id },
            },
            { idempotencyKey: `reservation-${reservationRef.id}` }
        );
        await db.doc(`payments/${intent.id}`).set({
            reservationId: reservationRef.id,
            paymentIntentId: intent.id,
            amount: priceCents,
            currency: CURRENCY,
            status: "pending",
            createdAt: FieldValue.serverTimestamp(),
        });
        return { reservationId: reservationRef.id, clientSecret: intent.client_secret };
    } catch (e) {
        console.error("Could not create PaymentIntent", e);
        await releaseHold(reservationRef.id, "payment_error");
        throw new HttpsError("unavailable", "Payment service is unavailable. Please try again later.");
    }
});

//Client cancelled reservation before paying
exports.cancelPendingReservation = onCall({ secrets: [STRIPE_SECRET_KEY] }, async (request) => {
    failIf(!request.auth, "unauthenticated", "Please log in again.");
    await enforceRateLimit(request.auth.uid, "cancelPendingReservation");
    const reservationId = request.data?.reservationId;
    failIf(!isId(reservationId), "invalid-argument", "Reservation is missing.");
    const reservation = (await
        db.doc(`reservations/${reservationId}`).get()).data();
        failIf(!reservation || reservation.clientId !== request.auth.uid, "not-found", "Reservation not found.");
        const released = await releaseHold(reservationId, "cancelled");
        return { ok: true, released };
});

//Client cancels a paid reservation at least 24h before start
exports.cancelReservation = onCall({ secrets: [STRIPE_SECRET_KEY] }, async (request) => {
    failIf(!request.auth, "unauthenticated", "Please log in again.");
    await enforceRateLimit(request.auth.uid, "cancelReservation");

    const reservationId = request.data?.reservationId;
    failIf(!isId(reservationId), "invalid-argument", "Reservation is missing.");

    await cancelConfirmedReservation(reservationId, (reservation) => {
        failIf(reservation.clientId !== request.auth.uid, "not-found", "Reservation not found.");
        failIf(reservation.startAt.toMillis() - Date.now() < CANCEL_HOURS * 3600 * 1000, "failed-precondition", `Reservations can only be cancelled at least ${CANCEL_HOURS} hours before the start.`);
    });
    return { ok: true };
});

exports.trainerCancelReservation = onCall({ secrets: [STRIPE_SECRET_KEY] }, async (request) => {
    failIf(!request.auth, "unauthenticated", "Please log in again.");
    await enforceRateLimit(request.auth.uid, "trainerCancelReservation");

    const reservationId = request.data?.reservationId;
    failIf(!isId(reservationId), "invalid-argument", "Reservation is missing.");
    const reason = typeof request.data?.reason === "string" ? request.data.reason.trim() : "";
    failIf(reason.length < 3 || reason.length > 200, "invalid-argument", "Please enter a reason (3-200 characters).");

    await cancelConfirmedReservation(
        reservationId, (reservation) => {
            failIf(reservation.trainerId !== request.auth.uid, "not-found", "Reservation not found.");
            failIf(reservation.startAt.toMillis() <= Date.now(), "failed-precondition", "This training has already started.");
        },
        { cancelReason: reason }
    );
    return { ok: true };
});
