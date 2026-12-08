import { useEffect, useState } from "react";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { db } from "../services/firebase";

//The client's own reviews by reservation ID. undefined while loading.
//The query is limited to the client's own reviews, so the rules also allow hidden ones
export function useMyReviews(uid) {
    const [reviews, setReviews] = useState(undefined);

    useEffect(() => {
        const q = query(collection(db, "reviews"), where("clientId", "==", uid));
        return onSnapshot(
            q,
            (snap) => setReviews(Object.fromEntries(snap.docs.map((d) => [d.id, d.data()]))),
            () => setReviews({})
        );
    }, [uid]);

    return reviews;
}
