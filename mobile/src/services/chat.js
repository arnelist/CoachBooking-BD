import { httpsCallable } from "firebase/functions";
import { collection, doc, updateDoc } from "firebase/firestore";
import { ref, uploadBytes } from "firebase/storage";
import { db, functions, storage } from "./firebase";

const openConversationFn = httpsCallable(functions, "openConversation");
const sendMessageFn = httpsCallable(functions, "sendMessage");

export const MAX_MESSAGE_LENGTH = 1000;

//Which conversation fields belong to the user's role
export function roleFields(role) {
    return role === "trainer"
        ? { idField: "trainerId", otherIdField: "clientId", unreadField: "unreadTrainer", otherName: "clientName" }
        : { idField: "clientId", otherIdField: "trainerId", unreadField: "unreadClient", otherName: "trainerName" };
}

//The conversation of a reservation. Server creates it for an upcoming paid reservation
//and returns the existing one (history) otherwise
export async function openConversation(reservationId) {
    const { data } = await openConversationFn({ reservationId });
    return data.conversationId;
}

//Unique ID made on the device. If a request is repeated, the server saves the message only once
export function newMessageId(conversationId) {
    return doc(collection(db, "conversations", conversationId, "messages")).id;
}

export function chatImagePath(conversationId, messageId) {
    return `chats/${conversationId}/${messageId}.jpg`;
}

export async function uploadChatImage(conversationId, messageId, uri) {
    const path = chatImagePath(conversationId, messageId);
    const response = await fetch(uri);
    const blob = await response.blob();
    await uploadBytes(ref(storage, path), blob, { contentType: "image/jpeg" });
    return path;
}

//The server takes the sender from the login and refuses messages when the reservation is over or cancelled
export function sendMessage(conversationId, messageId, { text = "", imagePath = null }) {
    return sendMessageFn({ conversationId, messageId, text, imagePath });
}

export function markConversationRead(conversationId, unreadField) {
    return updateDoc(doc(db, "conversations", conversationId), { [unreadField]: 0 });
}
