const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { FieldValue } = require("firebase-admin/firestore");
const crypto = require("crypto");
const { db, CHECKIN_SECRET, MAX_GPS_ACCURACY_METERS } = require("./lib/config");
const { todayInVilnius, checkInSignature, distanceMeters } = require("./lib/helpers");
const { enforceRateLimit } = require("./lib/rateLimit");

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

    const position = request.data?.position;
    if (!position 
        || ![position.latitude, position.longitude, position.accuracy].every(Number.isFinite)
        || Math.abs(position.latitude) > 90
        || Math.abs(position.longitude) > 180) {
        throw new HttpsError("invalid-argument", "Your location is missing.");
    }
    if (position.accuracy > MAX_GPS_ACCURACY_METERS) {
        throw new HttpsError("failed-precondition", "Your GPS accuracy is too weak. Move to an open area and try again.");
    }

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

        //The reads must come before write, so location is read here
        const location = (await tx.get(db.doc(`locations/${reservation.locationId}`))).data();
        if (!location || ![location.latitude, location.longitude, location.radiusMeters].every(Number.isFinite)) {
            throw new HttpsError("failed-precondition", "This location has no coordinates yet. Ask the trainer to mark attendance.");
        }
        const distance = distanceMeters(position.latitude, position.longitude, location.latitude, location.longitude);
        if (distance > location.radiusMeters) {
            throw new HttpsError("failed-precondition", `You are about ${Math.round(distance)} m from the gym. Check-in only works at the location.`);
        }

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
