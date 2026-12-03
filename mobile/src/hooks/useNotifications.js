import { useEffect, useState } from "react";
import { collection, limit, onSnapshot, orderBy, query } from "firebase/firestore";
import { db } from "../services/firebase";

//Live list of the user's latest notifications and how many are unread
export function useNotifications(uid) {
    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const q = query(collection(db, "users", uid, "notifications"), orderBy("createdAt", "desc"), limit(50));
        return onSnapshot(
            q,
            (snap) => {
                setItems(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
                setLoading(false);
            },
            () => setLoading(false)
        );
    }, [uid]);

    return { items, loading, unreadCount: items.filter((n) => !n.readAt).length };
}