const { onCall } = require("firebase-functions/v2/https");
const { FieldValue } = require("firebase-admin/firestore");
const { db } = require("./lib/config");
const { requireRole, requireAdmin, requireVerifiedEmail, failIf, isId } = require("./lib/helpers");
const { enforceRateLimit } = require("./lib/rateLimit");
const { notify } = require("./lib/notify");
const { audit } = require("./lib/audit");

const MAX_COMMENT = 500;

const reservationIdOf = (request) => {
    const id = request.data?.reservationId;
    failIf(!isId(id), "invalid-argument", "Reservation is missing.");
    return id;
};

//increment() starts from 0 when the fields do not exist yet
const addToTotals = (tx, trainerId, ratingChange, countChange) =>
    tx.update(db.doc(`trainers/${trainerId}`), {
        ratingSum: FieldValue.increment(ratingChange),
        ratingCount: FieldValue.increment(countChange),
    });

//One review per reservation: the review ID is the reservation ID. The same call creates and edits
exports.saveReview = onCall(async (request) => {
    const uid = requireRole(request, "client", "Only clients can write reviews.");
    requireVerifiedEmail(request);
    const reservationId = reservationIdOf(request);
    const { rating } = request.data;
    const comment = typeof request.data.comment === "string" ? request.data.comment.trim() : "";
    failIf(!Number.isInteger(rating) || rating < 1 || rating > 5 || comment.length > MAX_COMMENT, "invalid-argument", `Rating must be 1-5 and the comment at most ${MAX_COMMENT} characters.`);
    await enforceRateLimit(uid, "saveReview");

    const user = (await db.doc(`users/${uid}`).get()).data();
    failIf(!user, "not-found", "Profile not found.");
    const clientName = `${user.firstName} ${(user.lastName ?? "").charAt(0)}.`;

    const reviewRef = db.doc(`reviews/${reservationId}`);
    const result = await db.runTransaction(async (tx) => {
        const reservation = (await tx.get(db.doc(`reservations/${reservationId}`))).data();
        const review = (await tx.get(reviewRef)).data();
        failIf(!reservation || reservation.clientId !== uid, "not-found", "Reservation not found.");
        failIf(reservation.status !== "completed", "failed-precondition", "You can review a session after it is completed.");
        //Only a session the client attended can be reviewed (a forgotten, unmarked one is completed without a check-in)
        failIf(!reservation.checkedInAt, "failed-precondition", "Only sessions you attended can be reviewed.");
        failIf(review?.hidden, "failed-precondition", "This review was hidden by an administrator and cannot be changed.");
        const { trainerId } = reservation;
        if (review) {
            tx.update(reviewRef, { 
                rating, 
                comment, 
                updatedAt: FieldValue.serverTimestamp() 
            });
            addToTotals(
                tx, 
                trainerId, 
                rating - review.rating, 
                0
            );
        } else {
            tx.create(reviewRef, {
                trainerId, 
                clientId: uid,
                clientName,
                rating,
                comment,
                hidden: false,
                createdAt: FieldValue.serverTimestamp(),
                updatedAt: FieldValue.serverTimestamp(),
            });
            addToTotals(tx, trainerId, rating, 1);
        }
        return { isNew: !review, trainerId };
    });

    if (result.isNew) {
        await notify(result.trainerId, {
            id: `review_${reservationId}`, kind: "reservation", title: "New review",
            body: `${clientName} rated you ${rating}/5`, data: { type: "account" },
        }).catch((e) => console.error("Review notification failed", e));
    }
    return { ok: true };
});

exports.deleteReview = onCall(async (request) => {
    const uid = requireRole(request, "client", "Only clients can delete their reviews.");
    const reservationId = reservationIdOf(request);
    await enforceRateLimit(uid, "deleteReview");

    const reviewRef = db.doc(`reviews/${reservationId}`);
    await db.runTransaction(async (tx) => {
        const review = (await tx.get(reviewRef)).data();
        failIf(!review || review.clientId !== uid, "not-found", "Review not found.");
        //Deleting would let the client write the hidden review again
        failIf(review.hidden, "failed-precondition", "This review was hidden by an administrator and cannot be deleted.");
        addToTotals(tx, review.trainerId, -review.rating, -1);
        tx.delete(reviewRef);
    });
    await audit({ actorId: uid, action: "review.delete", targetType: "review", targetId: reservationId });
    return { ok: true };
});

exports.replyReview = onCall(async (request) => {
    const uid = requireRole(request, "trainer", "Only trainers can reply to reviews.");
    const reservationId = reservationIdOf(request);
    const text = typeof request.data.text === "string" ? request.data.text.trim() : "";
    failIf(text.length > MAX_COMMENT, "invalid-argument", `The reply can be at most ${MAX_COMMENT} characters.`);
    await enforceRateLimit(uid, "replyReview");

    const reviewRef = db.doc(`reviews/${reservationId}`);
    const review = (await reviewRef.get()).data();
    failIf(!review || review.trainerId !== uid, "not-found", "Review not found.");
    failIf(review.hidden, "failed-precondition", "This review is hidden.");

    await reviewRef.update({
        reply: text ? { text, createdAt: FieldValue.serverTimestamp() } : FieldValue.delete(),
    });
    if (text && !review.reply) {
        await notify(review.clientId, {
            id: `reviewreply_${reservationId}`, 
            kind: "reservation", 
            title: "The trainer replied to your review",
            body: text.slice(0, 100), 
            data: { type: "account" },
        }).catch((e) => console.error("Reply notification failed", e));
    }
    return { ok: true };
});

exports.hideReview = onCall(async (request) => {
    const adminId = await requireAdmin(request, "Only administrators can hide reviews.");
    await enforceRateLimit(adminId, "hideReview");
    const reservationId = reservationIdOf(request);
    const hidden = request.data.hidden === true;
    const reason = typeof request.data.reason === "string" ? request.data.reason.trim().slice(0, 200) : "";
    failIf(hidden && !reason, "invalid-argument", "Enter a reason.");

    const reviewRef = db.doc(`reviews/${reservationId}`);
    await db.runTransaction(async (tx) => {
        const review = (await tx.get(reviewRef)).data();
        failIf(!review, "not-found", "Review not found.");
        if (review.hidden === hidden) return;
        tx.update(reviewRef, hidden
            ? { hidden: true, hiddenBy: adminId, hiddenReason: reason, hiddenAt: FieldValue.serverTimestamp() }
            : { hidden: false, hiddenBy: FieldValue.delete(), hiddenReason: FieldValue.delete(), hiddenAt: FieldValue.delete() }
        );
        addToTotals(tx, review.trainerId, hidden ? -review.rating : review.rating, hidden ? -1 : 1);
    });
    await audit({
        actorId: adminId, 
        action: hidden ? "review.hide" : "review.unhide",
        targetType: "review", 
        targetId: reservationId, 
        details: hidden ? { reason } : undefined,
    })
    return { ok: true };
});