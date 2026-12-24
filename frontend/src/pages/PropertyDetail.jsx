import { useEffect, useState } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import { MapPin, BedDouble, Ruler, Calendar, CheckCircle2, PhoneCall } from "lucide-react";
import * as api from "../api/client";
import { useAuth } from "../context/AuthContext";
import Badge from "../components/Badge";

function formatINR(n) {
  if (n === null || n === undefined) return "—";
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(n);
}

export default function PropertyDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const [property, setProperty] = useState(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const [callForm, setCallForm] = useState(null); // null until "Request Call" is clicked
  const [callState, setCallState] = useState({ loading: false, done: false, error: "" });
  const isBuyer = user?.role === "buyer";

  useEffect(() => {
    api
      .getProperty(id)
      .then(({ data }) => setProperty(data))
      .finally(() => setLoading(false));
  }, [id]);

  // A buyer who already asked sees that instead of the button.
  useEffect(() => {
    if (!isBuyer) return;
    api
      .buyerInterests()
      .then(({ data }) => {
        if (data.some((i) => i.property_id === Number(id))) setCallState({ loading: false, done: true, error: "" });
      })
      .catch(() => {}); // the server still refuses duplicates
  }, [id, isBuyer]);

  const handleRequestClick = () => {
    if (!user) {
      navigate(`/login?next=${encodeURIComponent(`/property/${id}`)}`);
      return;
    }
    setCallForm({ name: user.name || "", phone: user.phone || "" });
  };

  const handleCallSubmit = async (e) => {
    e.preventDefault();
    setCallState({ loading: true, done: false, error: "" });
    try {
      await api.requestCall(id, callForm);
      setCallState({ loading: false, done: true, error: "" });
    } catch (err) {
      setCallState({ loading: false, done: false, error: api.errorMessage(err, "Could not request the call.") });
    }
  };

  if (loading) return <div className="max-w-4xl mx-auto px-6 py-16 text-slate-500">Loading…</div>;
  if (!property) return <div className="max-w-4xl mx-auto px-6 py-16 text-slate-500">Property not found.</div>;

  const price =
    property.listing_type === "sale"
      ? property.sale_detail && `₹${formatINR(property.sale_detail.sale_price)}`
      : property.rental_detail && `₹${formatINR(property.rental_detail.monthly_rent)}/mo`;

  return (
    <div className="max-w-4xl mx-auto px-6 py-10">
      <Link to="/browse" className="text-sm text-brand-600 hover:underline mb-4 inline-block">
        ← Back to results
      </Link>

      <div className="h-56 rounded-2xl bg-gradient-to-br from-brand-400 to-brand-600 flex items-center justify-center mb-6 relative">
        <span className="font-display text-white text-3xl font-extrabold">{property.city}</span>
        <div className="absolute top-4 right-4"><Badge status={property.status} /></div>
      </div>

      <div className="flex items-start justify-between mb-2 flex-wrap gap-2">
        <h1 className="font-display text-3xl font-bold text-slate-800">{price || "Price on request"}</h1>
        <span className="px-3 py-1 rounded-full bg-brand-100 text-brand-700 text-xs font-bold uppercase tracking-wide self-center">
          For {property.listing_type === "sale" ? "Sale" : "Rent"}
        </span>
      </div>

      <p className="flex items-center gap-1.5 text-slate-500 mb-6">
        <MapPin className="w-4 h-4" />
        {property.locality ? `${property.locality}, ` : ""}{property.city}
        {property.address ? ` — ${property.address}` : ""}
      </p>

      <div className="grid grid-cols-3 gap-4 mb-8">
        <Stat icon={<BedDouble className="w-5 h-5" />} label="BHK" value={property.bhk ?? "—"} />
        <Stat icon={<Ruler className="w-5 h-5" />} label="Area" value={`${property.area_sqft ?? "—"} sqft`} />
        <Stat icon={<Calendar className="w-5 h-5" />} label="Type" value={property.property_type || "—"} />
      </div>

      {property.listing_type === "sale" && property.sale_detail && (
        <div className="mb-8 text-sm text-slate-600 grid sm:grid-cols-3 gap-3">
          <DetailRow label="Price / sqft" value={property.sale_detail.price_per_sqft ? `₹${formatINR(property.sale_detail.price_per_sqft)}` : "—"} />
          <DetailRow label="Year built" value={property.sale_detail.year_of_construction || "—"} />
        </div>
      )}
      {property.listing_type === "rent" && property.rental_detail && (
        <div className="mb-8 text-sm text-slate-600 grid sm:grid-cols-3 gap-3">
          <DetailRow label="Deposit" value={property.rental_detail.security_deposit ? `₹${formatINR(property.rental_detail.security_deposit)}` : "—"} />
          <DetailRow label="Furnishing" value={property.rental_detail.furnishing_status || "—"} />
        </div>
      )}

      <div className="mb-8">
        <h2 className="font-display font-bold text-slate-800 mb-2">Description</h2>
        <p className="text-slate-600 leading-relaxed">{property.description || "No description provided."}</p>
      </div>

      {property.status === "available" && (!user || isBuyer) && (
        <div>
          {callState.done ? (
            <p className="flex items-center gap-2 text-emerald-700 bg-emerald-50 rounded-lg px-4 py-3 font-medium">
              <CheckCircle2 className="w-5 h-5" /> Call requested — the agent for this property will phone you.
            </p>
          ) : callForm ? (
            <form onSubmit={handleCallSubmit} className="max-w-md bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
              <h2 className="font-bold text-slate-800">Who should the agent call?</h2>
              <CallField label="Name" autoComplete="name" maxLength={120} value={callForm.name} onChange={(v) => setCallForm({ ...callForm, name: v })} />
              <CallField label="Contact number" type="tel" autoComplete="tel" value={callForm.phone} onChange={(v) => setCallForm({ ...callForm, phone: v })} />
              {callState.error && <p className="text-rose-600 text-sm">{callState.error}</p>}
              <div className="flex gap-3">
                <button
                  type="submit"
                  disabled={callState.loading}
                  className="px-5 py-2.5 rounded-lg bg-brand-600 text-white font-semibold hover:bg-brand-700 disabled:opacity-60 transition"
                >
                  {callState.loading ? "Sending…" : "Confirm Request"}
                </button>
                <button type="button" onClick={() => setCallForm(null)} className="px-4 py-2.5 rounded-lg text-slate-600 hover:bg-slate-100 transition">
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <button
              onClick={handleRequestClick}
              className="flex items-center gap-2 px-6 py-3 rounded-xl bg-brand-600 text-white font-semibold hover:bg-brand-700 transition"
            >
              <PhoneCall className="w-5 h-5" /> Request Call
            </button>
          )}
        </div>
      )}
      {property.status === "available" && user && !isBuyer && (
        <p className="text-sm text-slate-500">Log in with a buyer account to request a call.</p>
      )}
    </div>
  );
}

function CallField({ label, value, onChange, ...input }) {
  return (
    <label className="block text-sm font-medium text-slate-600">
      {label}
      <input
        {...input}
        required
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal focus:outline-none focus:ring-2 focus:ring-brand-500"
      />
    </label>
  );
}

function Stat({ icon, label, value }) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4 text-center">
      <div className="flex justify-center text-brand-600 mb-1">{icon}</div>
      <div className="font-semibold text-slate-800 capitalize">{value}</div>
      <div className="text-xs text-slate-400">{label}</div>
    </div>
  );
}

function DetailRow({ label, value }) {
  return (
    <div className="bg-slate-50 rounded-lg px-3 py-2">
      <div className="text-xs text-slate-400">{label}</div>
      <div className="font-medium text-slate-700">{value}</div>
    </div>
  );
}
