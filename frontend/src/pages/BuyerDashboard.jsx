import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarClock } from "lucide-react";
import * as api from "../api/client";
import Badge from "../components/Badge";
import MyReports from "../components/MyReports";
import PropertyCard from "../components/PropertyCard";
import SavedSearches from "../components/SavedSearches";
import { useShortlist } from "../context/ShortlistContext";

export default function BuyerDashboard() {
  const [interests, setInterests] = useState([]);
  const [saved, setSaved] = useState([]);
  const { ids } = useShortlist();
  const shortlist = saved.filter((p) => ids.has(p.property_id)); // follows the hearts
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([api.buyerInterests(), api.buyerShortlist(), api.buyerTransactions()])
      .then(([i, s, t]) => {
        setInterests(i.data);
        setSaved(s.data);
        setTransactions(t.data);
      })
      .catch((err) => setError(api.errorMessage(err, "Could not load your dashboard.")))
      .finally(() => setLoading(false));
  }, []);

  const replaceInterest = (updated) =>
    setInterests((list) => list.map((i) => (i.interest_id === updated.interest_id ? updated : i)));

  if (loading) return <div className="max-w-4xl mx-auto px-6 py-16 text-slate-500">Loading…</div>;

  return (
    <div className="max-w-4xl mx-auto px-6 py-10">
      <h1 className="font-display text-2xl font-bold text-slate-800 mb-1">My Dashboard</h1>
      <p className="text-slate-500 mb-8">Track your call requests, site visits, shortlist, saved searches, completed deals and reports.</p>
      {error && <p className="text-sm text-rose-600 mb-6">{error}</p>}

      <section className="mb-10">
        <h2 className="font-display font-bold text-slate-800 mb-3">Your Call Requests</h2>
        <div className="space-y-3">
          {interests.map((i) => (
            <div key={i.interest_id} className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="flex justify-between items-center gap-3">
                <Link to={`/property/${i.property_id}`} className="font-medium text-slate-800 hover:underline">
                  {api.propertyTitle(i.property)}
                </Link>
                <Badge status={i.status} />
              </div>
              {i.property.taken_down_note && (
                <p className="mt-2 text-sm text-rose-700 bg-rose-50 rounded-lg px-3 py-2">This property was taken down. Admin's note: {i.property.taken_down_note}</p>
              )}
              {i.property.review_status === "withdrawn" && (
                <p className="mt-2 text-sm text-slate-600 bg-slate-50 rounded-lg px-3 py-2">The seller took this property down.</p>
              )}
              {!i.property.taken_down_note && (i.status === "pending" || i.status === "contacted") && <Visit interest={i} onChange={replaceInterest} />}
            </div>
          ))}
          {interests.length === 0 && (
            <p className="text-slate-400 text-sm">You haven't requested a call yet — open a property from Browse.</p>
          )}
        </div>
      </section>

      <section className="mb-10">
        <h2 className="font-display font-bold text-slate-800 mb-3">Your Shortlist ({shortlist.length})</h2>
        <div className="grid sm:grid-cols-2 gap-5">
          {shortlist.map((p) => (
            <PropertyCard key={p.property_id} property={p} />
          ))}
        </div>
        {shortlist.length === 0 && <p className="text-slate-400 text-sm">Nothing saved yet — use the heart on any property.</p>}
      </section>

      <SavedSearches />

      <section>
        <h2 className="font-display font-bold text-slate-800 mb-3">Completed Transactions</h2>
        <div className="space-y-3">
          {transactions.map((t) => (
            <div key={t.transaction_id} className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="font-semibold text-slate-800">
                {api.propertyTitle(t.property)} — {t.transaction_type === "sale" ? "Purchased" : "Rented"}
              </p>
              <p className="text-sm text-slate-500">
                ₹{new Intl.NumberFormat("en-IN").format(t.final_price)} · {new Date(t.transaction_date).toLocaleDateString()}
              </p>
            </div>
          ))}
          {transactions.length === 0 && <p className="text-slate-400 text-sm">No completed purchases/rentals yet.</p>}
        </div>
      </section>

      <MyReports always />
    </div>
  );
}

const VISIT_TEXT = {
  requested: "waiting for the agent to confirm",
  confirmed: "confirmed",
  declined: "the agent can't make this time — please suggest another",
};

function Visit({ interest, onChange }) {
  const [open, setOpen] = useState(false);
  const [when, setWhen] = useState("");
  const [state, setState] = useState({ loading: false, error: "" });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setState({ loading: true, error: "" });
    try {
      const { data } = await api.requestVisit(interest.interest_id, new Date(when).toISOString());
      onChange(data);
      setOpen(false);
      setState({ loading: false, error: "" });
    } catch (err) {
      setState({ loading: false, error: api.errorMessage(err, "Could not request the visit.") });
    }
  };

  return (
    <div className="mt-3 pt-3 border-t border-slate-100 text-sm">
      {interest.visit_status && (
        <p className={`flex items-center gap-2 mb-2 ${interest.visit_status === "confirmed" ? "text-emerald-700 font-medium" : "text-slate-600"}`}>
          <CalendarClock className="w-4 h-4 shrink-0" />
          <span>Site visit {api.formatDateTime(interest.visit_at)} — {VISIT_TEXT[interest.visit_status]}</span>
        </p>
      )}
      {open ? (
        <form onSubmit={handleSubmit} className="flex flex-wrap items-end gap-3">
          <label className="text-slate-600">
            Preferred date and time
            <input
              type="datetime-local"
              required
              value={when}
              onChange={(e) => setWhen(e.target.value)}
              className="mt-1 block rounded-lg border border-slate-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </label>
          <button type="submit" disabled={state.loading} className="px-4 py-2 rounded-lg bg-brand-600 text-white font-semibold hover:bg-brand-700 disabled:opacity-60 transition">
            {state.loading ? "Sending…" : "Request Visit"}
          </button>
          <button type="button" onClick={() => setOpen(false)} className="px-3 py-2 text-slate-500 hover:text-slate-700">Cancel</button>
          {state.error && <p className="w-full text-rose-600">{state.error}</p>}
        </form>
      ) : (
        <button onClick={() => setOpen(true)} className="font-medium text-brand-700 hover:underline">
          {interest.visit_status ? "Change visit time" : "Request a site visit"}
        </button>
      )}
    </div>
  );
}
