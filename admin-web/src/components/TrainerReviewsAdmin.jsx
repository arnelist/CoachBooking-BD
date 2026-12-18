import { useEffect, useState } from "react";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { db, functions } from "../firebase";
import { formatDate } from "../utils/trainers";

const hideReviewFn = httpsCallable(functions, "hideReview");

//Moderation: a hidden review stays in the database unchanged and is left out of the trainer's rating
export default function TrainerReviewsAdmin({ trainerId }) {
  const [reviews, setReviews] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    //One field only, so no extra index is needed; sorted here
    return onSnapshot(
      query(collection(db, "reviews"), where("trainerId", "==", trainerId)),
      (snap) => setReviews(
        snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0))
      ),
      (e) => setError(`Could not load reviews (${e.code}).`)
    );
  }, [trainerId]);

  async function toggle(review) {
    let reason = "";
    if (!review.hidden) {
      reason = window.prompt("Hide this review? It stays saved but is left out of the rating.\n\nReason (kept in the audit log):") ?? "";
      if (!reason.trim()) return;
    }
    setBusyId(review.id);
    setError("");
    try {
      await hideReviewFn({ reservationId: review.id, hidden: !review.hidden, reason });
    } catch (e) {
      setError(e.message || "Something went wrong.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="danger-zone">
      <h3>Reviews</h3>
      {error && <p className="error">{error}</p>}
      {reviews === null ? (
        <p className="muted">Loading...</p>
      ) : reviews.length === 0 ? (
        <p className="muted">No reviews.</p>
      ) : (
        <table className="table">
          <thead>
            <tr><th>Date</th><th>Client</th><th>Rating</th><th>Comment</th><th></th></tr>
          </thead>
          <tbody>
            {reviews.map((r) => (
              <tr key={r.id} style={r.hidden ? { opacity: 0.5 } : undefined}>
                <td className="nowrap">{formatDate(r.createdAt)}</td>
                <td>{r.clientName}</td>
                <td>{"★".repeat(r.rating)}{"☆".repeat(5 - r.rating)}</td>
                <td>
                  {r.comment || <span className="muted">No comment</span>}
                  {r.reply && <p className="muted small">Reply: {r.reply.text}</p>}
                  {r.hidden && <p className="muted small">Hidden</p>}
                </td>
                <td>
                  <button className="btn btn-secondary btn-small" disabled={busyId !== null} onClick={() => toggle(r)}>
                    {r.hidden ? "Unhide" : "Hide"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
