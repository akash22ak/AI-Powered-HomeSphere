import { useEffect, useState } from "react";
import * as api from "../api/client";
import Badge from "../components/Badge";

export default function AgentDashboard() {
  const [properties, setProperties] = useState([]);
  const [interests, setInterests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [dealForm, setDealForm] = useState({});
  const [finalizing, setFinalizing] = useState(null);
  const [message, setMessage] = useState({ type: "", text: "" });

  const load = async () => {
    setLoading(true);
    const [p, i] = await Promise.all([api.agentProperties(), api.agentInterests()]);
    setProperties(p.data);
    setInterests(i.data);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const setDeal = (interestId, field, value) => {
    setDealForm((prev) => ({ ...prev, [interestId]: { ...prev[interestId], [field]: value } }));
  };

  const handleFinalize = async (interest) => {
    const deal = dealForm[interest.interest_id] || {};
    const price = Number(deal.price || 0);
    const type = deal.type || "sale";
    if (!price) {
      setMessage({ type: "error", text: "Enter a final price before finalizing." });
      return;
    }
    setFinalizing(interest.interest_id);
    setMessage({ type: "", text: "" });
    try {
      await api.finalizeTransaction({
        property_id: interest.property_id,
        buyer_id: interest.buyer_id,
        final_price: price,
        transaction_type: type,
      });
      setMessage({ type: "success", text: "Deal finalized!" });
      await load();
    } catch (err) {
      setMessage({ type: "error", text: err.response?.data?.detail || "Could not finalize deal." });
    } finally {
      setFinalizing(null);
    }
  };

  if (loading) return <div className="max-w-5xl mx-auto px-6 py-16 text-slate-500">Loading…</div>;

  return (
    <div className="max-w-5xl mx-auto px-6 py-10">
      <h1 className="font-display text-2xl font-bold text-slate-800 mb-1">Agent Dashboard</h1>
      <p className="text-slate-500 mb-8">Manage your assigned properties and close deals.</p>

      <section className="mb-10">
        <h2 className="font-display font-bold text-slate-800 mb-3">Properties You Manage ({properties.length})</h2>
        <div className="grid sm:grid-cols-2 gap-4">
          {properties.map((p) => (
            <div key={p.property_id} className="bg-white border border-slate-200 rounded-xl p-4 flex justify-between items-center">
              <div>
                <p className="font-semibold text-slate-800">
                  {p.bhk}BHK · {p.locality}, {p.city}
                </p>
                <p className="text-xs text-slate-400">Property #{p.property_id}</p>
              </div>
              <Badge status={p.status} />
            </div>
          ))}
          {properties.length === 0 && <p className="text-slate-400 text-sm">No properties assigned yet.</p>}
        </div>
      </section>

      <section>
        <h2 className="font-display font-bold text-slate-800 mb-3">Pending Buyer Interest ({interests.length})</h2>
        {message.text && (
          <p className={`text-sm mb-3 ${message.type === "error" ? "text-rose-600" : "text-emerald-600"}`}>
            {message.text}
          </p>
        )}
        <div className="space-y-4">
          {interests.map((i) => (
            <div key={i.interest_id} className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="font-medium text-slate-800 mb-3">
                Buyer #{i.buyer_id} interested in Property #{i.property_id}
                <span className="text-xs text-slate-400 ml-2">since {new Date(i.created_at).toLocaleDateString()}</span>
              </p>
              <div className="flex flex-wrap gap-3 items-end">
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Final Price (₹)</label>
                  <input
                    type="number"
                    onChange={(e) => setDeal(i.interest_id, "price", e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 w-40 focus:outline-none focus:ring-2 focus:ring-brand-500"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Type</label>
                  <select
                    onChange={(e) => setDeal(i.interest_id, "type", e.target.value)}
                    defaultValue="sale"
                    className="rounded-lg border border-slate-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-500"
                  >
                    <option value="sale">Sale</option>
                    <option value="rent">Rent</option>
                  </select>
                </div>
                <button
                  onClick={() => handleFinalize(i)}
                  disabled={finalizing === i.interest_id}
                  className="px-4 py-2 rounded-lg bg-brand-600 text-white font-semibold hover:bg-brand-700 disabled:opacity-60 transition"
                >
                  {finalizing === i.interest_id ? "Finalizing…" : "Finalize Deal"}
                </button>
              </div>
            </div>
          ))}
          {interests.length === 0 && <p className="text-slate-400 text-sm">No pending interest right now.</p>}
        </div>
      </section>
    </div>
  );
}
