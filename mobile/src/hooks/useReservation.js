import { useEffect, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "../services/firebase";

//One reservation in real time: undefined while loading, null when it is missing or not readable
export function useReservation(reservationId) {
    const [reservation, setReservation] = useState(undefined);

    useEffect(() => {
        return onSnapshot(
            doc(db, "reservations", reservationId),
            (snap) => setReservation(snap.exists() ? { id: snap.id, ...snap.data() } : null),
            () => setReservation(null)
        );
    }, [reservationId]);

    return reservation;
}
