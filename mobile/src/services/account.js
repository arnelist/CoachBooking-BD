import { httpsCallable } from "firebase/functions";
import { EmailAuthProvider, reauthenticateWithCredential } from "firebase/auth";
import { auth, functions } from "./firebase";
import { logOut } from "./auth";

const exportMyDataFn = httpsCallable(functions, "exportMyData");
const deleteAccountFn = httpsCallable(functions, "deleteAccount");

//All data of the signed-in client as one object
export async function exportMyData() {
    const { data } = await exportMyDataFn();
    return data;
}

//The server accepts deletion only right after a login, so the password is checked again first
export async function deleteMyAccount(password) {
    const user = auth.currentUser;
    await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, password));
    await user.getIdToken(true);
    await deleteAccountFn({ confirm: "DELETE" });
    await logOut();
}
