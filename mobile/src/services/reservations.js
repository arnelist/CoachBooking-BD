import { httpsCallable } from "firebase/functions";
import { functions } from "./firebase";

const createReservationFn = httpsCallable(functions, "createReservation");
const cancelPendingReservationFn = httpsCallable(functions, "cancelPendingReservation");
const cancelReservationFn = httpsCallable(functions, "cancelReservation");
const proposeRescheduleFn = httpsCallable(functions, "proposeReschedule");
const respondRescheduleFn = httpsCallable(functions, "respondReschedule");
const trainerCancelReservationFn = httpsCallable(functions, "trainerCancelReservation");
const getCheckInCodeFn = httpsCallable(functions, "getCheckInCode");
const checkInFn = httpsCallable(functions, "checkIn");
const markAttendanceFn = httpsCallable(functions, "markAttendance");
const reportTrainerNoShowFn = httpsCallable(functions, "reportTrainerNoShow");

//expectedPriceCents is the price the client saw: the server refuses the booking if the rate has changed since
export async function createReservation(timeslotId, useCredit = false, expectedPriceCents) {
    const { data } = await createReservationFn({ timeslotId, useCredit, expectedPriceCents });
    return data;
}

export function cancelPendingReservation(reservationId) {
    return cancelPendingReservationFn({ reservationId });
}

export function cancelReservation(reservationId) {
    return cancelReservationFn({ reservationId });
}

//The trainer proposes a new time, the session moves only when the client accepts
export function proposeReschedule(reservationId, timeslotId) {
    return proposeRescheduleFn({ reservationId, timeslotId });
}

export function respondReschedule(reservationId, accept) {
    return respondRescheduleFn({ reservationId, accept });
}

export function trainerCancelReservation(reservationId, reason) {
    return trainerCancelReservationFn({ reservationId, reason });
}

export async function getCheckInCode(reservationId) {
    const { data } = await getCheckInCodeFn({ reservationId });
    return data.code;
}

export function checkIn(reservationId, code, position) {
    return checkInFn({ reservationId, code, position });
}

export function markAttendance(reservationId, attended) {
    return markAttendanceFn({ reservationId, attended });
}

export function reportTrainerNoShow(reservationId, position) {
    return reportTrainerNoShowFn({ reservationId, position });
}
