import { httpsCallable } from "firebase/functions";
import { functions } from "./firebase";

const createReservationFn = httpsCallable(functions, "createReservation");
const cancelPendingReservationFn = httpsCallable(functions, "cancelPendingReservation");
const cancelReservationFn = httpsCallable(functions, "cancelReservation");
const rescheduleReservationFn = httpsCallable(functions, "rescheduleReservation");
const trainerCancelReservationFn = httpsCallable(functions, "trainerCancelReservation");
const getCheckInCodeFn = httpsCallable(functions, "getCheckInCode");
const checkInFn = httpsCallable(functions, "checkIn");
const markAttendanceFn = httpsCallable(functions, "markAttendance");
const reportTrainerNoShowFn = httpsCallable(functions, "reportTrainerNoShow");

export async function createReservation(timeslotId, useCredit = false) {
    const { data } = await createReservationFn({ timeslotId, useCredit });
    return data;
}

export function cancelPendingReservation(reservationId) {
    return cancelPendingReservationFn({ reservationId });
}

export function cancelReservation(reservationId) {
    return cancelReservationFn({ reservationId });
}

export function rescheduleReservation(reservationId, timeslotId) {
    return rescheduleReservationFn({ reservationId, timeslotId });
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
