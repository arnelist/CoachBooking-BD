import { ref, uploadBytes, deleteObject, getDownloadURL } from "firebase/storage";
import { storage } from "./firebase";

const photoRef = (uid) => ref(storage, `avatars/${uid}/avatar.jpg`);

//uid -> download address, or null when there is no photo or it may not be seen.
//Kept in memory, so a list of trainers asks the storage once per person
const urls = new Map();
const listeners = new Set();

export async function getPhotoUrl(uid) {
    if (urls.has(uid)) return urls.get(uid);
    let url = null;
    try {
        url = await getDownloadURL(photoRef(uid));
    } catch {
        //
    }
    if (url) url += `${url.includes("?") ? "&" : "?"}v=${Date.now()}`;
    urls.set(uid, url);
    return url;
}

//The file keeps its path when replaced, so the address gets a new ending to skip the image cache
function changed(uid) {
    urls.delete(uid);
    listeners.forEach((fn) => fn(uid));
}

export function onPhotoChanged(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
}

export async function uploadProfilePhoto(uid, uri) {
    const blob = await (await fetch(uri)).blob();
    await uploadBytes(photoRef(uid), blob, { contentType: "image/jpeg" });
    changed(uid);
}

export async function deleteProfilePhoto(uid) {
    try {
        await deleteObject(photoRef(uid));
    } catch (e) {
        if (e.code !== "storage/object-not-found") throw e;
    }
    changed(uid);
}