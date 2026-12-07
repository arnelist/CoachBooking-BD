import { useEffect, useState } from "react";
import { getPhotoUrl, onPhotoChanged } from "../services/profilePhoto";

//undefined - loading, null - no photo
export function usePhotoUrl(uid) {
    const [url, setUrl] = useState(undefined);

    useEffect(() => {
        let cancelled = false;
        const load = () => getPhotoUrl(uid).then((value) => { if (!cancelled) setUrl(value); });
        load();
        const off = onPhotoChanged((changedUid) => { if (changedUid === uid) load(); });
        return () => { cancelled = true; off(); };
    }, [uid]);

    return url;
}