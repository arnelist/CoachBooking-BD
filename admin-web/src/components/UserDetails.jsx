import { useEffect, useState } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { db, functions } from "../firebase";
import { formatPrice } from "../utils/price";
import { formatDate } from "../utils/trainers";
import Avatar from "./Avatar";
import { usePhotoUrl } from "../hooks/usePhotoUrl";

const setUserRoleFn = httpsCallable(functions, "setUserRole");
const adminRefundFn = httpsCallable(functions, "adminRefund");
const STRIPE_PAYMENT_URL = "https://dashboard.stripe.com/test/payments/";
const SHOWN_RESERVATIONS = 30;
const removePhotoFn = httpsCallable(functions, "removeProfilePhoto");
const verifyEmailFn = httpsCallable(functions, "verifyUserEmail");
const passwordResetFn = httpsCallable(functions, "sendPasswordReset");
const changeEmailFn = httpsCallable(functions, "changeUserEmail");
const deleteUserFn = httpsCallable(functions, "deleteUser");

//Support view of one user: reservations with payments, refunds and role change.
//The admin never sees card data, only the Stripe payment ID
export default function UserDetails({ user, onClose, onChanged }) {
  const [reservations, setReservations] = useState(null);
  const [payments, setPayments] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [reload, setReload] = useState(0);
  const [photoVersion, setPhotoVersion] = useState(0);
  const photoUrl = usePhotoUrl(user.id, photoVersion);

  useEffect(() => {
    const field = user.role === "trainer" ? "trainerId" : "clientId";
    getDocs(query(collection(db, "reservations"), where(field, "==", user.id)))
      .then(async (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => b.startAt.toMillis() - a.startAt.toMillis())
          .slice(0, SHOWN_RESERVATIONS);
        setReservations(list);
        if (list.length === 0) return setPayments({});
        const paid = await getDocs(query(collection(db, "payments"), where("reservationId", "in", list.map((r) => r.id))));
        setPayments(Object.fromEntries(paid.docs.map((d) => [d.data().reservationId, d.id])));
      })
      .catch((e) => setError(`Could not load reservations (${e.code}).`));
  }, [user.id, user.role, reload]);

  async function run(action, done) {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await action();
      setSuccess(done);
      setReload((n) => n + 1);
      onChanged();
    } catch (e) {
      setError(e.message || "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  function changeRole(role) {
    const name = `${user.firstName} ${user.lastName}`;
    const text = user.role === "trainer"
      ? `Make ${name} an administrator?\n\nThe trainer profile, timeslots and reservations will be deleted. ` +
        "Future paid reservations will be cancelled and refunded. This cannot be undone: the user cannot become a trainer again."
      : role === "admin"
        ? `Give ${name} administrator rights?`
        : `Remove administrator rights from ${name}?`;
    if (!window.confirm(text)) return;
    run(() => setUserRoleFn({ userId: user.id, role }), "Role changed. The user must log in again.");
  }

  function refund(r) {
    const what = r.paymentStatus === "credit" ? "Return the credit" : `Refund ${formatPrice(r.priceCents)}`;
    const reason = window.prompt(`${what} for ${r.date} ${r.startTime}?\n\nReason (shown to the client):`);
    if (!reason?.trim()) return;
    run(() => adminRefundFn({ reservationId: r.id, reason }), r.paymentStatus === "credit" ? "Credit returned." : "Refund issued.");
  }

  function removePhoto() {
    if (!window.confirm(`Remove ${user.firstName}'s profile photo? The user can upload a new one.`)) return;
    run(async () => {
      await removePhotoFn({ userId: user.id });
      setPhotoVersion((v) => v + 1);
    }, "Photo removed.");
  }

  function verifyEmail() {
    if (!window.confirm(`Mark ${user.email} as verified? Use this only when the user cannot open the verification email.`)) return;
    run(() => verifyEmailFn({ userId: user.id }), "Email marked as verified. The app continues by itself.");
  }

  function sendReset() {
    if (!window.confirm(`Send a password reset email to ${user.email}?`)) return;
    run(() => passwordResetFn({ userId: user.id }), "Password reset email sent.");
  }

  function changeEmail() {
    const email = window.prompt(`New email for ${user.firstName} ${user.lastName} (now ${user.email}).\n\nThe user must verify it again and log in with it.`);
    if (!email?.trim()) return;
    run(() => changeEmailFn({ userId: user.id, email }), "Email changed. The user must verify it and log in again.");
  }

  async function deleteUser() {
    const text = window.prompt(
      `Delete ${user.firstName} ${user.lastName}?\n\nFuture bookings are cancelled and refunded, unused credits are refunded, ` +
      "the profile is deleted and the name on old bookings becomes \"Deleted user\". This cannot be undone.\n\nType DELETE to confirm:"
    );
    if (text !== "DELETE") return;
    setBusy(true);
    setError("");
    try {
      await deleteUserFn({ userId: user.id, confirm: "DELETE" });
      onChanged();
      onClose();
    } catch (e) {
      setError(e.message || "Something went wrong.");
      setBusy(false);
    }
  }

  const canBeAdmin = user.role !== "admin";
  const canBeClient = user.role === "admin";

  return (
    <section className="card page-form details">
      <div className="details-header">
        <Avatar uid={user.id} name={`${user.firstName} ${user.lastName}`} size={56} version={photoVersion} />
        <div>
          <h2>{user.firstName} {user.lastName}</h2>
          <p className="muted">{user.email}</p>
        </div>
        <span className="badge badge-inactive">{user.role}</span>
        <button type="button" className="btn btn-secondary btn-small" onClick={onClose}>Close</button>
      </div>

      <dl className="details-meta">
        <div><dt>Registered</dt><dd>{formatDate(user.createdAt)}</dd></div>
        <div><dt>User ID</dt><dd>{user.id}</dd></div>
      </dl>

      {photoUrl && (
        <div className="danger-zone">
          <h3>Profile photo</h3>
          <button className="btn btn-secondary" disabled={busy} onClick={removePhoto}>Remove photo</button>
        </div>
      )}

      {error && <p className="error">{error}</p>}
      {success && <p className="success">{success}</p>}

      <h3>{user.role === "trainer" ? "Trainer's reservations" : "Reservations and payments"}</h3>
      {reservations === null ? (
        <p className="muted">Loading...</p>
      ) : reservations.length === 0 ? (
        <p className="muted">No reservations.</p>
      ) : (
        <table className="table">
          <thead>
            <tr><th>Time</th><th>{user.role === "trainer" ? "Client" : "Trainer"}</th><th>Price</th><th>Status</th><th>Payment</th><th></th></tr>
          </thead>
          <tbody>
            {reservations.map((r) => (
              <tr key={r.id}>
                <td>{r.date} {r.startTime}</td>
                <td>{user.role === "trainer" ? r.clientName : r.trainerName}</td>
                <td>{formatPrice(r.priceCents)}</td>
                <td>{r.status}</td>
                <td>
                  {r.paymentStatus}
                  {payments[r.id] && (
                    <> · <a href={STRIPE_PAYMENT_URL + payments[r.id]} target="_blank" rel="noreferrer">Stripe</a></>
                  )}
                </td>
                <td>
                  {["paid", "credit"].includes(r.paymentStatus) && (
                    <button className="btn btn-danger btn-small" disabled={busy} onClick={() => refund(r)}>
                      {r.paymentStatus === "credit" ? "Return credit" : "Refund"}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <div className="danger-zone">
        <h3>Account</h3>
        <div className="actions">
          <button className="btn btn-secondary" disabled={busy} onClick={verifyEmail}>Verify email</button>
          <button className="btn btn-secondary" disabled={busy} onClick={sendReset}>Send password reset</button>
          <button className="btn btn-secondary" disabled={busy} onClick={changeEmail}>Change email</button>
          {user.role === "client" && (
            <button className="btn btn-danger" disabled={busy} onClick={deleteUser}>Delete user</button>
          )}
        </div>
        {user.role === "trainer" && <p className="muted">Trainers are deleted on the Trainers page.</p>}
      </div>

      <div className="danger-zone">
        <h3>Role</h3>
        <div className="actions">
          {canBeAdmin && <button className="btn btn-secondary" disabled={busy} onClick={() => changeRole("admin")}>Make administrator</button>}
          {canBeClient && <button className="btn btn-secondary" disabled={busy} onClick={() => changeRole("client")}>Make client</button>}
        </div>
      </div>
    </section>
  );
}
