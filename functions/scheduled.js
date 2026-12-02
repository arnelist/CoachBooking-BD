const { onSchedule } = require("firebase-functions/v2/scheduler");
const { db, STRIPE_SECRET_KEY } = require("./lib/config");
const { todayInVilnius } = require("./lib/helpers");
const { refundReservation } = require("./lib/payments");
const { releaseHold } = require("./lib/holds");

//Every 5 min, free up timeslots where reservation timed out
exports.releaseExpiredHolds = onSchedule(
    { schedule: "every 5 minutes", timeZone: "Europe/Vilnius", secrets: [STRIPE_SECRET_KEY] },
    async () => {
        const snap = await db.collection("reservations").where("status", "==", "pending").get();
        const now = Date.now();
        const expired = snap.docs.filter((d) => d.data().holdExpiresAt.toMillis() <= now);
        await Promise.all(expired.map((d) => releaseHold(d.id, "timeout")));
    }
);

//Delete past days' free timeslots
exports.deletePastFreeSlots = onSchedule(
    { schedule: "every day 03:00", timeZone: "Europe/Vilnius" },
    async () => {
        const today = todayInVilnius();
        const snap = await db.collection("timeslots").where("status", "==", "free").get();
        const past = snap.docs.filter((d) => d.data().date < today);

        for (let i = 0; i < past.length; i += 500) {
            const batch = db.batch();
            past.slice(i, i + 500).forEach((d) => batch.delete(d.ref));
            await batch.commit();
        } 
    }
);

exports.retryRefunds = onSchedule(
    { schedule: "every 30 minutes", timeZone: "Europe/Vilnius", secrets: [STRIPE_SECRET_KEY] },
    async () => {
        const snap = await db
            .collection("reservations")
            .where("status", "==", "cancelled")
            .where("paymentStatus", "==", "paid")
            .get();
        for (const d of snap.docs) {
            await refundReservation(d.id).catch((e) => console.error("Refund retry failed", d.id, e));
        }
    }
);
