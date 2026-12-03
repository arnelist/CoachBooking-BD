import { useEffect, useState } from "react";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { db } from "../services/firebase";

//Live list of the client's usable packages (active and not expired), the one that expires first goes first
export function useCreditPackages(uid) {
    const [packages, setPackages] = useState([]);

    useEffect(() => {
        const q = query(collection(db, "creditPackages"), where("clientId", "==", uid));
        return onSnapshot(
            q,
            (snap) => {
                const now = Date.now();
                setPackages(
                    snap.docs
                        .map((d) => ({ id: d.id, ...d.data() }))
                        //Pending packages have no expiresAt, so the status is checked first
                        .filter((p) => p.status === "active" && p.expiresAt.toMillis() > now)
                        .sort((a, b) => a.expiresAt.toMillis() - b.expiresAt.toMillis())
                );
            },
            () => setPackages([])
        );
    }, [uid]);

    return packages;
}