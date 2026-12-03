const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { FieldValue, Timestamp } = require("firebase-admin/firestore");
const { stripe, requireRole, requireVerifiedEmail } = require("./lib/helpers");
const { releaseHold, cancelConfirmedReservation } = require("./lib/holds");
const { db, STRIPE_SECRET_KEY, HOLD_MINUTES, CURRENCY, CANCEL_HOURS, MIN_PAYMENT_CENTS } = require("./lib/config");
const { enforceRateLimit } = require("./lib/rateLimit");
const { sessionPriceCents } = require("./lib/packages");

//Once reservation starts, timeslot is blocked for others
exports.createReservation = onCall({ secrets: [STRIPE_SECRET_KEY] }, async (request) => {
    const uid = requireRole(request, "client", "Only clients can book trainings.");
    requireVerifiedEmail(request);
    await enforceRateLimit(uid, "createReservation");

    const useCredit = request.data?.useCredit === true;
    const timeslotId = request.data?.timeslotId;
    if (typeof timeslotId !== "string" || timeslotId === "") {
        throw new HttpsError("invalid-argument", "Timeslot is missing.");
    }

    const user = (await db.doc(`users/${uid}`).get()).data();
    const slotRef = db.doc(`timeslots/${timeslotId}`);
    const reservationRef = db.collection("reservations").doc();

    const { priceCents, paidWithCredit } = await db.runTransaction(async (tx) => {
        //First read, then write
        const slot = (await tx.get(slotRef)).data();
        if (!slot) throw new HttpsError("not-found", "This time is no longer available.");
        if (slot.status !== "free") {
            throw new HttpsError("already-exists", "Someone has just booked this time. Please choose another one or try again later.");
        } 

        const now = Date.now();
        if (slot.startAt.toMillis() <= now) {
            throw new HttpsError("failed-precondition", "This time has already passed.");
        }

        const trainer = (await tx.get(db.doc(`trainers/${slot.trainerId}`))).data();
        if (!trainer || trainer.status !== "approved" || !trainer.active) {
            throw new HttpsError("failed-precondition", "This trainer is not available.");
        }

        //Location is taken from trainer. Admin could have modified it after timeslot creation
        const location = (await
        tx.get(db.doc(`locations/${trainer.locationId}`))).data();
        if (!location || !location.active) {
            throw new HttpsError("failed-precondition", "This location is not available.");
        }

        //The client can't have two paid sessions at the same time. Unpaid holds are replaced, so they don't count
        const sameDay = await tx.get(
            db.collection("reservations").where("clientId", "==", uid).where("date", "==", slot.date)
        );
        const clash = sameDay.docs.some((d) => {
            const r = d.data();
            return ["confirmed", "checkedIn"].includes(r.status)
                && slot.startAt.toMillis() < r.endAt.toMillis() && r.startAt.toMillis() < slot.endAt.toMillis();
        });
        if (clash) throw new HttpsError("failed-precondition", "You already have a session at this time.");

        //Price is calculated here from the hourly rate and the slot length, never taken from the app
        const durationMinutes = Math.round((slot.endAt.toMillis() - slot.startAt.toMillis()) / 60000);
        const priceCents = sessionPriceCents(trainer.hourlyRateCents, durationMinutes);
        if (!Number.isInteger(priceCents) || priceCents < MIN_PAYMENT_CENTS) {
            throw new HttpsError("failed-precondition", "The price of this session is not valid.");
        }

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
            if (!creditPackage) {
                throw new HttpsError("failed-precondition", "You have no credit for this session. Pay by card instead.");
            }
        }

        tx.update(slotRef, creditPackage
            ? { status: "booked", reservationId: reservationRef.id, holdExpiresAt: null }
            : { status: "held", reservationId: reservationRef.id, holdExpiresAt });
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
    if (!request.auth) throw new HttpsError("unauthenticated", "Please log in again.");
    
    const reservationId = request.data?.reservationId;
    if (typeof reservationId !== "string" || reservationId === "") {
        throw new HttpsError("invalid-argument", "Reservation is missing.");
    }
    const reservation = (await
        db.doc(`reservations/${reservationId}`).get()).data();
        if (!reservation || reservation.clientId !== request.auth.uid) {
            throw new HttpsError("not-found", "Reservation not found.");
        }
        const released = await releaseHold(reservationId, "cancelled");
        return { ok: true, released };
});

//Client cancels a paid reservation at least 24h before start
exports.cancelReservation = onCall({ secrets: [STRIPE_SECRET_KEY] }, async (request) => {
    if (!request.auth) throw new HttpsError("unauthenticated", "Please log in again.");

    const reservationId = request.data?.reservationId;
    if (typeof reservationId !== "string" || reservationId === "") {
        throw new HttpsError("invalid-argument", "Reservation is missing.");
    }

    await cancelConfirmedReservation(reservationId, (reservation) => {
        if (reservation.clientId !== request.auth.uid) {
            throw new HttpsError("not-found", "Reservation not found.");
        }
        if (reservation.startAt.toMillis() - Date.now() < CANCEL_HOURS * 3600 * 1000) {
            throw new HttpsError("failed-precondition", `Reservations can only be cancelled at least ${CANCEL_HOURS} hours before the start.`);
        }
    });
    return { ok: true };
});

exports.trainerCancelReservation = onCall({ secrets: [STRIPE_SECRET_KEY] }, async (request) => {
    if (!request.auth) throw new HttpsError("unauthenticated", "Please log in again.");

    const reservationId = request.data?.reservationId;
    if (typeof reservationId !== "string" || reservationId === "") {
        throw new HttpsError("invalid-argument", "Reservation is missing.");
    }
    const reason = typeof request.data?.reason === "string" ? request.data.reason.trim() : "";
    if (reason.length < 3 || reason.length > 200) {
        throw new HttpsError("invalid-argument", "Please enter a reason (3-200 characters).");
    }

    await cancelConfirmedReservation(
        reservationId, (reservation) => {
            if (reservation.trainerId !== request.auth.uid) {
                throw new HttpsError("not-found", "Reservation not found.");
            }
            if (reservation.startAt.toMillis() <= Date.now()) {
                throw new HttpsError("failed-precondition", "This training has already started.");
            }
        },
        { cancelReason: reason }
    );
    return { ok: true };
});

//Trainer moves reservation to a different time
exports.rescheduleReservation = onCall(async (request) => {
    if (!request.auth) throw new HttpsError("unauthenticated", "Please log in again.");
    const uid = request.auth.uid;

    const reservationId = request.data?.reservationId;
    const timeslotId = request.data?.timeslotId;
    if (typeof reservationId !== "string" || reservationId === ""
        || typeof timeslotId !== "string" || timeslotId === "") {
        throw new HttpsError("invalid-argument", "Reservation or time is missing.");
    }

    const reservationRef = db.doc(`reservations/${reservationId}`);
    const newSlotRef = db.doc(`timeslots/${timeslotId}`);

    await db.runTransaction(async (tx) => {
        const reservation = (await tx.get(reservationRef)).data();
        if (!reservation || reservation.trainerId !== uid) {
            throw new HttpsError("not-found", "Reservation not found.");
        }
        if (reservation.status !== "confirmed" || reservation.startAt.toMillis() <= Date.now()) {
            throw new HttpsError("failed-precondition", "This reservation can no longer be rescheduled.");
        }

        const newSlot = (await tx.get(newSlotRef)).data();
        if (!newSlot || newSlot.trainerId !== uid || newSlot.status !== "free") {
            throw new HttpsError("already-exists", "This time is no longer free. Please choose another one.");
        }
        if (newSlot.startAt.toMillis() <= Date.now()) {
            throw new HttpsError("failed-precondition", "This time has already passed.");
        }
        //Client paid for this length, so the new time must be equally long
        const oldLength = reservation.endAt.toMillis() - reservation.startAt.toMillis();
        if (newSlot.endAt.toMillis() - newSlot.startAt.toMillis() !== oldLength) {
            throw new HttpsError("failed-precondition", "Choose a time of the same length.");
        }
        if (newSlot.locationId !== reservation.locationId) {
            throw new HttpsError("failed-precondition", "Choose a time at the same location.");
        }

        const oldSlotRef = db.doc(`timeslots/${reservation.timeslotId}`);
        const oldSlot = (await tx.get(oldSlotRef)).data();
        //The chat of this reservation (if started) shows the new time
        const conversationRef = db.doc(`conversations/${reservationId}`);
        const conversationExists = (await tx.get(conversationRef)).exists;

        if (conversationExists) {
            tx.update(conversationRef, {
                date: newSlot.date,
                startTime: newSlot.startTime,
                endTime: newSlot.endTime,
            });
        }
        tx.update(newSlotRef, { status: "booked", reservationId, holdExpiresAt: null });
        if (oldSlot && oldSlot.reservationId === reservationId) {
            tx.update(oldSlotRef, { status: "free", reservationId: null, holdExpiresAt: null });
        }
        tx.update(reservationRef, {
            timeslotId,
            date: newSlot.date,
            startTime: newSlot.startTime,
            endTime: newSlot.endTime,
            startAt: newSlot.startAt,
            endAt: newSlot.endAt,
            rescheduled: true,
            updatedAt: FieldValue.serverTimestamp(),
        });
    });
    return { ok: true };
});
