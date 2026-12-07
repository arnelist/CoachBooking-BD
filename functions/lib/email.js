const nodemailer = require("nodemailer");
const { getAuth } = require("firebase-admin/auth");
const { db, GMAIL_USER, GMAIL_APP_PASSWORD } = require("./config");
const { buildIcs } = require("./ics");

//Sends one email to the user's verified address. Never throws: a failed email must not break the action
async function sendEmail(uid, { subject, text, ics }) {
    try {
        const user = (await db.doc(`users/${uid}`).get()).data();
        if (user?.emailNotifications === false) return; //user has opted out of email notifications

        const account = await getAuth().getUser(uid);
        if (!account.email || !account.emailVerified) return;

        const transport = nodemailer.createTransport({
            service: "gmail",
            auth: {
                user: GMAIL_USER.value(),
                pass: GMAIL_APP_PASSWORD.value(),
            },
        });
        await transport.sendMail({
            from: `CoachBooking <${GMAIL_USER.value()}>`,
            to: account.email,
            subject,
            text: `${text}\n\nYou can switch these emails off in the app: Profile > Settings.`,
            attachments: ics ? [{ filename: "session.ics", content: ics, contentType: "text/calendar; method=PUBLISH" }] : [],
        });
    } catch (e) {
        console.error("Email failed", uid, e);
    }
}

async function sendAccountEmail(to, { subject, text }) {
    const transport = nodemailer.createTransport({
        service: "gmail",
        auth: { user: GMAIL_USER.value(), pass: GMAIL_APP_PASSWORD.value() },
    });
    await transport.sendMail({ from: `CoachBooking <${GMAIL_USER.value()}>`, to, subject, text });
}

//The facts about a session, used in every email
const sessionDetails = (r) =>
    `Trainer: ${r.trainerName}\nDate: ${r.date}, ${r.startTime}-${r.endTime}\nLocation: ${r.locationName}\nPrice: ${(r.priceCents / 100).toFixed(2)} EUR`;

//Calendar file of a reservation (same UID every time, so a moved session updates the event)
const sessionCalendar = (reservationId, r) => buildIcs({
    reservationId, startAt: r.startAt.toDate(), endAt: r.endAt.toDate(),
    summary: `Training with ${r.trainerName}`, location: r.locationName,
});

module.exports = { sendEmail, sessionDetails, sessionCalendar, sendAccountEmail };