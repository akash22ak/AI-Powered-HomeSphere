import { Link } from "react-router-dom";
import { Building2, Heart } from "lucide-react";
import * as api from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useShortlist } from "../context/ShortlistContext";
import Badge from "./Badge";

export default function PropertyCard({ property }) {
  const { user } = useAuth();
  const { ids, toggle, canShortlist } = useShortlist();
  const saved = ids.has(property.property_id);
  const cover = property.photos[0];
  const page = `/property/${property.property_id}`;
  const enquire = `${page}?call=1`;
  const available = property.status === "available";

  return (
    <div className="group relative flex flex-col bg-white rounded-lg shadow-md overflow-hidden hover:shadow-xl transition-shadow">
      <div className="relative h-44 bg-slate-100 flex items-center justify-center">
        {cover ? (
          <img src={api.photoUrl(cover)} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover" />
        ) : (
          <Building2 className="w-16 h-16 text-slate-300" strokeWidth={1.25} />
        )}
        {canShortlist && (
          <button
            type="button"
            aria-label={saved ? "Remove from shortlist" : "Add to shortlist"}
            aria-pressed={saved}
            onClick={() => toggle(property.property_id)}
            className="absolute z-10 top-2 left-2 w-9 h-9 rounded-full bg-black/30 flex items-center justify-center hover:bg-black/50 transition"
          >
            <Heart className={`w-5 h-5 ${saved ? "fill-rose-500 text-rose-500" : "text-white"}`} />
          </button>
        )}
        <div className="absolute top-2.5 right-2.5 flex gap-1.5">
          {!available && <Badge status={property.status} />}
          <span className="px-2 py-1 rounded bg-white/90 text-xs font-bold uppercase text-brand-700">{property.listing_type}</span>
        </div>
        <p className="absolute inset-x-0 bottom-0 px-3 py-1 bg-black/65 text-white text-xs font-semibold truncate">
          {property.posted_by} (Owner) {api.formatDate(property.created_at)}
        </p>
      </div>

      <div className="p-3.5 flex-1">
        <h3 className="font-bold text-brand-700">
          {/* The link covers the whole card; the heart and Enquire Now sit above it. */}
          <Link to={page} className="after:absolute after:inset-0">
            {api.shortPriceText(property)}
            {property.property_type !== "plot" && property.bhk && `, ${property.bhk} BHK`}
          </Link>
        </h3>
        <p className="mt-1 text-sm font-semibold text-slate-800 truncate">{property.project_name || api.typeName(property)}</p>
        <p className="text-xs text-slate-500 truncate">{[property.locality, property.city].filter(Boolean).join(", ")}</p>
        <p className="mt-1.5 text-xs text-slate-500">
          {[property.area_sqft && `${property.area_sqft} sqft`, property.project_name && api.typeName(property)].filter(Boolean).join(" · ")}
        </p>
      </div>

      {available && canShortlist && (
        <div className="px-3.5 py-3 border-t border-slate-200">
          <Link
            to={user ? enquire : `/login?next=${encodeURIComponent(enquire)}`}
            className="relative z-10 text-sm font-bold text-teal-600 hover:underline"
          >
            Enquire Now
          </Link>
        </div>
      )}
    </div>
  );
}
