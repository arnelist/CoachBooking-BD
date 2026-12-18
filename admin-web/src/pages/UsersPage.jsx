import { useEffect, useState } from "react";
import { collection, getDocs, limit, orderBy, query, startAfter, where, doc, getDoc } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { db, functions } from "../firebase";
import UserDetails from "../components/UserDetails";
import { formatDate, getTrainerStatus } from "../utils/trainers";
import { useSearchParams } from "react-router-dom";

const createUserFn = httpsCallable(functions, "createUser");
const PAGE_SIZE = 25;
const ROLES = ["all", "client", "trainer", "admin"];

//All users, 25 at a time. Search is by the beginning of the email address
export default function UsersPage() {
  const [users, setUsers] = useState([]);
  const [role, setRole] = useState("all");
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [cursor, setCursor] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedId, setSelectedId] = useState(null);
  const [trainerStatus, setTrainerStatus] = useState({});
  const [params, setParams] = useSearchParams();
  const openId = params.get("open");
  const [linked, setLinked] = useState(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ firstName: "", lastName: "", email: "", role: "client" });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [created, setCreated] = useState("");

  useEffect(() => {
    if (!openId) return;
    getDoc(doc(db, "users", openId)).then((s) => s.exists() && setLinked({ id: s.id, ...s.data() }));
  }, [openId]);

  const selected = users.find((u) => u.id === selectedId) ?? linked;

  //Trainers that are not approved and active (pending, rejected, deactivated) are handled on the Trainers page
  useEffect(() => {
    getDocs(collection(db, "trainers"))
      .then((snap) => setTrainerStatus(Object.fromEntries(snap.docs.map((d) => [d.id, getTrainerStatus(d.data())]))))
      .catch(() => {});
  }, []);

  async function load(more) {
    setLoading(true);
    setError("");
    try {
      const rules = [];
      if (role !== "all") rules.push(where("role", "==", role));
      if (term) rules.push(where("email", ">=", term), where("email", "<=", term + ""), orderBy("email"));
      else rules.push(orderBy("createdAt", "desc"));
      if (more && cursor) rules.push(startAfter(cursor));
      const snap = await getDocs(query(collection(db, "users"), ...rules, limit(PAGE_SIZE)));
      const page = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      setUsers((old) => (more ? [...old, ...page] : page));
      setCursor(snap.docs[snap.docs.length - 1] ?? null);
      setHasMore(snap.docs.length === PAGE_SIZE);
    } catch (e) {
      setError(`Could not load users (${e.code}). ${e.message}`);
    } finally {
      setLoading(false);
    }
  }

  //A new filter loads the first page again (load() sets the loading state first)
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, term]);

  function handleSearch(e) {
    e.preventDefault();
    setTerm(search.trim().toLowerCase());
  }

  async function handleCreate(e) {
    e.preventDefault();
    setSaving(true);
    setFormError("");
    setCreated("");
    try {
      const { data } = await createUserFn(form);
      setCreated(
        data.emailSent
          ? `Account created. ${form.email} received a link to set a password.`
          : "Account created, but the email could not be sent. Open the user and use Send password reset."
      );
      setForm({ firstName: "", lastName: "", email: "", role: "client" });
      setCreating(false);
      load(false);
    } catch (err) {
      setFormError(err.message || "Something went wrong.");
    } finally {
      setSaving(false);
    }
  }

  function handleReset() {
    setSearch("");
    setTerm("");
    setRole("all");
  }

  return (
    <>
      <div className="page-header">
        <h1>Users</h1>
        <button className="btn btn-small" onClick={() => { setCreating((c) => !c); setFormError(""); }}>
          {creating ? "Cancel" : "Create user"}
        </button>
      </div>

      {created && <p className="success">{created}</p>}

      {creating && (
        <form className="card page-form form" onSubmit={handleCreate}>
          <h3>New user</h3>
          <p className="muted">The person gets an email with a link to set their own password. Trainers register in the app.</p>
          <div className="form-row">
            <label>First name
              <input value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} maxLength={50} required />
            </label>
            <label>Last name
              <input value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} maxLength={50} required />
            </label>
          </div>
          <div className="form-row">
            <label>Email
              <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
            </label>
            <label>Role
              <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                <option value="client">Client</option>
                <option value="admin">Administrator</option>
              </select>
            </label>
          </div>
          {formError && <p className="error">{formError}</p>}
          <div className="actions">
            <button className="btn" type="submit" disabled={saving}>{saving ? "Creating..." : "Create user"}</button>
          </div>
        </form>
      )}

      {selected && (
        <UserDetails
          key={selected.id}
          user={selected}
          onClose={() => { setSelectedId(null); setLinked(null); setParams({}); }}
          onChanged={() => load(false)}
        />
      )}

      <form className="filters" onSubmit={handleSearch}>
        <input placeholder="Email starts with..." value={search} onChange={(e) => setSearch(e.target.value)} />
        <button className="btn btn-secondary btn-small" type="submit">Search</button>
        {ROLES.map((r) => (
          <button key={r} type="button" className={`filter ${role === r ? "active" : ""}`} onClick={() => setRole(r)}>
            {r === "all" ? "All" : r}
          </button>
        ))}
        {(term || role !== "all") && (
          <button type="button" className="btn btn-secondary btn-small" onClick={handleReset}>Reset</button>
        )}
      </form>

      {error && <p className="error">{error}</p>}

      {users.length === 0 && !loading ? (
        <p className="muted">No users found.</p>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th>Role</th>
              <th>Registered</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => {
              const locked = u.role === "trainer" && trainerStatus[u.id] !== "approved";
              return (
              <tr
                key={u.id}
                className={u.id === selectedId ? "selected" : ""}
                style={locked ? { opacity: 0.5 } : undefined}
              >
                <td>{u.firstName} {u.lastName}</td>
                <td>{u.email}</td>
                <td><span className="badge badge-inactive">{u.role}</span></td>
                <td className="nowrap">{formatDate(u.createdAt)}</td>
                <td>
                  <button
                    className="btn btn-secondary btn-small"
                    disabled={locked}
                    onClick={() => { setSelectedId(u.id); window.scrollTo({ top: 0, behavior: "smooth" }); }}
                  >
                    Open
                  </button>
                </td>
              </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {loading && <p className="muted">Loading...</p>}
      {hasMore && !loading && (
        <button className="btn btn-secondary" onClick={() => load(true)}>Load more</button>
      )}
    </>
  );
}
