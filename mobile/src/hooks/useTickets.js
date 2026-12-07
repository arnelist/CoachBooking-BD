import { useEffect, useState } from "react";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { db } from "../services/firebase";

export function useTickets(uid) {
    const [tickets, setTickets] = useState(undefined);

    useEffect(() => {
        const q = query(collection(db, "tickets"), where("userId", "==", uid));
        return onSnapshot(
            q,
            (snap) => setTickets(
                snap.docs
                    .map((d) => ({ id: d.id, ...d.data()}))
                    .sort((a, b) => 
                    (b.lastMessageAt?.toMillis() ?? 0) - 
                    (a.lastMessageAt?.toMillis() ?? 0)
                ),
            ),
            () => setTickets([])
        );
    }, [uid]);

    return tickets;
}