import { deleteDoc, doc } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { db, functions } from "./firebase";

const createTimeslotFn = httpsCallable(functions, "createTimeslot");

//The server calculates the times and the location from the trainer's profile
export function createTimeslot({ date, startTime, duration }) {
    return createTimeslotFn({ date, startTime, duration });
}

export function deleteTimeslot(id) {
    return deleteDoc(doc(db, "timeslots", id));
}