const { onCall } = require("firebase-functions/v2/https");
const { FieldValue, Timestamp } = require("firebase-admin/firestore");
const { db, TICKET_KEEP_DAYS, TICKET_CATEGORIES, TICKET_FIRST_NUMBER, DAY_MS } = require("./lib/config");
const { requireAdmin, requireVerifiedEmail, failIf, isId } = require("./lib/helpers");
const { enforceRateLimit } = require("./lib/rateLimit");
const { notify } = require("./lib/notify");
const { audit } = require("./lib/audit");

const isText = (v, max) => typeof v === "string" && v.trim() !== "" && v.trim().length <= max;
const keepUntil = () => Timestamp.fromMillis(Date.now() + TICKET_KEEP_DAYS * DAY_MS);
//Only these fields of the bug context are stored, each at most 50 characters
const cleanContext = (c) => Object.fromEntries(
    ["screen", "appVersion", "platform"].map((k) => [k, String(c?.[k] ?? "").slice(0, 50)])
);

exports.createTicket = onCall(async (request) => {
    failIf(!request.auth, "unauthenticated", "Please log in again.");
    requireVerifiedEmail(request);
    const uid = request.auth.uid;
    const { category, subject, message, reservationId, context } = request.data ?? {};
    failIf(!TICKET_CATEGORIES.includes(category) || !isText(subject, 100) || !isText(message, 2000), "invalid-argument", "Subject and message are required.");
    await enforceRateLimit(uid, "createTicket");

    const user = (await db.doc(`users/${uid}`).get()).data();
    failIf(!user, "not-found", "Profile not found.");
    //A related reservation must belong to the sender
    if (reservationId !== undefined) {
        const r = typeof reservationId === "string" && reservationId ? (await db.doc(`reservations/${reservationId}`).get()).data() : null;
        failIf(!r || (r.clientId !== uid && r.trainerId !== uid), "invalid-argument", "Reservation not found.");
    }

    const ticketRef = db.collection("tickets").doc();
    const counterRef = db.doc("counters/tickets");
    const number = await db.runTransaction(async (tx) => {
        const next = (await tx.get(counterRef)).data()?.next ?? TICKET_FIRST_NUMBER;
        tx.set(counterRef, { next: next + 1 });
        tx.set(ticketRef, {
            number: next, 
            userId: uid, 
            userName: `${user.firstName} ${user.lastName}`, 
            userRole: user.role, 
            email: user.email,
            category, 
            subject: subject.trim(), 
            status: "open", 
            reservationId: reservationId ?? null,
            context: cleanContext(context),
            createdAt: FieldValue.serverTimestamp(), 
            lastMessageAt: FieldValue.serverTimestamp(), 
            deleteAt: keepUntil(),
        });
        tx.set(ticketRef.collection("ticketMessages").doc(), {
            from: "user",
            text: message.trim(),
            createdAt: FieldValue.serverTimestamp(),
            deleteAt: keepUntil(),
        });
        return next;
    });
    return { ticketId: ticketRef.id, number };
});

//The owner and the administrator write to the same thread. An answer moves the ticket to "answered",
//a new message from the user moves it back to "open"
exports.replyTicket = onCall(async (request) => {
    failIf(!request.auth, "unauthenticated", "Please log in again.");
    const uid = request.auth.uid;
    //The token says admin: check the live profile too, a demoted admin must not answer
    const byAdmin = request.auth.token.role === "admin";
    if (byAdmin) await requireAdmin(request, "Only administrators can answer as administrator.");
    const { ticketId, text } = request.data ?? {};
    failIf(!isId(ticketId) || !isText(text, 2000), "invalid-argument", "Message is required.");
    await enforceRateLimit(uid, "replyTicket");

    const ticketRef = db.doc(`tickets/${ticketId}`);
    const ticket = (await ticketRef.get()).data();
    failIf(!ticket || (!byAdmin && ticket.userId !== uid), "not-found", "Ticket not found.");
    failIf(ticket.status === "closed", "failed-precondition", "This ticket is closed.");

    const messageRef = ticketRef.collection("ticketMessages").doc();
    const batch = db.batch();
    batch.set(messageRef, {
        from: byAdmin ? "admin" : "user",
        text: text.trim(),
        createdAt: FieldValue.serverTimestamp(),
        deleteAt: keepUntil(),
    });
    batch.update(ticketRef, {
        status: byAdmin ? "answered" : "open",
        lastMessageAt: FieldValue.serverTimestamp(),
        deleteAt: keepUntil(),
    });
    await batch.commit();

    if (byAdmin) {
        await notify(ticket.userId, {
            id: `ticket_${messageRef.id}`, 
            kind: "account", 
            title: `Reply to ticket #${ticket.number}`,
            body: ticket.subject, 
            data: { type: "ticket", ticketId },
        });
        await audit({ 
            actorId: uid, 
            action: "ticket.reply", 
            targetType: "ticket", 
            targetId: ticketId 
        });
    }
    return { ok: true };
});

exports.closeTicket = onCall(async (request) => {
    const adminId = await requireAdmin(request, "Only administrators can close tickets.");
    await enforceRateLimit(adminId, "closeTicket");
    const ticketId = request.data?.ticketId;
    failIf(!isId(ticketId), "invalid-argument", "Ticket is missing.");
    const ref = db.doc(`tickets/${ticketId}`);
    failIf(!(await ref.get()).exists, "not-found", "Ticket not found.");
    await ref.update({ status: "closed", lastMessageAt: FieldValue.serverTimestamp() });
    await audit({ actorId: adminId, action: "ticket.close", targetType: "ticket", targetId: ticketId });
    return { ok: true };
})