const Stripe = require("stripe");
const crypto = require("crypto");
const { db, STRIPE_SECRET_KEY, CHECKIN_SECRET, CHAT_OPEN_STATUSES } = require("./config");

//Delete many documents, BulkWriter splits them into batches itself
async function deleteDocs(docs) {
    const writer = db.bulkWriter();
    docs.forEach((d) => writer.delete(d.ref));
    await writer.close();
}

function stripe() {
    return new Stripe(STRIPE_SECRET_KEY.value());
}

//Today's date
function todayInVilnius() {
    return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Vilnius" }).format(new Date());
}

//QR-code signature: valid only for this reservation on training day
function checkInSignature(reservationId, date) {
    return crypto
        .createHmac("sha256", CHECKIN_SECRET.value())
        .update(`${reservationId}:${date}`)
        .digest("base64url");
}

//New messages are allowed only for an active reservation, not for a cancelled or finished one
function isChatOpen(reservation) {
    return CHAT_OPEN_STATUSES.includes(reservation.status) && reservation.endAt.toMillis() > Date.now();
}

module.exports = { stripe, todayInVilnius, checkInSignature, deleteDocs, isChatOpen };
