//Calendar file for one session. The UID is the reservation ID, so a rescheduled session
//updates the same calendar event instead of creating a second one
const stamp = (date) => date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const escape = (text) => text.replace(/[\\,;]/g, "\\$&");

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