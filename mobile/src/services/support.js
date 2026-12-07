import { httpsCallable } from "firebase/functions";
import { functions } from "./firebase";
import { ticketContext } from "../utils/support";

const createTicketFn = httpsCallable(functions, "createTicket");
const replyTicketFn = httpsCallable(functions, "replyTicket");

//Returns { ticketId, number }. reservationId is left out when there is none (the server rejects null)
export async function createTicket({ category, subject, message, reservationId, screen }) {
    const { data } = await createTicketFn({
        category,
        subject,
        message,
        ...(reservationId ? { reservationId } : {}),
        context: ticketContext(screen),
    });
    return data;
}

export function replyTicket(ticketId, text) {
    return replyTicketFn({ ticketId, text });
}