import { Link } from "react-router-dom";
import { MapPin, BedDouble, Ruler } from "lucide-react";
import Badge from "./Badge";

function formatINR(n) {
  if (n === null || n === undefined) return "—";
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(n);
}

export default function PropertyCard({ property }) {
  const price =
    property.listing_type === "sale"
      ? property.sale_detail && `₹${formatINR(property.sale_detail.sale_price)}`
      : property.rental_detail && `₹${formatINR(property.rental_detail.monthly_rent)}/mo`;

  return (
    <Link
      to={`/property/${property.property_id}`}
      className="group block bg-white rounded-2xl border border-slate-200 overflow-hidden hover:shadow-lg hover:-translate-y-0.5 transition-all duration-200"
    >
      <div className="h-36 bg-gradient-to-br from-brand-400 to-brand-600 flex items-center justify-center relative">
        <span className="font-display text-white/90 text-lg font-bold tracking-wide">
          {property.city}
        </span>
        <div className="absolute top-3 right-3">
          <Badge status={property.status} />
        </div>
        <div className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-white/90 text-xs font-bold uppercase tracking-wide text-brand-700">
          {property.listing_type}
        </div>
      </div>

      <div className="p-4">
        <div className="flex items-baseline justify-between mb-1">
          <h3 className="font-display font-bold text-slate-800 text-lg">
            {price || "Price on request"}
          </h3>
        </div>

        <p className="flex items-center gap-1 text-sm text-slate-500 mb-3">
          <MapPin className="w-3.5 h-3.5 shrink-0" />
          {property.locality ? `${property.locality}, ` : ""}
          {property.city}
        </p>

        <div className="flex items-center gap-4 text-sm text-slate-600">
          <span className="flex items-center gap-1">
            <BedDouble className="w-4 h-4 text-brand-500" /> {property.bhk ?? "—"} BHK
          </span>
          <span className="flex items-center gap-1">
            <Ruler className="w-4 h-4 text-brand-500" /> {property.area_sqft ?? "—"} sqft
          </span>
        </div>
      </div>
    </Link>
  );
}
