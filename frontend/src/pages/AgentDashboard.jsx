import { useEffect, useState } from "react";
import { Phone } from "lucide-react";
import * as api from "../api/client";
import Badge from "../components/Badge";

export default function AgentDashboard() {
  const [properties, setProperties] = useState([]);
  const [interests, setInterests] = useState([]);
  const [deals, setDeals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [dealForm, setDealForm] = useState({});
  const [finalizing, setFinalizing] = useState(null);
  const [message, setMessage] = useState({ type: "", text: "" });

  const load = async () => {
    setLoading(true);
    const [p, i, d] = await Promise.all([api.agentProperties(), api.agentInterests(), api.agentDeals()]);
    setProperties(p.data);
    setInterests(i.data);
    setDeals(d.data);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const setDeal = (interestId, field, value) => {
    setDealForm((prev) => ({ ...prev, [interestId]: { ...prev[interestId], [field]: value } }));
  };

  // Several buyers can ask about one property, so show them together.
  const requestsByProperty = Object.values(Object.groupBy(interests, (i) => i.property_id));

  const handleFinalize = async (interest) => {
    const deal = dealForm[interest.interest_id] || {};
    const price = Number(deal.price || 0);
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
      });
      setMessage({ type: "success", text: "Deal finalized!" });
      await load();
    } catch (err) {
      setMessage({ type: "error", text: api.errorMessage(err, "Could not finalize deal.") });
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

      <section className="mb-10">
        <h2 className="font-display font-bold text-slate-800 mb-3">Call Requests ({interests.length})</h2>
        {message.text && (
          <p className={`text-sm mb-3 ${message.type === "error" ? "text-rose-600" : "text-emerald-600"}`}>
            {message.text}
          </p>
        )}
        <div className="space-y-4">
          {requestsByProperty.map((requests) => {
            const property = requests[0].property;
            return (
              <div key={property.property_id} className="bg-white border border-slate-200 rounded-xl p-4">
                <p className="font-semibold text-slate-800">{api.propertyTitle(property)}</p>
                <p className="text-xs text-slate-400">
                  Property #{property.property_id} · For {property.listing_type} · {requests.length} waiting
                </p>
                {requests.map((i) => (
                  <div key={i.interest_id} className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap gap-3 items-end justify-between">
                    <div>
                      <p className="font-medium text-slate-800">{i.contact_name || `Buyer #${i.buyer_id}`}</p>
                      {i.contact_phone ? (
                        <a href={`tel:${i.contact_phone}`} className="flex items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline">
                          <Phone className="w-4 h-4" /> {i.contact_phone}
                        </a>
                      ) : (
                        <p className="text-sm text-slate-400">No number given</p>
                      )}
                      <p className="text-xs text-slate-400">Requested {new Date(i.created_at).toLocaleDateString()}</p>
                    </div>
                    <div className="flex flex-wrap gap-3 items-end">
                      <label className="text-xs text-slate-500">
                        {property.listing_type === "rent" ? "Final Monthly Rent (₹)" : "Final Sale Price (₹)"}
                        <input
                          type="number"
                          min="1"
                          onChange={(e) => setDeal(i.interest_id, "price", e.target.value)}
                          className="mt-1 block text-sm text-slate-700 rounded-lg border border-slate-300 px-3 py-2 w-40 focus:outline-none focus:ring-2 focus:ring-brand-500"
                        />
                      </label>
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
              </div>
            );
          })}
          {interests.length === 0 && <p className="text-slate-400 text-sm">No call requests right now.</p>}
        </div>
      </section>

      <section>
        <h2 className="font-display font-bold text-slate-800 mb-3">Your Closed Deals ({deals.length})</h2>
        <div className="space-y-3">
          {deals.map((d) => (
            <div key={d.transaction_id} className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap gap-2 justify-between items-center">
              <div>
                <p className="font-semibold text-slate-800">{api.propertyTitle(d.property)}</p>
                <p className="text-sm text-slate-500">
                  {d.transaction_type === "sale" ? "Sold" : "Rented"} to {d.buyer_name || "buyer"} · {new Date(d.transaction_date).toLocaleDateString()}
                </p>
              </div>
              <p className="font-semibold text-slate-800">
                ₹{new Intl.NumberFormat("en-IN").format(d.final_price)}{d.transaction_type === "rent" && "/mo"}
              </p>
            </div>
          ))}
          {deals.length === 0 && <p className="text-slate-400 text-sm">No closed deals yet.</p>}
        </div>
      </section>
    </div>
  );
}
