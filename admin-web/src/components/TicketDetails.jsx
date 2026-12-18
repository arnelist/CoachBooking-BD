import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { collection, doc, getDoc, onSnapshot, orderBy, query } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { db, functions } from "../firebase";
import { formatPrice } from "../utils/price";
import { categoryLabel } from "../utils/support";

const replyFn = httpsCallable(functions, "replyTicket");
const closeFn = httpsCallable(functions, "closeTicket");

export default function TicketDetails({ ticketId, onClose }) {
    const [ticket, setTicket] = useState(undefined); //undefined - loading, null - not found
    const [messages, setMessages] = useState([]);
    const [reservation, setReservation] = useState(null); //the reservation the ticket is about
    const [text, setText] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        return onSnapshot(
            doc(db, "tickets", ticketId),
            (snap) => setTicket(snap.exists() ? { id: snap.id, ...snap.data() } : null),
            (e) => setError(`Could not load the ticket (${e.code}).`)
        );
    }, [ticketId]);

    useEffect(() => {
        const q = query(collection(db, "tickets", ticketId, "ticketMessages"), orderBy("createdAt", "asc"));
        return onSnapshot(q, (snap) => setMessages(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
    }, [ticketId]);

    //The reservation is read once, administrators can read all reservations
    const reservationId = ticket?.reservationId;
    useEffect(() => {
        if (!reservationId) return;
        getDoc(doc(db, "reservations", reservationId))
            .then((snap) => setReservation(snap.exists() ? { id: snap.id, ...snap.data() } : null))
            .catch(() => setReservation(null));
    }, [reservationId]);

    async function run(action, onDone) {
        setBusy(true);
        setError("");
        try {
            await action();
            onDone?.();
        } catch (e) {
            setError(e.message || "Something went wrong.");
        } finally {
            setBusy(false);
        }
    }

    function handleReply(e) {
        e.preventDefault();
        if (!text.trim()) return;
        run(() => replyFn({ ticketId, text }), () => setText(""));
    }

    function handleClose() {
        if (!window.confirm("Close this ticket? The user will not be able to reply to it any more.")) return;
        run(() => closeFn({ ticketId }));
    }

    if (ticket === undefined) {
        return (
            <section className="card page-form details">
                <p className="muted"> Loading...</p>
            </section>
        );
    }

    if (ticket === null) {
        return (
            <section className="card page-form details">
                <p className="muted">This ticket no longer exists.</p>
                <button type="button" className="btn btn-secondary btn-small" onClick={onClose}>Close</button>
            </section>
        );
    }

    const closed = ticket.status === "closed";

    return (
        <section className="card page-form details">
            <div className="details-header">
                <div>
                    <h2>#{ticket.number} {ticket.subject}</h2>
                    <p className="muted">{ticket.userName} ({ticket.userRole}) · {ticket.email}</p>
                </div>
                <span className="badge badge-inactive">{ticket.status}</span>
                <button type="button" className="btn btn-secondary btn-small" onClick={onClose}>Close</button>
            </div>

            <dl className="details-meta">
                <div><dt>Category</dt><dd>{categoryLabel(ticket.category)}</dd></div>
                <div><dt>Platform</dt><dd>{ticket.context?.platform || "—"}</dd></div>
                <div><dt>App version</dt><dd>{ticket.context?.appVersion || "—"}</dd></div>
                <div><dt>Screen</dt><dd>{ticket.context?.screen || "—"}</dd></div>
                <div><dt>Reservation</dt><dd>{ticket.reservationId ?? "—"}</dd></div>
                {reservation?.id === reservationId && (
                    <>
                        <div><dt>Session</dt><dd>{reservation.date} {reservation.startTime}–{reservation.endTime}</dd></div>
                        <div><dt>Trainer</dt><dd>{reservation.trainerName}</dd></div>
                        <div><dt>Client</dt><dd>{reservation.clientName}</dd></div>
                        <div><dt>Price</dt><dd>{formatPrice(reservation.priceCents)} ({reservation.paymentStatus})</dd></div>
                        <div><dt>Status</dt><dd>{reservation.status}</dd></div>
                    </>
                )}
            </dl>

            <p><Link to={`/users?open=${ticket.userId}`}>Open user</Link></p>

            {error && <p className="error">{error}</p>}

            <div className="form">
                {messages.map((m) => (
                    <p key={m.id} className={m.from === "admin" ? "note" : ""}>
                        <strong>{m.from === "admin" ? "Support" : ticket.userName}</strong>{" "}
                        <span className="muted small">{m.createdAt?.toDate().toLocaleString("lt-LT")}</span>
                        <br />
                        {m.text}
                    </p>
                ))}
            </div>

            {closed ? (
                <p className="muted">This ticket is closed.</p>
            ) : (
                <form className="form" onSubmit={handleReply}>
                    <label>
                        Reply
                        <textarea rows={4} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} />
                    </label>
                    <div className="actions">
                        <button className="btn" type="submit" disabled={busy || !text.trim()}>Send reply</button>
                        <button className="btn btn-secondary" type="button" disabled={busy} onClick={handleClose}>Close ticket</button>
                    </div>
                </form>
            )}
        </section>
    );
}