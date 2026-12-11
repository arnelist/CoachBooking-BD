const { onCall } = require("firebase-functions/v2/https");
const { requireRole, requireVerifiedEmail } = require("./lib/helpers");
const { enforceRateLimit } = require("./lib/rateLimit");
const { createSlot } = require("./lib/timeslots");

//Trainer adds a free timeslot. Dates and times are calculated here, never taken from the app
exports.createTimeslot = onCall(async (request) => {
    const uid = requireRole(request, "trainer", "Only trainers can create timeslots.");
    requireVerifiedEmail(request);
    await enforceRateLimit(uid, "createTimeslot");
    return { id: await createSlot(uid, request.data ?? {}) };
});
