import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import * as api from "../api/client";
import Badge from "../components/Badge";

export default function BuyerDashboard() {
  const [interests, setInterests] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([api.buyerInterests(), api.buyerTransactions()]).then(([i, t]) => {
      setInterests(i.data);
      setTransactions(t.data);
      setLoading(false);
    });
  }, []);

  if (loading) return <div className="max-w-4xl mx-auto px-6 py-16 text-slate-500">Loading…</div>;

  return (
    <div className="max-w-4xl mx-auto px-6 py-10">
      <h1 className="font-display text-2xl font-bold text-slate-800 mb-1">My Dashboard</h1>
      <p className="text-slate-500 mb-8">Track your call requests and completed deals.</p>

      <section className="mb-10">
        <h2 className="font-display font-bold text-slate-800 mb-3">Your Call Requests</h2>
        <div className="space-y-3">
          {interests.map((i) => (
            <div key={i.interest_id} className="bg-white border border-slate-200 rounded-xl p-4 flex justify-between items-center">
              <Link to={`/property/${i.property_id}`} className="text-slate-700 hover:underline">{api.propertyTitle(i.property)}</Link>
              <Badge status={i.status} />
            </div>
          ))}
          {interests.length === 0 && (
            <p className="text-slate-400 text-sm">
              You haven't requested a call yet — open a property from Browse.
            </p>
          )}
        </div>
      </section>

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
    </div>
  );
}
