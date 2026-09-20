import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { MapPin, BedDouble, Ruler, Calendar, CheckCircle2 } from "lucide-react";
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
  const [interestState, setInterestState] = useState({ loading: false, done: false, error: "" });

  useEffect(() => {
    api
      .getProperty(id)
      .then(({ data }) => setProperty(data))
      .finally(() => setLoading(false));
  }, [id]);

  const handleInterest = async () => {
    setInterestState({ loading: true, done: false, error: "" });
    try {
      await api.expressInterest(id);
      setInterestState({ loading: false, done: true, error: "" });
    } catch (err) {
      setInterestState({ loading: false, done: false, error: err.response?.data?.detail || "Could not record interest." });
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

      {user?.role === "buyer" && property.status === "available" && (
        <div>
          {interestState.done ? (
            <p className="flex items-center gap-2 text-emerald-700 bg-emerald-50 rounded-lg px-4 py-3 font-medium">
              <CheckCircle2 className="w-5 h-5" /> Interest recorded — an agent will reach out to you.
            </p>
          ) : (
            <button
              onClick={handleInterest}
              disabled={interestState.loading}
              className="px-6 py-3 rounded-xl bg-brand-600 text-white font-semibold hover:bg-brand-700 disabled:opacity-60 transition"
            >
              {interestState.loading ? "Submitting…" : "Express Interest"}
            </button>
          )}
          {interestState.error && <p className="text-rose-600 mt-2 text-sm">{interestState.error}</p>}
        </div>
      )}
      {!user && (
        <p className="text-sm text-slate-500">
          <Link to="/login" className="text-brand-600 font-medium hover:underline">Log in as a buyer</Link> to express interest.
        </p>
      )}
    </div>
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
