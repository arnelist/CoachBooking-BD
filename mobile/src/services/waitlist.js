import { httpsCallable } from "firebase/functions";
import { functions } from "./firebase";

const joinWaitlistFn = httpsCallable(functions, "joinWaitlist");
const leaveWaitlistFn = httpsCallable(functions, "leaveWaitlist");
const declineOfferFn = httpsCallable(functions, "declineOffer");

export const joinWaitlist = (timeslotId) => joinWaitlistFn({ timeslotId });
export const leaveWaitlist = (timeslotId) => leaveWaitlistFn({ timeslotId });
export const declineOffer = (timeslotId) => declineOfferFn({ timeslotId });
