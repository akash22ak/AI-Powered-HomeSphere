import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Search as SearchIcon } from "lucide-react";
import * as api from "../api/client";
import PropertyCard from "../components/PropertyCard";

const EMPTY = { listing_type: "any", property_type: "any", q: "", bhk: "any", price_min: "", price_max: "" };

const fromParams = (params) =>
  Object.fromEntries(Object.entries(EMPTY).map(([key, fallback]) => [key, params.get(key) ?? fallback]));

export default function Browse() {
  // The URL holds the active search, so links from other pages and Back both work.
  const [searchParams, setSearchParams] = useSearchParams();
  const [filters, setFilters] = useState(() => fromParams(searchParams));
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const current = fromParams(searchParams);
    let stale = false; // a newer search has started
    setFilters(current);
    setLoading(true);
    setError("");
    const { bhk, ...rest } = current;
    api
      .searchProperties({ ...rest, ...(bhk === "5+" ? { bhk_min: 5 } : { bhk }) })
      .then(({ data }) => !stale && setResults(data))
      .catch((err) => !stale && setError(api.errorMessage(err, "Search failed — please try again.")))
      .finally(() => !stale && setLoading(false));
    return () => {
      stale = true;
    };
  }, [searchParams]);

  // Sale prices and monthly rents aren't comparable, so price needs Buy or Rent.
  const priceDisabled = filters.listing_type === "any";

  const handleListingType = (v) =>
    setFilters({ ...filters, listing_type: v, ...(v === "any" && { price_min: "", price_max: "" }) });

  const handleSubmit = (e) => {
    e.preventDefault();
    setSearchParams(Object.fromEntries(Object.entries(filters).filter(([key, v]) => v !== EMPTY[key])));
  };

  return (
    <div className="max-w-6xl mx-auto px-6 py-10">
      <h1 className="font-display text-2xl font-bold text-slate-800 mb-6">Browse Properties</h1>

      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-2xl p-5 mb-8 grid sm:grid-cols-3 lg:grid-cols-6 gap-3"
      >
        <Select
          label="Looking to"
          value={filters.listing_type}
          onChange={handleListingType}
          options={[["any", "Any"], ["sale", "Buy"], ["rent", "Rent"]]}
        />
        <Input label="City or locality" value={filters.q} onChange={(v) => setFilters({ ...filters, q: v })} />
        <Select
          label="Property type"
          value={filters.property_type}
          onChange={(v) => setFilters({ ...filters, property_type: v })}
          options={[["any", "Any"], ["apartment", "Apartment"], ["villa", "Villa"], ["independent_house", "Independent House"], ["plot", "Plot"]]}
        />
        <Select
          label="BHK"
          value={filters.bhk}
          onChange={(v) => setFilters({ ...filters, bhk: v })}
          options={[["any", "Any"], ["1", "1"], ["2", "2"], ["3", "3"], ["4", "4"], ["5+", "5+"]]}
        />
        <Input label="Min Price" type="number" disabled={priceDisabled} value={filters.price_min} onChange={(v) => setFilters({ ...filters, price_min: v })} />
        <Input label="Max Price" type="number" disabled={priceDisabled} value={filters.price_max} onChange={(v) => setFilters({ ...filters, price_max: v })} />

        <button
          type="submit"
          className="sm:col-span-3 lg:col-span-6 flex items-center justify-center gap-2 mt-1 py-2.5 rounded-lg bg-brand-600 text-white font-semibold hover:bg-brand-700 transition"
        >
          <SearchIcon className="w-4 h-4" /> Search
        </button>
      </form>

      {loading && <p className="text-slate-500">Loading properties…</p>}
      {error && <p className="text-rose-600">{error}</p>}

      {!loading && !error && (
        <>
          <p className="text-sm text-slate-500 mb-4">{results.length} result(s)</p>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {results.map((p) => (
              <PropertyCard key={p.property_id} property={p} />
            ))}
          </div>
          {results.length === 0 && (
            <div className="text-center py-16 text-slate-400">No properties match those filters yet.</div>
          )}
        </>
      )}
    </div>
  );
}

function Input({ label, type = "text", value, onChange, disabled }) {
  return (
    <label className="text-sm">
      <span className="block text-slate-500 mb-1">{label}</span>
      <input
        type={type}
        value={value}
        disabled={disabled}
        placeholder={disabled ? "Pick Buy or Rent" : undefined}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-lg border border-slate-300 px-3 py-2 disabled:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-brand-500"
      />
    </label>
  );
}

function Select({ label, value, onChange, options }) {
  return (
    <label className="text-sm">
      <span className="block text-slate-500 mb-1">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-lg border border-slate-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-500"
      >
        {options.map(([v, l]) => (
          <option key={v} value={v}>{l}</option>
        ))}
      </select>
    </label>
  );
}
