import { useEffect, useState } from "react";
import { collection, limit, onSnapshot, orderBy, query, where } from "firebase/firestore";
import { db } from "../firebase";
import TicketDetails from "../components/TicketDetails";
import { categoryLabel } from "../utils/support";

const TABS = ["open", "answered", "closed"];

export default function SupportPage() {
    const [tab, setTab] = useState("open");
    const [tickets, setTickets] = useState([]);
    const [loadedTab, setLoadedTab] = useState(null);
    const [error, setError] = useState("");
    const [selectedId, setSelectedId] = useState(null);

    useEffect(() => {
        const q = query(collection(db, "tickets"), where("status", "==", tab), orderBy("lastMessageAt", "asc"), limit(50));
        return onSnapshot(
            q, 
            (snap) => { 
                setTickets(snap.docs.map((d) => ({ id: d.id, ...d.data() }))); 
                setLoadedTab(tab);
                setError(""); 
            },
            (e) => setError(`Could not load tickets (${e.code}). ${e.message}`)
        );
    }, [tab]);

    const loading = loadedTab !== tab && !error;

    return (
        <>
            <h1>Tickets</h1>

            {selectedId && (
                <TicketDetails
                    key={selectedId}
                    ticketId={selectedId}
                    onClose={() => setSelectedId(null)}
                />
            )}

            <div className="filters">
                {TABS.map((t) => (
                    <button
                        key={t}
                        type="button"
                        className={`filter ${tab === t ? "active" : ""}`}
                        onClick={() => setTab(t)}
                    >
                        {t[0].toUpperCase() + t.slice(1)}
                    </button>
                ))}
            </div>

            {error && <p className="error">{error}</p>}
            
            {loading ? (
                <p className="muted">Loading...</p>
            ) : tickets.length === 0 ? (
                <p className="muted">No tickets here.</p>
            ) : (
                <table className="table">
                    <thead>
                        <tr>
                            <th>Ticket ID</th>
                            <th>Subject</th>
                            <th>Category</th>
                            <th>User</th>
                            <th>Role</th>
                            <th>Last updated</th>
                            <th></th>
                        </tr>
                    </thead>
                    <tbody>
                        {tickets.map((t) => (
                            <tr key={t.id} className={t.id === selectedId ? "selected" : ""}>
                                <td>#{t.number}</td>
                                <td>{t.subject}</td>
                                <td>{categoryLabel(t.category)}</td>
                                <td>{t.userName}</td>
                                <td>{t.userRole}</td>
                                <td className="nowrap">{t.lastMessageAt?.toDate().toLocaleString("lt-LT") ?? "-"}</td>
                                <td>
                                    <button 
                                        className="btn btn-secondary btn-small" 
                                        onClick={() => {
                                            setSelectedId(t.id); 
                                            window.scrollTo({ top: 0, behavior: "smooth" });    
                                        }}
                                    >
                                        Open
                                    </button>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}
        </>
    );
}