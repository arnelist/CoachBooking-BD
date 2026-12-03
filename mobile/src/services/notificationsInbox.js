import { collection, deleteDoc, doc, getDocs, query, serverTimestamp, updateDoc, where, writeBatch } from "firebase/firestore";
import * as Notifications from "expo-notifications";
import { db } from "./firebase";

export function markAsRead(uid, id) {
    return updateDoc(doc(db, "users", uid, "notifications", id), { readAt: serverTimestamp() });
}

export async function markAllAsRead(uid) {
    const unread = await getDocs(query(collection(db, "users", uid, "notifications"), where("readAt", "==", null)));
    const batch = writeBatch(db);
    unread.docs.forEach((d) => batch.update(d.ref, { readAt: serverTimestamp() }));
    await batch.commit();
}

//Reading a chat also reads that chat's notifications, in the inbox and in the system tray
export async function markChatNotificationsRead(uid, conversationId) {
    const unread = await getDocs(query(
        collection(db, "users", uid, "notifications"),
        where("data.conversationId", "==", conversationId),
        where("readAt", "==", null)
    ));
    if (!unread.empty) {
        const batch = writeBatch(db);
        unread.docs.forEach((d) => batch.update(d.ref, { readAt: serverTimestamp() }));
        await batch.commit();
    }
    const shown = await Notifications.getPresentedNotificationsAsync();
    await Promise.all(shown
        .filter((n) => n.request.content.data?.conversationId === conversationId)
        .map((n) => Notifications.dismissNotificationAsync(n.request.identifier)));
}

//Deletes the whole inbox, 500 documents per batch (Firestore limit)
export async function deleteAllNotifications(uid) {
    const all = await getDocs(collection(db, "users", uid, "notifications"));
    for (let i = 0; i < all.docs.length; i += 500) {
        const batch = writeBatch(db);
        all.docs.slice(i, i + 500).forEach((d) => batch.delete(d.ref));
        await batch.commit();
    }
}

export function deleteNotification(uid, id) {
    return deleteDoc(doc(db, "users", uid, "notifications", id));
}