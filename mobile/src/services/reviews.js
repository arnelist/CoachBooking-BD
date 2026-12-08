import { httpsCallable } from "firebase/functions";
import { functions } from "./firebase";

const saveReviewFn = httpsCallable(functions, "saveReview");
const deleteReviewFn = httpsCallable(functions, "deleteReview");

//Creates the review or edits the existing one (the server decides)
export function saveReview(reservationId, rating, comment) {
    return saveReviewFn({ reservationId, rating, comment });
}

export function deleteReview(reservationId) {
    return deleteReviewFn({ reservationId });
}

const replyReviewFn = httpsCallable(functions, "replyReview");

//The trainer's public answer to a review. An empty text removes it
export function replyReview(reservationId, text) {
    return replyReviewFn({ reservationId, text });
}
