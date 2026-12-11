const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { FieldValue } = require("firebase-admin/firestore");
const { getStorage } = require("firebase-admin/storage");
const { db, PREVIEW_LENGTH, MAX_MESSAGE_LENGTH, MESSAGE_ID_PATTERN, DELETED_USER_NAME, DELETED_TRAINER_NAME } = require("./lib/config");
const { isChatOpen, requireVerifiedEmail, failIf, isId } = require("./lib/helpers");
const { notify } = require("./lib/notify");
const { enforceRateLimit } = require("./lib/rateLimit");

//Chat of one reservation, between its client and trainer. The conversation ID is the reservation ID
//A new conversation needs an active paid reservation. An existing one stays readable (history)
exports.openConversation = onCall(async (request) => {
    failIf(!request.auth, "unauthenticated", "Please log in again.");
    requireVerifiedEmail(request);    
    const uid = request.auth.uid;
    await enforceRateLimit(uid, "openConversation");

    const reservationId = request.data?.reservationId;
    failIf(!isId(reservationId), "invalid-argument", "Reservation is missing.");

    const reservation = (await db.doc(`reservations/${reservationId}`).get()).data();
    failIf(!reservation || (reservation.clientId !== uid && reservation.trainerId !== uid), "not-found", "Reservation not found.");

    const conversationRef = db.doc(`conversations/${reservationId}`);
    if ((await conversationRef.get()).exists) return { conversationId: reservationId };

    if (!isChatOpen(reservation)) {
        throw new HttpsError(
            "failed-precondition",
            "Chat can be started only for an upcoming paid reservation."
        );
    }

    await conversationRef
        .create({
            reservationId,
            clientId: reservation.clientId,
            trainerId: reservation.trainerId,
            clientName: reservation.clientName,
            trainerName: reservation.trainerName,
            date: reservation.date,
            startTime: reservation.startTime,
            endTime: reservation.endTime,
            lastMessage: null,
            lastMessageAt: null,
            lastSenderId: null,
            unreadClient: 0,
            unreadTrainer: 0,
            createdAt: FieldValue.serverTimestamp(),
        })
        //Both participants opened it at the same moment
        .catch((e) => {
            if (e.code !== 6) throw e;
        });
    return { conversationId: reservationId };
});

//Message from a participant. The sender comes from the login, never from the request
//Also updates the preview and the other person's unread counter in the same transaction
exports.sendMessage = onCall(async (request) => {
    failIf(!request.auth, "unauthenticated", "Please log in again.");
    requireVerifiedEmail(request);    
    const uid = request.auth.uid;
    await enforceRateLimit(uid, "sendMessage");

    const { conversationId, messageId } = request.data ?? {};
    failIf(!isId(conversationId), "invalid-argument", "Conversation is missing.");
    //The app makes the ID, so a retried request can't create the same message twice
    failIf(typeof messageId !== "string" || !MESSAGE_ID_PATTERN.test(messageId), "invalid-argument", "Message ID is not valid.");

    const text = typeof request.data.text === "string" ? request.data.text.trim() : "";
    const imagePath = request.data.imagePath ?? null;
    failIf(text.length > MAX_MESSAGE_LENGTH, "invalid-argument", `Message can be up to ${MAX_MESSAGE_LENGTH} characters.`);
    failIf(!text && imagePath === null, "invalid-argument", "Message is empty.");
    if (imagePath !== null) {
        //Only the photo uploaded for this very message (Storage rules limit who can upload it)
        failIf(imagePath !== `chats/${conversationId}/${messageId}.jpg`, "invalid-argument", "Photo is not valid.");
        const [uploaded] = await getStorage().bucket().file(imagePath).exists();
        failIf(!uploaded, "failed-precondition", "Photo upload did not finish.");
    }

    const conversationRef = db.doc(`conversations/${conversationId}`);
    const reservationRef = db.doc(`reservations/${conversationId}`);
    const messageRef = conversationRef.collection("messages").doc(messageId);

    let toNotify = null;

    try {
        await db.runTransaction(async (tx) => {
            toNotify = null; //a transaction can be retried
            const conversation = (await tx.get(conversationRef)).data();
            failIf(!conversation || (conversation.clientId !== uid && conversation.trainerId !== uid), "not-found", "Conversation not found.");
            failIf(conversation.clientName === DELETED_USER_NAME || conversation.trainerName === DELETED_TRAINER_NAME, "failed-precondition", "This person has deleted their account.");
            const reservation = (await tx.get(reservationRef)).data();
            if (!reservation || !isChatOpen(reservation)) {
                throw new HttpsError(
                    "failed-precondition",
                    "This conversation is read-only, because the reservation is over or cancelled."
                );
            }

            tx.create(messageRef, {
                senderId: uid,
                text,
                imagePath,
                createdAt: FieldValue.serverTimestamp(),
            });
            const fromClient = uid === conversation.clientId;
            const unreadField = fromClient ? "unreadTrainer" : "unreadClient";
            //Every message notifies the other person
            toNotify = {
                uid: fromClient ? conversation.trainerId : conversation.clientId,
                from: fromClient ? conversation.clientName : conversation.trainerName,
            };
            tx.update(conversationRef, {
                lastMessage: (text || "Photo").slice(0, PREVIEW_LENGTH),
                lastMessageAt: FieldValue.serverTimestamp(),
                lastSenderId: uid,
                [unreadField]: FieldValue.increment(1),
            });
        });
    } catch (e) {
        //Same message was already saved (the app retried), nothing to do
        if (e.code !== 6) throw e;
    }

    //A failed notification must not fail a message that is already saved
    if (toNotify) {
        await notify(toNotify.uid, {
            id: `message_${messageId}`,
            kind: "message",
            title: toNotify.from,
            body: (text || "Sent a photo").slice(0, PREVIEW_LENGTH),
            data: { type: "message", conversationId },
        }).catch((e) => console.error("Message notification failed", e));
    }
    return { ok: true };
});
