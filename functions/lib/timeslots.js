const { HttpsError } = require("firebase-functions/v2/https");
const { FieldValue, Timestamp } = require("firebase-admin/firestore");
const {
    db, SLOT_DURATIONS, SLOT_STEP_MINUTES, SLOT_FIRST_START, SLOT_LAST_START, BOOKING_DAYS_AHEAD, DAY_MS } = require("./config");
const { vilniusTime, todayInVilnius, failIf } = require("./helpers");

const pad = (n) => String(n).padStart(2, "0");
const toTime = (minutes) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;

//Rejects dates like 2026-02-31
function checkDate(date) {
    failIf(typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date), "invalid-argument", "Date is not valid.");
    const parsed = new Date(`${date}T00:00:00Z`);
    failIf(Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date, "invalid-argument", "Date is not valid.");
}

//Start time and length of a slot (or of a template rule). Returns the minutes of the start and of the end
function checkTimes(startTime, duration) {
    failIf(typeof startTime !== "string" || !/^\d{2}:\d{2}$/.test(startTime), "invalid-argument", "Date or start time is not valid.");
    failIf(!SLOT_DURATIONS.includes(duration), "invalid-argument", `Length must be ${SLOT_DURATIONS.join(", ")} minutes.`);
    const [hours, minutes] = startTime.split(":").map(Number);
    const startMinutes = hours * 60 + minutes;
    failIf(
        hours > 23 || minutes > 59 || startMinutes < SLOT_FIRST_START || startMinutes > SLOT_LAST_START || startMinutes % SLOT_STEP_MINUTES !== 0,
        "invalid-argument", `Start time must be between ${toTime(SLOT_FIRST_START)} and ${toTime(SLOT_LAST_START)}, on a full or half hour.`
    );
    failIf(startMinutes + duration >= 24 * 60, "invalid-argument", "The slot must end before midnight.");
    return { startMinutes, endMinutes: startMinutes + duration };
}

//Creates a free timeslot of the trainer. Dates and times are calculated here, never taken from the app.
//The location always comes from the trainer's profile. Returns the new ID
async function createSlot(trainerId, { date, startTime, duration }) {
    checkDate(date);
    const { endMinutes } = checkTimes(startTime, duration);
    const endTime = toTime(endMinutes);

    const startAt = vilniusTime(date, startTime);
    const endAt = new Date(startAt.getTime() + duration * 60 * 1000);
    const now = Date.now();
    failIf(startAt.getTime() <= now, "failed-precondition", "This start time has already passed.");
    failIf(startAt.getTime() >= now + BOOKING_DAYS_AHEAD * DAY_MS, "failed-precondition", `Slots can be created up to ${BOOKING_DAYS_AHEAD} days ahead.`);

    const slotRef = db.collection("timeslots").doc();
    await db.runTransaction(async (tx) => {
        const trainer = (await tx.get(db.doc(`trainers/${trainerId}`))).data();
        failIf(!trainer || trainer.status !== "approved" || !trainer.active, "failed-precondition", "Your account is not approved or is inactive.");

        //No overlap with any other slot of this trainer on the same day (free, held or booked)
        const sameDay = await tx.get(
            db.collection("timeslots").where("trainerId", "==", trainerId).where("date", "==", date)
        );
        const overlaps = sameDay.docs.some((d) => {
            const s = d.data();
            return startAt.getTime() < s.endAt.toMillis() && s.startAt.toMillis() < endAt.getTime();
        });
        failIf(overlaps, "already-exists", `${startTime}–${endTime} overlaps another slot.`);

        tx.create(slotRef, {
            trainerId,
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
    return slotRef.id;
}

const addDays = (date, days) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

//The next BOOKING_DAYS_AHEAD days (from today in Vilnius) as dates
const bookingDates = () => Array.from({ length: BOOKING_DAYS_AHEAD + 1 }, (_, i) => addDays(todayInVilnius(), i));

//Creates the slots of a weekly template for the days that can be booked. Days off win over the weekly rules.
//Repeating it is safe: a slot that overlaps an existing one (also a booked one) is skipped. Returns how many were created
async function generateTemplateSlots(trainerId, { rules, daysOff }) {
    let created = 0;
    for (const date of bookingDates()) {
        if (daysOff.includes(date)) continue;
        const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
        for (const rule of rules.filter((r) => r.weekday === weekday)) {
            try {
                await createSlot(trainerId, { date, startTime: rule.startTime, duration: rule.duration });
                created++;
            } catch (e) {
                if (!(e instanceof HttpsError)) throw e;
            }
        }
    }
    return created;
}

module.exports = { checkDate, checkTimes, createSlot, generateTemplateSlots, bookingDates };
