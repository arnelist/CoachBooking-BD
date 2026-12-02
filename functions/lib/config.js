const { setGlobalOptions } = require("firebase-functions/v2");
const { defineSecret } = require("firebase-functions/params");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");

initializeApp();
setGlobalOptions({ region: "europe-central2", maxInstances: 10 });

const db = getFirestore();

//Secret keys exist only in the functions environment
const STRIPE_SECRET_KEY = defineSecret("STRIPE_SECRET_KEY");
const STRIPE_WEBHOOK_SECRET = defineSecret("STRIPE_WEBHOOK_SECRET");
const CHECKIN_SECRET = defineSecret("CHECKIN_SECRET");

const HOLD_MINUTES = 10;
const KEEP_EXPIRED_DAYS = 7;
const CURRENCY = "eur";
const CANCEL_HOURS = 24;
//Messages can be sent while the paid reservation is active. Afterwards the chat is read-only
const CHAT_OPEN_STATUSES = ["confirmed", "checkedIn"];
const PREVIEW_LENGTH = 100;
const MAX_MESSAGE_LENGTH = 1000;
const MESSAGE_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;
const DELETED_TRAINER_NAME = "Deleted trainer";
const ROLES = ["client", "trainer", "admin"];

//Timeslot rules (the same limits as in the trainer's schedule screen)
const SLOT_DURATIONS = [30, 45, 60, 90, 120];
const SLOT_STEP_MINUTES = 30;
const SLOT_FIRST_START = 6 * 60;
const SLOT_LAST_START = 23 * 60;
const BOOKING_DAYS_AHEAD = 7;

//Stripe accepts payments of at least 0.50 EUR
const MIN_PAYMENT_CENTS = 50;

//Check-in is rejected when the phone reports a GPS accuracy worse than this
const MAX_GPS_ACCURACY_METERS = 100;

//Hourly rate limits in cents (the same limits as in the Firestore rules)
const MIN_RATE_CENTS = 100;
const MAX_RATE_CENTS = 100000;

module.exports = {
    db,
    STRIPE_SECRET_KEY,
    STRIPE_WEBHOOK_SECRET,
    CHECKIN_SECRET,
    HOLD_MINUTES,
    KEEP_EXPIRED_DAYS,
    CURRENCY,
    CANCEL_HOURS,
    CHAT_OPEN_STATUSES,
    PREVIEW_LENGTH,
    MAX_MESSAGE_LENGTH,
    MESSAGE_ID_PATTERN,
    DELETED_TRAINER_NAME,
    ROLES,
    SLOT_DURATIONS,
    SLOT_STEP_MINUTES,
    SLOT_FIRST_START,
    SLOT_LAST_START,
    BOOKING_DAYS_AHEAD,
    MIN_PAYMENT_CENTS,
    MAX_GPS_ACCURACY_METERS,
    MIN_RATE_CENTS,
    MAX_RATE_CENTS,
};
