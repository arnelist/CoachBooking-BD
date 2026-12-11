const Stripe = require("stripe");
const crypto = require("crypto");
const { db, STRIPE_SECRET_KEY, CHECKIN_SECRET, CHAT_OPEN_STATUSES } = require("./config");
const { HttpsError } = require("firebase-functions/v2/https");

//Login and role come from token, never from request. Returns UID
function requireRole(request, role, message) {
    if (!request.auth) throw new HttpsError("unauthenticated", "Please log in again.");
    if (request.auth.token.role !== role) throw new HttpsError("permission-denied", message);
    return request.auth.uid;
}

//Administrator actions check the live profile too: a demoted or deleted administrator keeps a valid token for about an hour
async function requireAdmin(request, message) {
    const uid = requireRole(request, "admin", message);
    if ((await db.doc(`users/${uid}`).get()).data()?.role !== "admin") throw new HttpsError("permission-denied", message);
    return uid;
}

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

//The moment when the clock in Vilnius shows this date and time (handles summer/winter time)
function vilniusTime(date, time) {
    const guess = new Date(`${date}T${time}:00Z`);
    const offset = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Vilnius", timeZoneName: "longOffset" })
        .formatToParts(guess)
        .find((p) => p.type === "timeZoneName").value; //for example "GMT+02:00"
    const match = offset.match(/GMT([+-])(\d{2}):(\d{2})/);
    const minutes = match ? (match[1] === "+" ? 1 : -1) * (Number(match[2]) * 60 + Number(match[3])) : 0;
    return new Date(guess.getTime() - minutes * 60 * 1000);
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

//The token is issued by Firebase, so email_verified can't be faked by the app
function requireVerifiedEmail(request) {
    if (request.auth?.token.email_verified !== true) {
        throw new HttpsError("failed-precondition", "Please verify your email address first.");
    }
}

//Distance between two GPS points in meters (haversine formula)
function distanceMeters(lat1, lon1, lat2, lon2) {
    const EARTH_RADIUS = 6371000;
    const rad = (deg) => (deg * Math.PI) / 180;
    const a = Math.sin(rad(lat2 - lat1) / 2) ** 2
        + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
    return 2 * EARTH_RADIUS * Math.asin(Math.sqrt(a));
}

//Trimmed text of limited length, otherwise an invalid-argument error
function requireText(value, label, maxLength, optional = false) {
    const text = typeof value === "string" ? value.trim() : "";
    if (text === "" && !optional) throw new HttpsError("invalid-argument", `${label} is required.`);
    if (text.length > maxLength) {
        throw new HttpsError("invalid-argument", `${label} can be at most ${maxLength} characters.`);
    }
    return text;
}

//A non-empty string, such as a document ID sent by the app
const isId = (value) => typeof value === "string" && value !== "";

//Throw an HttpsError when the condition is true
function failIf(condition, code, message) {
    if (condition) throw new HttpsError(code, message);
}

module.exports = { failIf, isId, stripe, todayInVilnius, checkInSignature, deleteDocs, isChatOpen, requireRole, requireAdmin, requireVerifiedEmail, vilniusTime, distanceMeters, requireText };