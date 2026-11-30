import { useEffect, useState } from "react";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { db } from "../services/firebase";
import { roleFields } from "../services/chat";

//Live list of the user's conversations that have messages, newest first, and the total unread count
export function useConversations(uid, role) {
    const [conversations, setConversations] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    useEffect(() => {
        const { idField } = roleFields(role);
        const q = query(collection(db, "conversations"), where(idField, "==", uid));
        return onSnapshot(
            q,
            (snap) => {
                const list = snap.docs
                    .map((d) => ({ id: d.id, ...d.data() }))
                    //Opened but still empty conversations are not shown
                    .filter((c) => !!c.lastMessageAt)
                    .sort((a, b) => b.lastMessageAt.toMillis() - a.lastMessageAt.toMillis());
                setConversations(list);
                setError(null);
                setLoading(false);
            },
            (e) => {
                setError(e);
                setLoading(false);
            }
        );
    }, [uid, role]);

    const { unreadField } = roleFields(role);
    const unreadTotal = conversations.reduce((sum, c) => sum + (c[unreadField] ?? 0), 0);

    return { conversations, loading, error, unreadTotal };
}
