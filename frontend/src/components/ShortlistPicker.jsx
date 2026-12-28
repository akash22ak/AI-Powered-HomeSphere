import { useState } from "react";
import { Link } from "react-router-dom";
import { Scale } from "lucide-react";
import PropertyCard from "./PropertyCard";
import { MAX_COMPARE } from "../compare";

// The buyer's shortlist, with a tick on each home to compare a few side by side.
export default function ShortlistPicker({ properties }) {
  const [ticked, setTicked] = useState([]);
  const picked = properties.filter((p) => ticked.includes(p.property_id)); // one whose heart was removed drops out
  const type = picked[0]?.listing_type;

  const why = (p) => {
    if (picked.includes(p)) return "";
    if (picked.length >= MAX_COMPARE) return `Up to ${MAX_COMPARE} at a time`;
    return type && p.listing_type !== type ? "A rent can't be compared with a sale price" : "";
  };
  const toggle = (id) => {
    const ids = picked.map((p) => p.property_id);
    setTicked(ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id]);
  };

  return (
    <>
      {properties.length > 1 && <p className="text-sm text-slate-500 mb-3">Tick two or three homes to compare them side by side.</p>}
      <div className="grid sm:grid-cols-2 gap-5">
        {properties.map((p) => (
          <div key={p.property_id}>
            <PropertyCard property={p} />
            {properties.length > 1 && (
              <label className={`mt-2 flex items-center gap-2 text-sm ${why(p) ? "text-slate-400" : "text-slate-700"}`}>
                <input
                  type="checkbox"
                  checked={picked.includes(p)}
                  disabled={Boolean(why(p))}
                  onChange={() => toggle(p.property_id)}
                  className="w-4 h-4 accent-brand-600"
                />
                Compare{why(p) && ` (${why(p)})`}
              </label>
            )}
          </div>
        ))}
      </div>
      {picked.length > 0 && (
        <div className="sticky bottom-4 z-20 mt-5 flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-300 rounded-xl shadow-lg px-4 py-3">
          <p className="text-sm font-medium text-slate-700">{picked.length === 1 ? "1 home picked. Tick one more." : `${picked.length} homes picked`}</p>
          <div className="flex items-center gap-4">
            <button onClick={() => setTicked([])} className="text-sm font-medium text-slate-500 hover:underline">Clear</button>
            {picked.length > 1 && (
              <Link to={`/compare?ids=${picked.map((p) => p.property_id).join(",")}`} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-brand-600 text-white font-semibold hover:bg-brand-700 transition">
                <Scale className="w-4 h-4" /> Compare
              </Link>
            )}
          </div>
        </div>
      )}
    </>
  );
}
