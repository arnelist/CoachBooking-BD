import { useEffect, useState } from "react";
import { collection, limit, onSnapshot, orderBy, query, where } from "firebase/firestore";
import { db } from "../firebase";

//The latest administrator actions. Only IDs are stored, so the actor and the target are shown as IDs
export default function AuditPage() {
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [admins, setAdmins] = useState({});

  useEffect(() => onSnapshot(query(collection(db, "users"), where("role", "==", "admin")), (snap) =>
    setAdmins(Object.fromEntries(snap.docs.map((d) => [d.id, `${d.data().firstName} ${d.data().lastName}`])))), []);

  useEffect(() => {
    const q = query(collection(db, "auditLog"), orderBy("createdAt", "desc"), limit(100));
    return onSnapshot(
      q,
      (snap) => {
        setEntries(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        setLoading(false);
      },
      (e) => {
        setError(`Could not load the audit log (${e.code}).`);
        setLoading(false);
      }
    );
  }, []);

  return (
    <div>
      <h1>Audit log</h1>
      <p className="muted">The latest 100 administrator actions. Entries cannot be edited and are deleted after a year.</p>
      {error && <p className="error">{error}</p>}
      {loading ? (
        <p className="muted">Loading...</p>
      ) : entries.length === 0 ? (
        <p className="muted">No actions recorded yet.</p>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>Time</th>
              <th>Action</th>
              <th>Target</th>
              <th>Admin</th>
              <th>Details</th>
              <th>Result</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((e) => (
              <tr key={e.id}>
                <td className="nowrap">{e.createdAt?.toDate().toLocaleString("lt-LT") ?? "-"}</td>
                <td>{e.action}</td>
                <td>{e.targetType} {e.targetId}</td>
                <td>{admins[e.actorId] ?? (e.actorId?.includes("compute@") ? "System" : e.actorId)}</td>
                <td>{JSON.stringify(e.details)}</td>
                <td>
                  <span className={`badge ${e.outcome === "success" ? "badge-approved" : "badge-rejected"}`}>
                    {e.outcome}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
