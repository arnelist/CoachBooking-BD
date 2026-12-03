const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { FieldValue, Timestamp } = require("firebase-admin/firestore");
const {
    db, SLOT_DURATIONS, SLOT_STEP_MINUTES, SLOT_FIRST_START, SLOT_LAST_START, BOOKING_DAYS_AHEAD,
} = require("./lib/config");
const { requireRole, requireVerifiedEmail, vilniusTime } = require("./lib/helpers");
const { enforceRateLimit } = require("./lib/rateLimit");

const pad = (n) => String(n).padStart(2, "0");
const toTime = (minutes) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;

//Trainer adds a free timeslot. Dates and times are calculated here, never taken from the app
exports.createTimeslot = onCall(async (request) => {
    const uid = requireRole(request, "trainer", "Only trainers can create timeslots.");
    requireVerifiedEmail(request);
    await enforceRateLimit(uid, "createTimeslot");

    const { date, startTime, duration } = request.data ?? {};
    if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)
        || typeof startTime !== "string" || !/^\d{2}:\d{2}$/.test(startTime)) {
        throw new HttpsError("invalid-argument", "Date or start time is not valid.");
    }
    //Rejects dates like 2026-02-31
    const parsed = new Date(`${date}T00:00:00Z`);
    if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
        throw new HttpsError("invalid-argument", "Date is not valid.");
    }
    if (!SLOT_DURATIONS.includes(duration)) {
        throw new HttpsError("invalid-argument", `Length must be ${SLOT_DURATIONS.join(", ")} minutes.`);
    }

    const [hours, minutes] = startTime.split(":").map(Number);
    const startMinutes = hours * 60 + minutes;
    if (hours > 23 || minutes > 59 || startMinutes < SLOT_FIRST_START || startMinutes > SLOT_LAST_START
        || startMinutes % SLOT_STEP_MINUTES !== 0) {
        throw new HttpsError("invalid-argument", "Start time must be between 06:00 and 23:00, on a full or half hour.");
    }
    const endMinutes = startMinutes + duration;
    if (endMinutes >= 24 * 60) {
        throw new HttpsError("invalid-argument", "The slot must end before midnight.");
    }
    const endTime = toTime(endMinutes);

    const startAt = vilniusTime(date, startTime);
    const endAt = new Date(startAt.getTime() + duration * 60 * 1000);
    const now = Date.now();
    if (startAt.getTime() <= now) {
        throw new HttpsError("failed-precondition", "This start time has already passed.");
    }
    if (startAt.getTime() >= now + BOOKING_DAYS_AHEAD * 24 * 3600 * 1000) {
        throw new HttpsError("failed-precondition", `Slots can be created up to ${BOOKING_DAYS_AHEAD} days ahead.`);
    }

    const slotRef = db.collection("timeslots").doc();
    await db.runTransaction(async (tx) => {
        const trainer = (await tx.get(db.doc(`trainers/${uid}`))).data();
        if (!trainer || trainer.status !== "approved" || !trainer.active) {
            throw new HttpsError("failed-precondition", "Your account is not approved or is inactive.");
        }

        //No overlap with any other slot of this trainer on the same day (free, held or booked)
        const sameDay = await tx.get(
            db.collection("timeslots").where("trainerId", "==", uid).where("date", "==", date)
        );
        const overlaps = sameDay.docs.some((d) => {
            const s = d.data();
            return startAt.getTime() < s.endAt.toMillis() && s.startAt.toMillis() < endAt.getTime();
        });
        if (overlaps) throw new HttpsError("already-exists", `${startTime}–${endTime} overlaps another slot.`);

        //The location always comes from the trainer's profile
        tx.create(slotRef, {
            trainerId: uid,
            locationId: trainer.locationId,
            date,
            startTime,
            endTime,
            startAt: Timestamp.fromDate(startAt),
            endAt: Timestamp.fromDate(endAt),
            status: "free",
            reservationId: null,
            holdExpiresAt: null,
            createdAt: FieldValue.serverTimestamp(),
        });
    });
    return { id: slotRef.id };
})