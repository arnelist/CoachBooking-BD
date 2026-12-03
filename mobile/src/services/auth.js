import { signOut } from "firebase/auth";
import { auth } from "./firebase";
import { unregisterFromPush } from "./notifications";

//Stops push to this phone before the session ends
export async function logOut() {
    await unregisterFromPush().catch(() => {});
    await signOut(auth);
}