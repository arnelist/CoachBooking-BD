const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { FieldValue } = require("firebase-admin/firestore");
const crypto = require("crypto");
const { db, CHECKIN_SECRET, MAX_GPS_ACCURACY_METERS, STRIPE_SECRET_KEY, TRAINER_NO_SHOW_AFTER_MINUTES } = require("./lib/config");
const { todayInVilnius, checkInSignature, distanceMeters, requireRole } = require("./lib/helpers");
const { enforceRateLimit } = require("./lib/rateLimit");
const { refundReservation } = require("./lib/payments");

//Phone position sent by the app: valid numbers and a GPS accuracy that is good enough
function requirePosition(position) {
    if (!position
        || ![position.latitude, position.longitude, position.accuracy].every(Number.isFinite)
        || Math.abs(position.latitude) > 90
        || Math.abs(position.longitude) > 180) {
        throw new HttpsError("invalid-argument", "Your location is missing.");
    }
    if (position.accuracy > MAX_GPS_ACCURACY_METERS) {
        throw new HttpsError("failed-precondition", "Your GPS accuracy is too weak. Move to an open area and try again.");
    }
    return position;
}

//Distance to the gym, rejected when outside its radius. Call it inside a transaction before any write
async function requireAtLocation(tx, reservation, position, message) {
    const location = (await tx.get(db.doc(`locations/${reservation.locationId}`))).data();
    if (!location || ![location.latitude, location.longitude, location.radiusMeters].every(Number.isFinite)) {
        throw new HttpsError("failed-precondition", "This location has no coordinates yet. Ask the trainer to mark attendance.");
    }
    const distance = distanceMeters(position.latitude, position.longitude, location.latitude, location.longitude);
    if (distance > location.radiusMeters) {
        throw new HttpsError("failed-precondition", `You are about ${Math.round(distance)} m from the gym. ${message}`);
    }
    return distance;
}

//Trainer shows QR code for today's confirmed reservation
exports.getCheckInCode = onCall({ secrets: [CHECKIN_SECRET] }, async (request) => {
    if (!request.auth) throw new HttpsError("unauthenticated", "Please log in again.");

    const reservationId = request.data?.reservationId;
    if (typeof reservationId !== "string" || reservationId === "") {
        throw new HttpsError("invalid-argument", "Reservation is missing.");
    }

    const reservation = (await db.doc(`reservations/${reservationId}`).get()).data();
    if (!reservation || reservation.trainerId !== request.auth.uid) {
        throw new HttpsError("not-found", "Reservation not found.");
    }
    if (reservation.status !== "confirmed") {
        throw new HttpsError("failed-precondition", "This reservation can't be checked in.");
    }
    if (reservation.date !== todayInVilnius()) {
        throw new HttpsError("failed-precondition", "Check-in is only possible on the training day.");
    }

    //The trainer is at the session, so the client can no longer report a no-show
    if (!reservation.trainerPresentAt) {
        await db.doc(`reservations/${reservationId}`).update({ trainerPresentAt: FieldValue.serverTimestamp() });
    }
    return { code: `${reservationId}.${checkInSignature(reservationId, reservation.date)}` };
});

//Client scans QR code
exports.checkIn = onCall({ secrets: [CHECKIN_SECRET] }, async (request) => {
    if (!request.auth) throw new HttpsError("unauthenticated", "Please log in again.");
    await enforceRateLimit(request.auth.uid, "checkIn");

    const reservationId = request.data?.reservationId;
    const code = request.data?.code;
    if (typeof reservationId !== "string" || reservationId === "" || typeof code !== "string") {
        throw new HttpsError("invalid-argument", "Reservation or code is missing.");
    }

    const [codeReservationId, signature = ""] = code.split(".");
    if (codeReservationId !== reservationId) {
        throw new HttpsError("invalid-argument", "This code is not for this reservation.");
    }

    const position = requirePosition(request.data?.position);

    const reservationRef = db.doc(`reservations/${reservationId}`);

    await db.runTransaction(async (tx) => {
        const reservation = (await tx.get(reservationRef)).data();
        if (!reservation || reservation.clientId !== request.auth.uid) {
            throw new HttpsError("not-found", "Reservation not found.");
        }
        if (reservation.status === "checkedIn") {
            throw new HttpsError("already-exists", "You are already checked in.");
        }
        if (reservation.status !== "confirmed") {
            throw new HttpsError("failed-precondition", "This reservation can't be checked in.");
        }

        //Constant-time comparison, so the signature can't be guessed by timing
        const expected = Buffer.from(checkInSignature(reservationId, reservation.date));
        const given = Buffer.from(signature);
        if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) {
            throw new HttpsError("invalid-argument", "This code is not valid for your reservation.");
        }
        if (reservation.date !== todayInVilnius()) {
            throw new HttpsError("failed-precondition", `This code is valid on ${reservation.date}.`);
        }

        const distance = await requireAtLocation(tx, reservation, position, "Check-in only works at the location.");

        tx.update(reservationRef, {
            status: "checkedIn",
            checkedInAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
            checkInDistanceMeters: Math.round(distance),
        });
    });
    return { ok: true };
});

//If scanning fails, trainer marks attendance manually
exports.markAttendance = onCall(async (request) => {
    if (!request.auth) throw new HttpsError("unauthenticated", "Please log in again.");

    const reservationId = request.data?.reservationId;
    const attended = request.data?.attended;
    if (typeof reservationId !== "string" || reservationId === "" || typeof attended !== "boolean") {
        throw new HttpsError("invalid-argument", "Reservation or attendance is missing.");
    }

    const reservationRef = db.doc(`reservations/${reservationId}`);

    await db.runTransaction(async (tx) => {
        const reservation = (await tx.get(reservationRef)).data();
        if (!reservation || reservation.trainerId !== request.auth.uid) {
            throw new HttpsError("not-found", "Reservation not found.");
        }
        if (reservation.status !== "confirmed") {
            throw new HttpsError("failed-precondition", "Attendance is already marked or the reservation is cancelled.");
        }
        if (reservation.date > todayInVilnius()) {
            throw new HttpsError("failed-precondition", "Attendance can be marked from the training day.");
        }
        if (!attended && reservation.startAt.toMillis() > Date.now()) {
            throw new HttpsError("failed-precondition", "No-show can be marked only after the training starts.");
        }

        tx.update(
            reservationRef,
            attended
                ? { status: "checkedIn", checkedInAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() }
                : { status: "noShow", updatedAt: FieldValue.serverTimestamp() }
        );
    });
    return { ok: true };
});

//Client reports that the trainer did not come. Pays back automatically
exports.reportTrainerNoShow = onCall({ secrets: [STRIPE_SECRET_KEY] }, async (request) => {
    const uid = requireRole(request, "client", "Only clients can report a trainer no-show.");
    const reservationId = request.data?.reservationId;
    if (typeof reservationId !== "string" || reservationId === "") {
        throw new HttpsError("invalid-argument", "Reservation is missing.");
    }
    //The client must be at the gym, otherwise anyone could skip a session and ask for the money back
    const position = requirePosition(request.data?.position);
    const ref = db.doc(`reservations/${reservationId}`);

    await db.runTransaction(async (tx) => {
        const r = (await tx.get(ref)).data();
        if (!r || r.clientId !== uid) throw new HttpsError("not-found", "Reservation not found.");
        if (r.status !== "confirmed") {
            throw new HttpsError("failed-precondition", "Attendance is already marked or the reservation is cancelled.");
        }
        if (Date.now() < r.startAt.toMillis() + TRAINER_NO_SHOW_AFTER_MINUTES * 60 * 1000) {
            throw new HttpsError("failed-precondition", `You can report this ${TRAINER_NO_SHOW_AFTER_MINUTES} minutes after the start.`);
        }
        if (r.trainerPresentAt) {
            throw new HttpsError("failed-precondition", "The trainer has already opened the check-in code, so this session can't be reported. Contact support if this is wrong.");
        }
        await requireAtLocation(tx, r, position, "You can report a no-show only at the location.");
        tx.update(ref, { status: "trainerNoShow", reportedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    });

    //Marked even if Stripe fails, retryRefunds finishes the refund
    await refundReservation(reservationId).catch((e) => console.error("Refund failed, will retry", reservationId, e));
    return { ok: true };
});
