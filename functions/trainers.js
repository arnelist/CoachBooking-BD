const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { FieldValue } = require("firebase-admin/firestore");
const { db, MIN_RATE_CENTS, MAX_RATE_CENTS } = require("./lib/config");
const { requireRole, requireVerifiedEmail, requireText } = require("./lib/helpers");

//Trainer edits own profile. Name, location, status and active flag stay with the administrator
exports.updateTrainerProfile = onCall(async (request) => {
    const uid = requireRole(request, "trainer", "Only trainers can edit a trainer profile");
    requireVerifiedEmail(request);

    const { specialization, education, description, hourlyRateCents } = request.data ?? {};
    const update = {
        specialization: requireText(specialization, "Specialization", 80),
        education: requireText(education, "Education", 500),
        description: requireText(description, "Description", 1000, true),
    };
    if (!Number.isInteger(hourlyRateCents) || hourlyRateCents < MIN_RATE_CENTS || hourlyRateCents > MAX_RATE_CENTS) {
        throw new HttpsError("invalid-argument", "Hourly rate must be between 1 and 1000 EUR.");
    }

    const ref = db.doc(`trainers/${uid}`);
    const trainer = (await ref.get()).data();
    if (trainer?.status !== "approved" || trainer.active !== true) {
        throw new HttpsError("failed-precondition", "Only approved and active trainers can edit their profile.");
    }

    await ref.update({ ...update, hourlyRateCents, updatedAt: FieldValue.serverTimestamp() });
    return { ok: true };
});