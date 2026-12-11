const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { FieldValue } = require("firebase-admin/firestore");
const { getAuth } = require("firebase-admin/auth");
const { db, STRIPE_SECRET_KEY, GMAIL_USER, GMAIL_APP_PASSWORD } = require("./lib/config");
const { refundReservation } = require("./lib/payments");
const { cancelConfirmedReservation } = require("./lib/holds");
const { removeTrainerData } = require("./lib/trainers");
const { removeClientData } = require("./lib/clients");
const { requireAdmin, failIf, isId } = require("./lib/helpers");
const { audit } = require("./lib/audit");
const { getStorage } = require("firebase-admin/storage");
const { enforceRateLimit } = require("./lib/rateLimit");
const { sendAccountEmail } = require("./lib/email");

const requiredText = (value, max) => typeof value === "string" && value.trim() !== "" && value.trim().length <= max;

//Admin deleted trainer (includes acc and reservations)
//Future paid reservations are refunded
exports.deleteTrainer = onCall(
    { secrets: [STRIPE_SECRET_KEY], timeoutSeconds: 300 },
    async (request) => {
        const adminId = await requireAdmin(request, "Only administrators can delete trainers.");
        await enforceRateLimit(adminId, "deleteTrainer");
        const trainerId = request.data?.trainerId;
        failIf(!isId(trainerId), "invalid-argument", "Trainer is missing.");

        const [trainerSnap, userSnap] = await Promise.all([
            db.doc(`trainers/${trainerId}`).get(),
            db.doc(`users/${trainerId}`).get(),
        ]);
        //Also works when a previous attempt deleted only part of the data
        failIf(!trainerSnap.exists && userSnap.data()?.role !== "trainer", "not-found", "Trainer not found.");

        const refundedPackageCents = await removeTrainerData(trainerId, { adminId, action: "trainer.delete" });
        try {
            await getAuth().deleteUser(trainerId);
        } catch (e) {
            if (e.code !== "auth/user-not-found") throw e;
        }
        await userSnap.ref.delete();
        await getStorage().bucket().file(`avatars/${trainerId}/avatar.jpg`).delete({ ignoreNotFound: true });

        await audit({
            actorId: adminId, action: "trainer.delete", targetType: "trainer", targetId: trainerId,
            details: { refundedPackageCents },
        });
        return { ok: true };
    }
);

//Admin changes a role: client or trainer -> admin, admin -> client.
//A trainer loses the trainer data first (clients get their money back), the account stays
exports.setUserRole = onCall(
    { secrets: [STRIPE_SECRET_KEY], timeoutSeconds: 300 },
    async (request) => {
        const adminId = await requireAdmin(request, "Only administrators can change roles.");
        await enforceRateLimit(adminId, "setUserRole");
        const { userId, role } = request.data ?? {};
        failIf(!isId(userId) || !["admin", "client"].includes(role), "invalid-argument", "User or role is invalid.");
        failIf(userId === adminId, "failed-precondition", "You cannot change your own role.");

        const userRef = db.doc(`users/${userId}`);
        const from = (await userRef.get()).data()?.role;
        failIf(!from, "not-found", "User not found.");
        failIf(from === role || (role === "client" && from !== "admin"), "failed-precondition", "This role change is not allowed.");

        let refundedPackageCents = 0;
        if (from === "trainer") {
            refundedPackageCents = await removeTrainerData(userId, { adminId, action: "user.role" });
        }
        await userRef.update({ role, updatedAt: FieldValue.serverTimestamp() });
        //The role is also in the login token: set it and sign the user out of old sessions
        await getAuth().setCustomUserClaims(userId, { role });
        await getAuth().revokeRefreshTokens(userId);

        await audit({
            actorId: adminId, action: "user.role", targetType: "user", targetId: userId,
            details: { from, to: role, refundedPackageCents },
        });
        return { ok: true };
    }
);

//Support refund: the whole payment of a reservation goes back to the client.
//A future booking is cancelled too, so the time becomes free again
exports.adminRefund = onCall(
    { secrets: [STRIPE_SECRET_KEY], timeoutSeconds: 120 },
    async (request) => {
        const adminId = await requireAdmin(request, "Only administrators can refund payments.");
        await enforceRateLimit(adminId, "adminRefund");
        const { reservationId, reason } = request.data ?? {};
        failIf(!isId(reservationId) || !requiredText(reason, 200), "invalid-argument", "Reservation and reason are required.");

        const reservation = (await db.doc(`reservations/${reservationId}`).get()).data();
        failIf(!reservation, "not-found", "Reservation not found.");
        failIf(!["paid", "credit"].includes(reservation.paymentStatus), "failed-precondition", "There is no payment or credit to return.");

        if (reservation.status === "confirmed" && reservation.startAt.toMillis() > Date.now()) {
            await cancelConfirmedReservation(reservationId, () => {}, { cancelledBy: "admin", cancelReason: reason.trim() });
        }
        //If Stripe failed above, the nightly retry finishes it; calling again is safe (idempotency key)
        await refundReservation(reservationId);

        await audit({
            actorId: adminId, action: "payment.refund", targetType: "reservation", targetId: reservationId,
            details: { reason: reason.trim() },
        });
        return { ok: true };
    }
);

//Moderation: the administrator removes an inappropriate profile photo
exports.removeProfilePhoto = onCall(async (request) => {
    const adminId = await requireAdmin(request, "Only administrators can remove photos.");
    await enforceRateLimit(adminId, "removeProfilePhoto");
    const userId = request.data?.userId;
    failIf(!isId(userId), "invalid-argument", "User is missing.");
    await getStorage().bucket().file(`avatars/${userId}/avatar.jpg`).delete({ ignoreNotFound: true });
    await audit({ actorId: adminId, action: "photo.remove", targetType: "user", targetId: userId });
    return { ok: true };
});

const userIdOf = (request) => {
    const userId = request.data?.userId;
    failIf(!isId(userId), "invalid-argument", "User is missing.");
    return userId;
};
//Another administrator's account is not changed from here (an e-mail change plus verification would take it over)
const refuseAdmin = (user, adminId) => {
    failIf(user.customClaims?.role === "admin" && user.uid !== adminId, "permission-denied", "Administrator accounts cannot be changed here.");
};
const authUser = (userId) => getAuth().getUser(userId).catch(() => { throw new HttpsError("not-found", "User not found."); });

exports.verifyUserEmail = onCall(async (request) => {
    const adminId = await requireAdmin(request, "Only administrators can verify emails.");
    await enforceRateLimit(adminId, "verifyUserEmail");
    const userId = userIdOf(request);
    refuseAdmin(await authUser(userId), adminId);
    await getAuth().updateUser(userId, { emailVerified: true });
    await audit({ actorId: adminId, action: "user.verify", targetType: "user", targetId: userId });
    return { ok: true };
});

exports.sendPasswordReset = onCall({ secrets: [GMAIL_USER, GMAIL_APP_PASSWORD] }, async (request) => {
    const adminId = await requireAdmin(request, "Only administrators can send password resets.");
    const userId = userIdOf(request);
    await enforceRateLimit(adminId, "sendPasswordReset");
    const user = await authUser(userId);
    const link = await getAuth().generatePasswordResetLink(user.email);
    try {
        await sendAccountEmail(user.email, {
            subject: "Reset your CoachBooking password",
            text: `An administrator sent you this link to set a new password:\n\n${link}\n\nIf you did not expect it, you can ignore this email.`,
        });
    } catch (e) {
        console.error("Password reset email failed", userId, e);
        throw new HttpsError("unavailable", "The email could not be sent. Please try again.");
    }
    await audit({ actorId: adminId, action: "user.passwordReset", targetType: "user", targetId: userId });
    return { ok: true };
});

exports.changeUserEmail = onCall(async (request) => {
    const adminId = await requireAdmin(request, "Only administrators can change emails.");
    const userId = userIdOf(request);
    const email = typeof request.data?.email === "string" ? request.data.email.trim().toLowerCase() : "";
    failIf(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254, "invalid-argument", "Enter a valid email address.");
    failIf(userId === adminId, "failed-precondition", "You cannot change your own email here.");
    await enforceRateLimit(adminId, "changeUserEmail");

    const user = await authUser(userId);
    refuseAdmin(user, adminId);
    failIf(user.email === email, "failed-precondition", "This is already the user's email.");
    const taken = await getAuth().getUserByEmail(email).then(() => true, () => false);
    failIf(taken, "already-exists", "This email is already in use.");

    await getAuth().updateUser(userId, { email, emailVerified: false });
    await db.doc(`users/${userId}`).update({ email, updatedAt: FieldValue.serverTimestamp() });
    const privateRef = db.doc(`trainers/${userId}/private/profile`);
    if ((await privateRef.get()).exists) await privateRef.update({ email });
    await getAuth().revokeRefreshTokens(userId);

    await audit({ actorId: adminId, action: "user.email", targetType: "user", targetId: userId });
    return { ok: true };
});

exports.deleteUser = onCall({ secrets: [STRIPE_SECRET_KEY], timeoutSeconds: 300 }, async (request) => {
    const adminId = await requireAdmin(request, "Only administrators can delete users.");
    await enforceRateLimit(adminId, "deleteUser");
    const userId = userIdOf(request);
    failIf(request.data?.confirm !== "DELETE", "invalid-argument", "Type DELETE to confirm.");

    //A failed earlier attempt can leave the Auth account without a profile: the role is then read from its claims, so the deletion can be repeated
    const role = (await db.doc(`users/${userId}`).get()).data()?.role
        ?? (await getAuth().getUser(userId).catch(() => null))?.customClaims?.role;
    failIf(!role, "not-found", "User not found.");
    failIf(role !== "client", "failed-precondition", "Only clients can be deleted here. Delete trainers on the Trainers page.");

    await removeClientData(userId, { actorId: adminId, action: "user.delete" });
    try {
        await getAuth().deleteUser(userId);
    } catch (e) {
        if (e.code !== "auth/user-not-found") throw e;
    }
    await audit({ actorId: adminId, action: "user.delete", targetType: "user", targetId: userId });
    return { ok: true };
});

exports.createUser = onCall({ secrets: [GMAIL_USER, GMAIL_APP_PASSWORD] }, async (request) => {
    const adminId = await requireAdmin(request, "Only administrators can create users.");
    const { firstName, lastName, role } = request.data ?? {};
    const email = typeof request.data?.email === "string" ? request.data.email.trim().toLowerCase() : "";
    failIf(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254, "invalid-argument", "Enter a valid email address.");
    failIf(!requiredText(firstName, 50) || !requiredText(lastName, 50) || !["client", "admin"].includes(role), "invalid-argument", "Name and role are required.");
    await enforceRateLimit(adminId, "createUser");

    let account;
    try {
        account = await getAuth().createUser({
            email,
            emailVerified: true,
            displayName: `${firstName.trim()} ${lastName.trim()}`,
        });
    } catch (e) {
        failIf(e.code === "auth/email-already-exists", "already-exists", "This email is already in use.");
        throw e;
    }
    await db.doc(`users/${account.uid}`).set({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email,
        role,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
    });
    await getAuth().setCustomUserClaims(account.uid, { role });

    const link = await getAuth().generatePasswordResetLink(email);
    let emailSent = true;
    try {
        await sendAccountEmail(email, {
            subject: "Your CoachBooking account",
            text: `An administrator created a CoachBooking account for you.\n\nSet your password here:\n\n${link}\n\nThen log in with ${email}.`,
        });
    } catch (e) {
        console.error("Account email failed", account.uid, e);
        emailSent = false;
    }
    await audit({ actorId: adminId, action: "user.create", targetType: "user", targetId: account.uid, details: { role, emailSent } });
    return { userId: account.uid, emailSent };
});