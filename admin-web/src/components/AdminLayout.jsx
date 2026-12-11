import { NavLink, Outlet } from "react-router-dom";
import { signOut } from "firebase/auth";
import { auth, db } from "../firebase";
import { useEffect, useState } from "react";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { useAuth } from "../context/AuthContext";
import { getThemeMode, setThemeMode } from "../theme";

export default function AdminLayout() {
  const { admin } = useAuth();
  const [mode, setMode] = useState(getThemeMode());
  //A click on a menu item remounts the page, so it returns to its start (details closed, filters cleared)
  const [resetKey, setResetKey] = useState(0);
  const [pendingTrainers, setPendingTrainers] = useState(0);
  const [openTickets, setOpenTickets] = useState(0);

  //Number of trainer applications waiting for a decision, live
  useEffect(() => {
    const q = query(collection(db, "trainers"), where("status", "==", "pending"));
    return onSnapshot(q, (snap) => setPendingTrainers(snap.size), () => {});
  }, []);

  useEffect(() => {
    const q = query(collection(db, "tickets"), where("status", "==", "open"));
    return onSnapshot(q, (snap) => setOpenTickets(snap.size), () => {});
  }, []);

  function changeMode(next) {
    setMode(next);
    setThemeMode(next);
  }

  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="sidebar-title">CoachBooking</div>
        <div className="nav-divider" />
        <NavLink to="/support" onClick={() => setResetKey((k) => k + 1)}>
          Support
          {openTickets > 0 && <span className="nav-badge">{openTickets}</span>}
        </NavLink>
        <div className="nav-divider" />
        <NavLink to="/trainers" onClick={() => setResetKey((k) => k + 1)}>
          Trainers
          {pendingTrainers > 0 && <span className="nav-badge">{pendingTrainers}</span>}
        </NavLink>
        <NavLink to="/users" onClick={() => setResetKey((k) => k + 1)}>Users</NavLink>
        <NavLink to="/locations" onClick={() => setResetKey((k) => k + 1)}>Locations</NavLink>
        <div className="nav-divider" />
        <NavLink to="/statistics" onClick={() => setResetKey((k) => k + 1)}>Statistics</NavLink>
        <NavLink to="/audit" onClick={() => setResetKey((k) => k + 1)}>Audit log</NavLink>

        <div className="sidebar-footer">
          <span>
            {admin.firstName} {admin.lastName}
          </span>
          <select
            className="theme-select"
            aria-label="Theme"
            value={mode}
            onChange={(e) => changeMode(e.target.value)}
          >
            <option value="system">Theme: System</option>
            <option value="light">Theme: Light</option>
            <option value="dark">Theme: Dark</option>
          </select>
          <button className="btn btn-secondary btn-small" onClick={() => signOut(auth)}>
            Log out
          </button>
        </div>
      </aside>

      <main className="content">
        <Outlet key={resetKey} />
      </main>
    </div>
  );
}