const { onCall } = require("firebase-functions/v2/https");
const { AggregateField, Timestamp } = require("firebase-admin/firestore");
const { db, DAY_MS } = require("./lib/config");
const { requireAdmin, vilniusTime, failIf } = require("./lib/helpers");
const { enforceRateLimit } = require("./lib/rateLimit");

const SESSION_STATUSES = ["confirmed", "checkedIn", "completed", "cancelled", "noShow", "trainerNoShow"];
const DATE_FORMAT = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DAYS = 366;
const TOP_TRAINERS = 10;
const SCAN_LIMIT = 5000;

//A date such as 2026-02-31 is refused: it must survive the round trip
const isRealDate = (d) => typeof d === "string" && DATE_FORMAT.test(d) && !Number.isNaN(Date.parse(d)) && new Date(Date.parse(d)).toISOString().slice(0, 10) === d;
const dayAfter = (date) => new Date(Date.parse(`${date}T00:00:00Z`) + DAY_MS).toISOString().slice(0, 10);
//The database adds up and counts, no documents are sent here
const countOf = async (query) => (await query.count().get()).data().count;
const sumOf = async (query, field) => (await query.aggregate({ total: AggregateField.sum(field) }).get()).data().total;

//Trainers with the most held sessions. Reads at most SCAN_LIMIT reservations and only four of their fields
async function topTrainers(query) {
    const snap = await query.select("trainerId", "trainerName", "priceCents", "paymentStatus").limit(SCAN_LIMIT).get();
    const byTrainer = new Map();
    for (const d of snap.docs) {
        const r = d.data();
        const t = byTrainer.get(r.trainerId) ?? { trainerId: r.trainerId, name: r.trainerName, sessions: 0, cardRevenueCents: 0 };
        t.sessions += 1;
        if (r.paymentStatus === "paid") t.cardRevenueCents += r.priceCents;
        byTrainer.set(r.trainerId, t);
    }
    const trainers = [...byTrainer.values()].sort((a, b) => b.sessions - a.sessions).slice(0, TOP_TRAINERS);
    //The rating comes from the totals on the trainer document (reviews of all time)
    await Promise.all(trainers.map(async (t) => {
        const data = (await db.doc(`trainers/${t.trainerId}`).get()).data();
        t.reviews = data?.ratingCount ?? 0;
        t.rating = t.reviews > 0 ? Math.round((10 * data.ratingSum) / t.reviews) / 10 : null;
    }));
    return { trainers, truncated: snap.size === SCAN_LIMIT };
}

//Statistics of a date range (Vilnius dates, both ends included). Sessions count on the day they take place, packages on the day they were paid.
//Held sessions = checked in + completed. Cancelled and no-show sessions are never counted as held.
//Card revenue = sessions paid by card, credit sessions add nothing (the money came with the package). Amounts are before Stripe fees
exports.getStatistics = onCall(async (request) => {
    const adminId = await requireAdmin(request, "Only administrators can view statistics.");
    const { from, to } = request.data ?? {};
    const valid = [from, to].every(isRealDate);
    const days = valid ? (Date.parse(to) - Date.parse(from)) / DAY_MS + 1 : 0;
    failIf(!valid || days < 1 || days > MAX_DAYS, "invalid-argument", `Choose a range of 1-${MAX_DAYS} days.`);
    await enforceRateLimit(adminId, "getStatistics");

    const reservations = db.collection("reservations");
    const inRange = (query) => query.where("date", ">=", from).where("date", "<=", to);
    const packages = db.collection("creditPackages");
    const start = Timestamp.fromDate(vilniusTime(from, "00:00"));
    const end = Timestamp.fromDate(vilniusTime(dayAfter(to), "00:00"));
    const paidInRange = (query) => query.where("paidAt", ">=", start).where("paidAt", "<", end);

    const [counts, cardPaid, cardRefunded, creditSessions, packagesGross, packagesRefunded, top] = await Promise.all([
        Promise.all(SESSION_STATUSES.map((s) => countOf(inRange(reservations.where("status", "==", s))))),
        sumOf(inRange(reservations.where("paymentStatus", "==", "paid")), "priceCents"),
        sumOf(inRange(reservations.where("paymentStatus", "==", "refunded")), "priceCents"),
        countOf(inRange(reservations.where("paymentStatus", "==", "credit"))),
        sumOf(paidInRange(packages), "priceCents"),
        sumOf(paidInRange(packages.where("status", "==", "refunded")), "refundedCents"),
        topTrainers(inRange(reservations.where("status", "in", ["checkedIn", "completed"]))),
    ]);

    const sessions = Object.fromEntries(SESSION_STATUSES.map((s, i) => [s, counts[i]]));
    const held = sessions.checkedIn + sessions.completed;
    const missed = sessions.noShow + sessions.trainerNoShow;
    const grossCents = cardPaid + cardRefunded + packagesGross;
    const refundedCents = cardRefunded + packagesRefunded;
    return {
        from, to, sessions, held,
        attendancePercent: held + missed > 0 ? Math.round((1000 * held) / (held + missed)) / 10 : null,
        revenue: {
            grossCents, refundedCents, netCents: grossCents - refundedCents,
            cardSessionsGrossCents: cardPaid + cardRefunded, packagesGrossCents: packagesGross, creditSessions,
        },
        topTrainers: top.trainers,
        topTrainersTruncated: top.truncated,
    };
});
