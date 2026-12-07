import { useEffect, useState } from "react";
import { getDownloadURL, ref } from "firebase/storage";
import { storage } from "../firebase";

//Address of the user's profile photo, or null when there is none. A new version asks again (after removal)
export function usePhotoUrl(uid, version = 0) {
    const [url, setUrl] = useState(null);

    useEffect(() => {
        let cancelled = false;
        getDownloadURL(ref(storage, `avatars/${uid}/avatar.jpg`))
        .then((value) => { if (!cancelled) setUrl(value); })
        .catch(() => { if (!cancelled) setUrl(null); });
        return () => { cancelled = true; };
    }, [uid, version]);

    return url;
}