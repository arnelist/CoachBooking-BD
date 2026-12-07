import { NavLink, Outlet } from "react-router-dom";
import { signOut } from "firebase/auth";
import { auth } from "../firebase";
import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { getThemeMode, setThemeMode } from "../theme";

export default function AdminLayout() {
  const { admin } = useAuth();
  const [mode, setMode] = useState(getThemeMode());

  function changeMode(next) {
    setMode(next);
    setThemeMode(next);
  }

  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="sidebar-title">CoachBooking</div>
        <NavLink to="/trainers">Trainers</NavLink>
        <NavLink to="/locations">Locations</NavLink>
        <NavLink to="/audit">Audit log</NavLink>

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
        <Outlet />
      </main>
    </div>
  );
}