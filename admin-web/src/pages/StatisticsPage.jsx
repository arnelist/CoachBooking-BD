import { useEffect, useState } from "react";
import { httpsCallable } from "firebase/functions";
import { functions } from "../firebase";
import { formatPrice } from "../utils/price";

const getStatisticsFn = httpsCallable(functions, "getStatistics");

//Date as YYYY-MM-DD (the server reads these as Vilnius dates)
const dateKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const thisMonth = () => {
  const now = new Date();
  return { from: dateKey(new Date(now.getFullYear(), now.getMonth(), 1)), to: dateKey(now) };
};

const STATUS_LABELS = {
  confirmed: "Confirmed (upcoming)",
  checkedIn: "Checked in",
  completed: "Completed",
  cancelled: "Cancelled",
  noShow: "Client no-show",
  trainerNoShow: "Trainer no-show",
};

function Stat({ label, value, hint }) {
  return (
    <div className="card stat">
      <span className="muted small">{label}</span>
      <strong className="stat-value">{value}</strong>
      {hint && <span className="muted small">{hint}</span>}
    </div>
  );
}

//Sessions and revenue of a date range, calculated by the server (getStatistics)
export default function StatisticsPage() {
  const [range, setRange] = useState(thisMonth);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function load(next) {
    setLoading(true);
    setError("");
    try {
      const { data } = await getStatisticsFn(next);
      setData(data);
    } catch (e) {
      setError(e.message || "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load(thisMonth());
  }, []);

  function handleSubmit(e) {
    e.preventDefault();
    load(range);
  }

  const revenue = data?.revenue;

  return (
    <>
      <h1>Statistics</h1>

      <form className="filters" onSubmit={handleSubmit}>
        <label className="inline-label">
          From
          <input type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} required />
        </label>
        <label className="inline-label">
          To
          <input type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} required />
        </label>
        <button className="btn btn-small" type="submit" disabled={loading}>{loading ? "Loading..." : "Apply"}</button>
        <button
          className="btn btn-secondary btn-small"
          type="button"
          disabled={loading}
          onClick={() => { const m = thisMonth(); setRange(m); load(m); }}
        >
          This month
        </button>
      </form>

      {error && <p className="error">{error}</p>}
      {loading && !data && <p className="muted">Calculating statistics...</p>}

      {data && (
        <>
          <h3>Sessions</h3>
          <div className="stat-grid">
            <Stat label="Held sessions" value={data.held} hint="Checked in + completed" />
            <Stat
              label="Attendance"
              value={data.attendancePercent === null ? "-" : `${data.attendancePercent} %`}
              hint="Held / (held + no-shows)"
            />
            <Stat label="Paid with credit" value={revenue.creditSessions} hint="Not cancelled" />
          </div>
          <table className="table">
            <thead><tr><th>Status</th><th>Sessions</th></tr></thead>
            <tbody>
              {Object.entries(STATUS_LABELS).map(([status, label]) => (
                <tr key={status}><td>{label}</td><td>{data.sessions[status]}</td></tr>
              ))}
            </tbody>
          </table>

          <h3>Revenue</h3>
          <div className="stat-grid">
            <Stat label="Gross" value={formatPrice(revenue.grossCents)} hint="Card sessions + packages" />
            <Stat label="Refunded" value={formatPrice(revenue.refundedCents)} />
            <Stat label="Net" value={formatPrice(revenue.netCents)} hint="Gross - refunded" />
          </div>
          <table className="table">
            <thead><tr><th>Source</th><th>Gross</th></tr></thead>
            <tbody>
              <tr><td>Sessions paid by card</td><td>{formatPrice(revenue.cardSessionsGrossCents)}</td></tr>
              <tr><td>Credit packages sold</td><td>{formatPrice(revenue.packagesGrossCents)}</td></tr>
            </tbody>
          </table>

          <h3>Top trainers</h3>
          {data.topTrainers.length === 0 ? (
            <p className="muted">No held sessions in this range.</p>
          ) : (
            <table className="table">
              <thead><tr><th>Trainer</th><th>Held sessions</th><th>Card revenue</th><th>Rating</th></tr></thead>
              <tbody>
                {data.topTrainers.map((t) => (
                  <tr key={t.trainerId}>
                    <td>{t.name}</td>
                    <td>{t.sessions}</td>
                    <td>{formatPrice(t.cardRevenueCents)}</td>
                    <td>{t.rating === null ? "-" : `${t.rating} (${t.reviews})`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {data.topTrainersTruncated && (
            <p className="muted small">The range has more than 5000 held sessions, so this list uses the first 5000. Choose a shorter range.</p>
          )}

          <div className="note">
            <p>
              <strong>How the numbers are counted.</strong> Sessions count on the day they take place (Europe/Vilnius), credit packages
              on the day they were paid. Held sessions are checked-in and completed ones; cancelled sessions and no-shows are never
              counted as held. Card revenue is what clients paid by card for sessions; a session paid with a credit adds nothing,
              because the money came with the package. Refunds are subtracted on the day of the session or purchase.
              Amounts are before Stripe fees. Package payments made before this page existed have no payment date and are not included.
            </p>
          </div>
        </>
      )}
    </>
  );
}
