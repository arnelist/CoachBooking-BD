import { httpsCallable } from "firebase/functions";
import { functions } from "./firebase";

const updateTrainerProfileFn = httpsCallable(functions, "updateTrainerProfile");

export function updateTrainerProfile(data) {
    return updateTrainerProfileFn(data);
}