import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarClock, Phone } from "lucide-react";
import * as api from "../api/client";
import Badge from "../components/Badge";
import MyReports from "../components/MyReports";

const REASONS = [
  "Budget too low", "Didn't like the property", "Bought or rented elsewhere", "Not reachable", "Changed their mind", "Other",
];

export default function AgentDashboard() {
  const [properties, setProperties] = useState([]);
  const [interests, setInterests] = useState([]);
  const [deals, setDeals] = useState([]);
  const [rejected, setRejected] = useState([]);
  const [rejecting, setRejecting] = useState(null); // the request whose reason is being asked
  const [loading, setLoading] = useState(true);
  const [dealForm, setDealForm] = useState({});
  const [finalizing, setFinalizing] = useState(null);
  const [message, setMessage] = useState({ type: "", text: "" });

  const load = async () => {
    const [p, i, d, r] = await Promise.all([
      api.agentProperties(), api.agentInterests(), api.agentDeals(), api.agentRejected(),
    ]);
    setProperties(p.data);
    setInterests(i.data);
    setDeals(d.data);
    setRejected(r.data);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const setDeal = (interestId, field, value) => {
    setDealForm((prev) => ({ ...prev, [interestId]: { ...prev[interestId], [field]: value } }));
  };

  const isDown = (p) => ["withdrawn", "taken_down"].includes(p.review_status) && ["available", "held"].includes(p.status);
  const takenDown = properties.filter(isDown).toSorted((a, b) => new Date(b.taken_down_at) - new Date(a.taken_down_at));
  const managed = properties.filter((p) => !isDown(p));
  // Several buyers can ask about one property, so show them together.
  const requestsByProperty = Object.values(Object.groupBy(interests, (i) => i.property_id));

  const update = async (action, text) => {
    try {
      await action();
      setMessage({ type: "success", text });
      await load();
    } catch (err) {
      setMessage({ type: "error", text: api.errorMessage(err, "Could not update the request.") });
    }
  };

  const handleReject = async (interestId, reason) => {
    await update(() => api.updateLead(interestId, "rejected", reason), "Saved under Buyers Not Going Ahead.");
    setRejecting(null);
  };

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
        <h2 className="font-display font-bold text-slate-800 mb-3">Call Requests ({interests.length})</h2>
        {message.text && (
          <p className={`text-sm mb-3 ${message.type === "error" ? "text-rose-600" : "text-emerald-600"}`}>
            {message.text}
          </p>
        )}
        <div className="space-y-4">
          {requestsByProperty.map((requests) => {
            const property = requests[0].property;
            const canClose = ["live", "expired"].includes(property.review_status);
            return (
              <div key={property.property_id} className="bg-white border border-slate-200 rounded-xl p-4">
                <p className="font-semibold text-slate-800">{api.propertyTitle(property)}</p>
                <p className="text-xs text-slate-400">
                  Property #{property.property_id} · For {property.listing_type} · {requests.length} waiting
                </p>
                {property.taken_down_note && (
                  <p className="mt-2 text-sm text-rose-700 bg-rose-50 rounded-lg px-3 py-2">Taken down by an admin: {property.taken_down_note}</p>
                )}
                {requests.map((i) => (
                  <div key={i.interest_id} className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap gap-3 items-end justify-between">
                    <div>
                      <p className="font-medium text-slate-800">
                        {i.contact_name || `Buyer #${i.buyer_id}`} <Badge status={i.status} />
                      </p>
                      {i.contact_phone ? (
                        <a href={`tel:${i.contact_phone}`} className="flex items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline">
                          <Phone className="w-4 h-4" /> {i.contact_phone}
                        </a>
                      ) : (
                        <p className="text-sm text-slate-400">No number given</p>
                      )}
                      <p className="text-xs text-slate-400">Requested {new Date(i.created_at).toLocaleDateString()}</p>
                      <div className="flex gap-4 mt-1.5 text-sm font-medium">
                        {i.status === "pending" && (
                          <button
                            onClick={() => update(() => api.updateLead(i.interest_id, "contacted"), "Marked as contacted.")}
                            className="text-sky-700 hover:underline"
                          >
                            Mark contacted
                          </button>
                        )}
                        <button onClick={() => setRejecting(i.interest_id)} className="text-rose-600 hover:underline">Not going ahead</button>
                      </div>
                    </div>
                    {canClose ? <div className="flex flex-wrap gap-3 items-end">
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
                    </div> : <p className="max-w-56 text-sm text-slate-500">You can close a deal here once the listing is approved again.</p>}
                    {rejecting === i.interest_id && (
                      <RejectForm
                        name={i.contact_name || "this buyer"}
                        onSave={(reason) => handleReject(i.interest_id, reason)}
                        onCancel={() => setRejecting(null)}
                      />
                    )}
                    {i.visit_status && (
                      <div className="w-full flex flex-wrap items-center gap-x-4 gap-y-1 text-sm bg-slate-50 rounded-lg px-3 py-2">
                        <span className="flex items-center gap-2 text-slate-700">
                          <CalendarClock className="w-4 h-4" /> Site visit {api.formatDateTime(i.visit_at)} · {i.visit_status}
                        </span>
                        {i.visit_status === "requested" && property.review_status !== "taken_down" && (
                          <>
                            <button
                              onClick={() => update(() => api.answerVisit(i.interest_id, "confirmed"), "Visit confirmed.")}
                              className="font-medium text-brand-700 hover:underline"
                            >
                              Confirm visit
                            </button>
                            <button
                              onClick={() => update(() => api.answerVisit(i.interest_id, "declined"), "Visit declined. The buyer can suggest another time.")}
                              className="font-medium text-rose-600 hover:underline"
                            >
                              Decline
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            );
          })}
          {interests.length === 0 && <p className="text-slate-400 text-sm">No call requests right now.</p>}
        </div>
      </section>

      <section className="mb-10">
        <h2 className="font-display font-bold text-slate-800 mb-3">Property Taken Down ({takenDown.length})</h2>
        <div className="space-y-3">
          {takenDown.map((p) => (
            <div key={p.property_id} className="bg-white border border-slate-200 rounded-xl p-4 text-sm">
              <Link to={`/property/${p.property_id}`} className="font-semibold text-slate-800 hover:underline">{api.propertyTitle(p)}</Link>
              <p className="text-slate-500">
                Property #{p.property_id} · Seller: {[p.owner.name, p.owner.phone].filter(Boolean).join(", ")}
              </p>
              <p className="mt-2 text-rose-700 bg-rose-50 rounded-lg px-3 py-2">
                {p.review_status === "taken_down" ? "Taken down by an admin" : "Taken down by the seller"}
                {p.taken_down_at && ` on ${api.formatDate(p.taken_down_at)}`}{p.review_note && `. Admin's note: ${p.review_note}`}
              </p>
            </div>
          ))}
          {takenDown.length === 0 && <p className="text-slate-400 text-sm">None of your properties is taken down.</p>}
        </div>
      </section>

      <section className="mb-10">
        <h2 className="font-display font-bold text-slate-800 mb-3">Properties You Manage ({managed.length})</h2>
        <div className="grid sm:grid-cols-2 gap-4">
          {managed.map((p) => (
            <div key={p.property_id} className="bg-white border border-slate-200 rounded-xl p-4 flex justify-between items-center gap-3">
              <div>
                <Link to={`/property/${p.property_id}`} className="font-semibold text-slate-800 hover:underline">{api.propertyTitle(p)}</Link>
                <p className="text-xs text-slate-400">
                  Property #{p.property_id} · For {p.listing_type} · Posted {api.formatDate(p.created_at)} by {p.owner.name}
                </p>
              </div>
              <Badge status={p.status === "available" && p.review_status !== "live" ? p.review_status : p.status} />
            </div>
          ))}
          {managed.length === 0 && <p className="text-slate-400 text-sm">No properties assigned yet.</p>}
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

      <section className="mt-10">
        <h2 className="font-display font-bold text-slate-800 mb-3">Buyers Not Going Ahead ({rejected.length})</h2>
        <div className="space-y-3">
          {rejected.map((r) => (
            <div key={r.interest_id} className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap gap-x-6 gap-y-2 justify-between">
              <div>
                <p className="font-semibold text-slate-800">{r.contact_name || "Buyer"}</p>
                {r.contact_phone && <a href={`tel:${r.contact_phone}`} className="text-sm text-brand-700 hover:underline">{r.contact_phone}</a>}
                <p className="text-sm text-slate-500">{api.propertyTitle(r.property)}</p>
              </div>
              <div className="sm:text-right text-sm">
                <p className="font-medium text-slate-700">{r.close_reason || "No reason recorded"}</p>
                {r.closed_at && <p className="text-xs text-slate-400">{api.formatDate(r.closed_at)}</p>}
              </div>
            </div>
          ))}
          {rejected.length === 0 && <p className="text-slate-400 text-sm">Nobody so far.</p>}
        </div>
      </section>

      <MyReports />
    </div>
  );
}

function RejectForm({ name, onSave, onCancel }) {
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const other = reason === "Other";

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    const extra = note.trim();
    await onSave(other ? extra : [reason, extra].filter(Boolean).join(" — "));
    setSaving(false);
  };

  return (
    <form onSubmit={handleSubmit} className="w-full bg-rose-50 rounded-lg p-4 flex flex-wrap items-end gap-3 text-sm">
      <label className="text-slate-700">
        Why is {name} not going ahead?
        <select
          required
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className="mt-1 block w-60 rounded-lg border border-slate-300 bg-white px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-500"
        >
          <option value="">Choose a reason…</option>
          {REASONS.map((r) => <option key={r}>{r}</option>)}
        </select>
      </label>
      <label className="flex-1 min-w-52 text-slate-700">
        {other ? "Reason" : "Details (optional)"}
        <input
          required={other}
          pattern={other ? ".*\\S.*" : undefined}
          title="Type the reason"
          maxLength={240}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-500"
        />
      </label>
      <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg bg-rose-600 text-white font-semibold hover:bg-rose-700 disabled:opacity-60">Save</button>
      <button type="button" onClick={onCancel} className="px-3 py-2 text-slate-600 hover:text-slate-900">Cancel</button>
    </form>
  );
}
