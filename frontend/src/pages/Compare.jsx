import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Building2, Check, Minus, X } from "lucide-react";
import * as api from "../api/client";
import Badge from "../components/Badge";
import { MAX_COMPARE, rowsFor, winners } from "../compare";

const LABEL = "sticky left-0 z-10 bg-slate-50 w-28 sm:w-40 px-3 sm:px-4 py-3 text-left align-top font-medium text-slate-600";
const CELL = "px-3 sm:px-4 py-3 align-top text-slate-800";

// /compare?ids=3,8,12 so the comparison can be bookmarked or sent to family.
export default function Compare() {
  const [params, setParams] = useSearchParams();
  const wanted = params.get("ids") || "";
  const ids = [...new Set(wanted.split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, MAX_COMPARE);
  const key = ids.join(",");
  const [found, setFound] = useState({}); // id → listing, or null if it isn't on the site
  const [localities, setLocalities] = useState({});
  const [error, setError] = useState("");

  useEffect(() => {
    let stale = false;
    setError("");
    for (const id of key ? key.split(",") : []) {
      api.getProperty(id)
        .then(({ data }) => {
          if (stale) return;
          setFound((all) => ({ ...all, [id]: data }));
          if (data.locality) {
            api.getLocality(data.city, data.locality)
              .then((place) => !stale && setLocalities((all) => ({ ...all, [id]: place.data })))
              .catch(() => {}); // the rest of the comparison still helps
          }
        })
        .catch((err) => {
          if (stale) return;
          if (err.response?.status === 404) setFound((all) => ({ ...all, [id]: null }));
          else setError(api.errorMessage(err, "Could not load these homes. Please try again."));
        });
    }
    return () => {
      stale = true;
    };
  }, [key]);

  const homes = ids.map((id) => found[id]).filter(Boolean);
  const gone = ids.filter((id) => found[id] === null).length;
  const loading = !error && ids.some((id) => found[id] === undefined);
  const mixed = new Set(homes.map((p) => p.listing_type)).size > 1;
  const amenities = [...new Set(homes.flatMap((p) => p.amenities))].sort();
  const remove = (id) => setParams({ ids: homes.map((p) => p.property_id).filter((i) => i !== id).join(",") });

  if (loading) return <div className="max-w-6xl mx-auto px-6 py-16 text-slate-500">Loading…</div>;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10">
      <h1 className="font-display text-2xl font-bold text-slate-800">Compare homes</h1>
      <p className="mt-1 mb-6 text-slate-500">
        Side by side, going by what each seller has given. <Link to="/dashboard/buyer" className="font-medium text-brand-700 hover:underline">Pick from your shortlist</Link>
      </p>
      {error && <p role="alert" className="mb-4 text-sm text-rose-600">{error}</p>}
      {gone > 0 && <p className="mb-4 text-sm text-amber-800 bg-amber-50 rounded-lg px-4 py-3">{gone === 1 ? "One home is" : `${gone} homes are`} no longer on the site.</p>}

      {!error && (homes.length < 2 || mixed) ? (
        <p className="py-10 text-center text-slate-500">
          {mixed ? "A rent can't be compared with a sale price. Pick homes that are all for sale or all for rent." : "Pick at least two homes to compare."}
        </p>
      ) : homes.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
          <table className="w-full min-w-max sm:min-w-0 table-fixed text-sm">
            <thead>
              <tr>
                <td className={LABEL} />
                {homes.map((p) => (
                  <th key={p.property_id} scope="col" className={`${CELL} w-52 sm:w-auto text-left font-normal`}>
                    <div className="relative h-28 sm:h-36 rounded-lg overflow-hidden bg-slate-100 flex items-center justify-center">
                      {p.photos[0] ? <img src={api.photoUrl(p.photos[0])} alt="" className="w-full h-full object-cover" /> : <Building2 className="w-12 h-12 text-slate-300" strokeWidth={1.25} />}
                      <button
                        onClick={() => remove(p.property_id)}
                        aria-label={`Remove ${api.propertyTitle(p)}`}
                        className="absolute top-2 right-2 w-8 h-8 rounded-full bg-white/90 text-slate-600 flex items-center justify-center hover:bg-white"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <Link to={`/property/${p.property_id}`} className="mt-2 block font-semibold text-brand-700 hover:underline">{p.project_name || api.typeName(p)}</Link>
                    <span className="block text-slate-500">{[p.locality, p.city].filter(Boolean).join(", ")}</span>
                    {p.status !== "available" && <span className="mt-1 block"><Badge status={p.status} /></span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rowsFor(homes[0].listing_type === "rent", localities).map((row) => {
                const best = winners(row, homes);
                return (
                  <tr key={row.label} className="border-t border-slate-100">
                    <th scope="row" className={LABEL}>{row.label}</th>
                    {homes.map((p) => (
                      <td key={p.property_id} className={`${CELL} break-words`}>
                        {row.show(p) || <span className="text-slate-400">Not given</span>}
                        {best.includes(p) && <span className="ml-2 inline-block px-2 py-0.5 rounded-full bg-emerald-100 text-xs font-semibold text-emerald-700">{row.best}</span>}
                      </td>
                    ))}
                  </tr>
                );
              })}
              {amenities.map((name) => (
                <tr key={name} className="border-t border-slate-100">
                  <th scope="row" className={LABEL}>{name}</th>
                  {homes.map((p) => (
                    <td key={p.property_id} className={CELL}>
                      {p.amenities.includes(name)
                        ? <Check role="img" aria-label="Yes" className="w-5 h-5 text-emerald-600" />
                        : <Minus role="img" aria-label="Not listed" className="w-5 h-5 text-slate-300" />}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
