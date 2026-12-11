//Calendar file for one session. The UID is the reservation ID, so a rescheduled session
//updates the same calendar event instead of creating a second one
const stamp = (date) => date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
//Line breaks are removed: they would start a new line (and a new property) in the file
const escape = (text) => text.replace(/[\r\n]+/g, " ").replace(/[\\,;]/g, "\\$&");

function buildIcs({ reservationId, startAt, endAt, summary, location }) {
    return [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//CoachBooking//EN",
        "METHOD:PUBLISH",
        "BEGIN:VEVENT",
        `UID:${reservationId}@coachbooking`,
        `SEQUENCE:${Math.floor(Date.now() / 1000)}`, //a higher number replaces earlier event
        `DTSTAMP:${stamp(new Date())}`,
        `DTSTART:${stamp(startAt)}`,
        `DTEND:${stamp(endAt)}`,
        `SUMMARY:${escape(summary)}`,
        `LOCATION:${escape(location)}`,
        "END:VEVENT",
        "END:VCALENDAR",
    ].join("\r\n");
}

module.exports = { buildIcs };