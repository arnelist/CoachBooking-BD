const { setGlobalOptions } = require("firebase-functions/v2");
const { defineSecret } = require("firebase-functions/params");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");

initializeApp();
//App Check rejects calls from anything except the real app. Switch on with ENFORCE_APP_CHECK=true in
//functions/.env, only after the app sends App Check tokens (otherwise every call fails)
setGlobalOptions({ region: "europe-central2", maxInstances: 10, enforceAppCheck: process.env.ENFORCE_APP_CHECK === "true" });

const db = getFirestore();
const DAY_MS = 24 * 3600 * 1000;

//Secret keys exist only in the functions environment
const STRIPE_SECRET_KEY = defineSecret("STRIPE_SECRET_KEY");
const STRIPE_WEBHOOK_SECRET = defineSecret("STRIPE_WEBHOOK_SECRET");
const CHECKIN_SECRET = defineSecret("CHECKIN_SECRET");

const HOLD_MINUTES = 10;
//Unpaid holds one client can have at the same time, so a few accounts cannot block a trainer's whole day
const MAX_OPEN_HOLDS = 3;
const KEEP_EXPIRED_DAYS = 7;

//Waitlist: how long a client has to take a freed time, and how many queues one client can be in
//A new time proposed by the trainer waits this long for the client
const PROPOSAL_HOURS = 24;
const OFFER_MINUTES = 15;
const WAITLIST_MAX = 10;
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

//Push notifications (Expo Push Service)
const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";
const EXPO_PUSH_BATCH = 100;
const MAX_DEVICES_PER_USER = 5;
const EXPO_TOKEN_PATTERN = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]+\]$/;

//In-app notifications are deleted by a Firestore TTL policy after this many days
const NOTIFICATION_TTL_DAYS = 30;

//Hours before the start, and how wide the window is. The job runs every 15 min, the window is twice that
const REMINDERS = [
    { hours: 24, text: "tomorrow", email: true },
    { hours: 2, text: "in 2 hours" },
];
const REMINDER_WINDOW_MINUTES = 30;

//Push receipts: Expo answers a few minutes after the push, tickets are kept until then
const EXPO_RECEIPTS_URL = "https://exp.host/--/api/v2/push/getReceipts";
const RECEIPT_DELAY_MINUTES = 15;

//A phone that has not opened the app for this long is forgotten (Firestore TTL on devices.deleteAt)
const DEVICE_TTL_DAYS = 60;

//Calls allowed per user in a time window (see lib/rateLimit.js). Check-in is strict, because codes could be guessed
const RATE_LIMITS = {
    sendMessage: { max: 30, seconds: 60 },
    createReservation: { max: 10, seconds: 600 },
    createTimeslot: { max: 60, seconds: 600 },
    checkIn: { max: 10, seconds: 600 },
    registerPushToken: { max: 10, seconds: 3600 },
    createPackagePurchase: { max: 10, seconds: 3600 },
    createTicket: { max: 5, seconds: 3600 },
    replyTicket: { max: 30, seconds: 3600 },
    exportMyData: { max: 3, seconds: 3600 },
    deleteAccount: { max: 5, seconds: 3600 },
    sendPasswordReset: { max: 10, seconds: 3600 },
    changeUserEmail: { max: 20, seconds: 3600 },
    createUser: { max: 20, seconds: 3600 },
    saveReview: { max: 20, seconds: 3600 },
    deleteReview: { max: 20, seconds: 3600 },
    replyReview: { max: 20, seconds: 3600 },
    getStatistics: { max: 30, seconds: 3600 },
    markAttendance: { max: 60, seconds: 3600 },
    reportTrainerNoShow: { max: 10, seconds: 3600 },
    cancelReservation: { max: 30, seconds: 3600 },
    trainerCancelReservation: { max: 30, seconds: 3600 },
    proposeReschedule: { max: 20, seconds: 3600 },
    respondReschedule: { max: 30, seconds: 3600 },
    saveScheduleTemplate: { max: 30, seconds: 3600 },
    joinWaitlist: { max: 20, seconds: 3600 },
    leaveWaitlist: { max: 30, seconds: 3600 },
    declineOffer: { max: 30, seconds: 3600 },
    cancelPendingReservation: { max: 30, seconds: 3600 },
    openConversation: { max: 60, seconds: 3600 },
    deleteTrainer: { max: 20, seconds: 3600 },
    setUserRole: { max: 30, seconds: 3600 },
    adminRefund: { max: 30, seconds: 3600 },
    removeProfilePhoto: { max: 30, seconds: 3600 },
    verifyUserEmail: { max: 30, seconds: 3600 },
    deleteUser: { max: 20, seconds: 3600 },
    hideReview: { max: 60, seconds: 3600 },
    closeTicket: { max: 60, seconds: 3600 },
    syncRole: { max: 60, seconds: 3600 },
};

const GMAIL_USER = defineSecret("GMAIL_USER");
const GMAIL_APP_PASSWORD = defineSecret("GMAIL_APP_PASSWORD");

//Client may report a missing trainer this long after the start. Unmarked sessions are closed after this many hours
const TRAINER_NO_SHOW_AFTER_MINUTES = 15;
//The trainer marks attendance from this long before the start, and a client no-show only this long after the start
const ATTENDANCE_OPEN_MINUTES = 15;
const CLIENT_NO_SHOW_AFTER_MINUTES = 15;
const COMPLETE_AFTER_HOURS = 24;

//Session packages: sizes, discounts (percent) and how long credits are valid
const PACKAGE_SIZES = [5, 10, 20];
const PACKAGE_DISCOUNT_PERCENT = 10;
const BUNDLE_SETS = [1, 2, 3]; //the bundle holds this many credits of every duration
const BUNDLE_DISCOUNT_PERCENT = 20;
const PACKAGE_VALID_DAYS = 90;
const PACKAGE_RETURN_DAYS = 14;
//Custom bundle: the client picks the sessions. The discount grows with the total number of sessions
const CUSTOM_BUNDLE_MAX_SESSIONS = 40;
const CUSTOM_BUNDLE_DISCOUNTS = [{ min: 20, percent: 20 }, { min: 10, percent: 15 }, { min: 5, percent: 10 }];
const PACKAGE_PENDING_MINUTES = 60; //an unpaid package is cancelled after this long

const AUDIT_KEEP_DAYS = 365;
const TICKET_KEEP_DAYS = 365;

const TICKET_CATEGORIES = ["bug", "account", "reservation", "payment", "timeslot", "suggestion", "other"];
const TICKET_FIRST_NUMBER = 1000;

const DELETED_USER_NAME = "Deleted user";

module.exports = {
    db,
    DAY_MS,
    STRIPE_SECRET_KEY,
    STRIPE_WEBHOOK_SECRET,
    CHECKIN_SECRET,
    HOLD_MINUTES,
    MAX_OPEN_HOLDS,
    KEEP_EXPIRED_DAYS,
    OFFER_MINUTES,
    PROPOSAL_HOURS,
    WAITLIST_MAX,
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
    EXPO_PUSH_URL,
    EXPO_PUSH_BATCH,
    MAX_DEVICES_PER_USER,
    EXPO_TOKEN_PATTERN,
    NOTIFICATION_TTL_DAYS,
    REMINDERS,
    REMINDER_WINDOW_MINUTES,
    EXPO_RECEIPTS_URL,
    RECEIPT_DELAY_MINUTES,
    DEVICE_TTL_DAYS,
    RATE_LIMITS,
    GMAIL_USER,
    GMAIL_APP_PASSWORD,
    TRAINER_NO_SHOW_AFTER_MINUTES,
    ATTENDANCE_OPEN_MINUTES,
    CLIENT_NO_SHOW_AFTER_MINUTES,
    COMPLETE_AFTER_HOURS,
    PACKAGE_SIZES,
    PACKAGE_DISCOUNT_PERCENT,
    BUNDLE_SETS,
    BUNDLE_DISCOUNT_PERCENT,
    PACKAGE_VALID_DAYS,
    PACKAGE_RETURN_DAYS,
    PACKAGE_PENDING_MINUTES,
    CUSTOM_BUNDLE_MAX_SESSIONS,
    CUSTOM_BUNDLE_DISCOUNTS,
    AUDIT_KEEP_DAYS,
    TICKET_KEEP_DAYS,
    TICKET_CATEGORIES,
    TICKET_FIRST_NUMBER,
    DELETED_USER_NAME,
};
