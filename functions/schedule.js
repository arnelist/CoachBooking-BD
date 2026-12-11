const { onCall } = require("firebase-functions/v2/https");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const { FieldValue } = require("firebase-admin/firestore");
const { db } = require("./lib/config");
const { requireRole, requireVerifiedEmail, failIf, deleteDocs } = require("./lib/helpers");
const { enforceRateLimit } = require("./lib/rateLimit");
const { checkDate, checkTimes, generateTemplateSlots, bookingDates } = require("./lib/timeslots");

const MAX_RULES = 20;
const MAX_DAYS_OFF = 60;

//Rules: weekday (0 = Sunday), start time and length. Two rules of one weekday must not overlap
function checkRules(rules) {
    failIf(!Array.isArray(rules) || rules.length > MAX_RULES, "invalid-argument", `A template can have at most ${MAX_RULES} slots.`);
    const clean = rules.map((r) => {
        failIf(!Number.isInteger(r?.weekday) || r.weekday < 0 || r.weekday > 6, "invalid-argument", "Weekday is not valid.");
        const { startMinutes, endMinutes } = checkTimes(r.startTime, r.duration);
        return { weekday: r.weekday, startTime: r.startTime, duration: r.duration, startMinutes, endMinutes };
    });
    const overlap = clean.some((a, i) => clean.some((b, j) =>
        i < j && a.weekday === b.weekday && a.startMinutes < b.endMinutes && b.startMinutes < a.endMinutes));
    failIf(overlap, "invalid-argument", "Two slots of the same weekday overlap.");
    return clean.map(({ weekday, startTime, duration }) => ({ weekday, startTime, duration }));
}

function checkDaysOff(daysOff) {
    failIf(!Array.isArray(daysOff) || daysOff.length > MAX_DAYS_OFF, "invalid-argument", `You can mark at most ${MAX_DAYS_OFF} days off.`);
    daysOff.forEach(checkDate);
    return [...new Set(daysOff)].sort();
}

//The trainer's weekly template: the server creates the slots of the next days from it (now and every night).
//Days off remove the free slots of that day, booked ones stay. Existing reservations are never changed
exports.saveScheduleTemplate = onCall(async (request) => {
    const uid = requireRole(request, "trainer", "Only trainers can change the template.");
    requireVerifiedEmail(request);
    await enforceRateLimit(uid, "saveScheduleTemplate");

    const template = {
        enabled: request.data?.enabled === true,
        rules: checkRules(request.data?.rules),
        daysOff: checkDaysOff(request.data?.daysOff),
        timezone: "Europe/Vilnius",
    };
    await db.doc(`scheduleTemplates/${uid}`).set({ ...template, updatedAt: FieldValue.serverTimestamp() });

    const dates = bookingDates().filter((d) => template.daysOff.includes(d));
    if (dates.length > 0) {
        const slots = await db.collection("timeslots").where("trainerId", "==", uid).where("date", "in", dates).get();
        //Each slot is checked again while deleting: one that was booked a moment ago stays
        for (const d of slots.docs) {
            const removed = await db.runTransaction(async (tx) => {
                //A time that is offered to a waiting client is removed too, the day is off
                const open = ["free", "offered"].includes((await tx.get(d.ref)).data()?.status);
                if (open) tx.delete(d.ref);
                return open;
            });
            //Clients that were waiting for this time are released with it
            if (removed) await deleteDocs((await db.collection("waitlist").where("timeslotId", "==", d.id).get()).docs);
        }
    }
    return { created: template.enabled ? await generateTemplateSlots(uid, template) : 0 };
});

//Every night, the slots of the next days are created from the templates
exports.generateTemplateSlots = onSchedule(
    { schedule: "every day 02:00", timeZone: "Europe/Vilnius" },
    async () => {
        const snap = await db.collection("scheduleTemplates").where("enabled", "==", true).get();
        for (const d of snap.docs) {
            await generateTemplateSlots(d.id, d.data()).catch((e) => console.error("Template failed", d.id, e));
        }
    }
);
