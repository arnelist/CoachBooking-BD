import { useEffect, useState } from "react";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { db } from "../services/firebase";

//The client's own waitlist entries (waiting or offered), oldest first. Each has the timeslot in timeslotId
export function useWaitlist(uid) {
    const [entries, setEntries] = useState([]);

    useEffect(() => {
        const q = query(collection(db, "waitlist"), where("clientId", "==", uid));
        return onSnapshot(
            q,
            (snap) => setEntries(
                snap.docs.map((d) => ({ id: d.id, ...d.data() }))
                    .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime))
            ),
            () => setEntries([])
        );
    }, [uid]);

    return entries;
}
