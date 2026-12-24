import { useEffect, useState } from "react";
import { Search as SearchIcon } from "lucide-react";
import * as api from "../api/client";
import PropertyCard from "../components/PropertyCard";

export default function Browse() {
  const [filters, setFilters] = useState({
    listing_type: "any", city: "", locality: "", bhk: "any", price_min: "", price_max: "",
  });
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const runSearch = async (currentFilters) => {
    setLoading(true);
    setError("");
    try {
      const { bhk, ...rest } = currentFilters;
      const { data } = await api.searchProperties({ ...rest, ...(bhk === "5+" ? { bhk_min: 5 } : { bhk }) });
      setResults(data);
    } catch (err) {
      setError(api.errorMessage(err, "Search failed — please try again."));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    runSearch(filters);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // run once on mount with the initial (empty) filters

  // Sale prices and monthly rents aren't comparable, so price needs Buy or Rent.
  const priceDisabled = filters.listing_type === "any";

  const handleListingType = (v) =>
    setFilters({ ...filters, listing_type: v, ...(v === "any" && { price_min: "", price_max: "" }) });

  const handleSubmit = (e) => {
    e.preventDefault();
    runSearch(filters); // uses the CURRENT filters state, not a stale one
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
        <Input label="City" value={filters.city} onChange={(v) => setFilters({ ...filters, city: v })} />
        <Input label="Locality" value={filters.locality} onChange={(v) => setFilters({ ...filters, locality: v })} />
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
