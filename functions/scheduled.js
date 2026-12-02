const { onSchedule } = require("firebase-functions/v2/scheduler");
const { db, STRIPE_SECRET_KEY } = require("./lib/config");
const { Timestamp } = require("firebase-admin/firestore");
const { todayInVilnius, deleteDocs } = require("./lib/helpers");
const { refundReservation } = require("./lib/payments");
const { releaseHold } = require("./lib/holds");

//Every 5 min, free up timeslots where reservation timed out
exports.releaseExpiredHolds = onSchedule(
    { schedule: "every 5 minutes", timeZone: "Europe/Vilnius", secrets: [STRIPE_SECRET_KEY] },
    async () => {
        const snap = await db
            .collection("reservations")
            .where("status", "==", "pending")
            .where("holdExpiresAt", "<=", Timestamp.now())
            .get();
        //One failing document must not stop the others
        for (const d of snap.docs) {
            await releaseHold(d.id, "timeout").catch((e) => console.error("Release failed", d.id, e));
        }
    }
);

//Delete past days' free timeslots
exports.deletePastFreeSlots = onSchedule(
    { schedule: "every day 03:00", timeZone: "Europe/Vilnius" },
    async () => {
        const snap = await db
            .collection("timeslots")
            .where("status", "==", "free")
            .where("date", "<", todayInVilnius())
            .get();
        await deleteDocs(snap.docs);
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
