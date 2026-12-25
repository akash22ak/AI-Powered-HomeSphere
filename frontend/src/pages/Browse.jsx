import { useEffect, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { Search as SearchIcon } from "lucide-react";
import * as api from "../api/client";
import { smartSearch } from "../api/smartSearch";
import PropertyCard from "../components/PropertyCard";

const PAGE_SIZE = 12;
const EMPTY = { listing_type: "any", property_type: "any", q: "", bhk: "any", price_min: "", price_max: "", sort: "newest", like: "" };

const fromParams = (params) =>
  Object.fromEntries(Object.entries(EMPTY).map(([key, fallback]) => [key, params.get(key) ?? fallback]));

export default function Browse() {
  // The URL holds the active search, so links from other pages and Back both work.
  const [searchParams, setSearchParams] = useSearchParams();
  const asked = useLocation().state; // set when a sentence was turned into filters
  const [filters, setFilters] = useState(() => fromParams(searchParams));
  const [results, setResults] = useState({ items: [], total: 0 });
  const like = searchParams.get("like");
  const page = Math.max(1, Number.parseInt(searchParams.get("page"), 10) || 1);
  const pages = Math.max(1, Math.ceil(results.total / PAGE_SIZE));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false); // working out what a typed search means

  useEffect(() => {
    const current = fromParams(searchParams);
    let stale = false; // a newer search has started
    setFilters(current);
    setLoading(true);
    setError("");
    const { bhk, ...rest } = current;
    api
      .searchProperties({ ...rest, page, page_size: PAGE_SIZE, ...(bhk.endsWith("+") ? { bhk_min: Number.parseInt(bhk, 10) } : { bhk }) })
      .then(({ data }) => !stale && setResults(data))
      .catch((err) => !stale && setError(api.errorMessage(err, "Search failed — please try again.")))
      .finally(() => !stale && setLoading(false));
    return () => {
      stale = true;
    };
  }, [searchParams, page]);

  // Sale prices and monthly rents aren't comparable, so price needs Buy or Rent.
  const priceDisabled = filters.listing_type === "any";

  const handleListingType = (v) =>
    setFilters({ ...filters, listing_type: v, ...(v === "any" && { price_min: "", price_max: "", sort: filters.sort.startsWith("price") ? "newest" : filters.sort }) });

  // A new search starts again from page 1.
  const search = (next, state) =>
    setSearchParams(Object.fromEntries(Object.entries(next).filter(([key, v]) => v !== EMPTY[key])), { state });

  const goToPage = (n) => {
    const params = new URLSearchParams(searchParams);
    params.set("page", n);
    setSearchParams(params);
    window.scrollTo(0, 0);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (filters.q.trim() === fromParams(searchParams).q) return search(filters);
    setReading(true);
    const { filters: next, state } = await smartSearch(filters.q, filters);
    setReading(false);
    search(next, state);
  };

  return (
    <div className="max-w-6xl mx-auto px-6 py-10">
      <h1 className="font-display text-2xl font-bold text-slate-800 mb-6">Browse Properties</h1>

      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-2xl p-5 mb-8 grid sm:grid-cols-3 lg:grid-cols-5 gap-3"
      >
        <div className="sm:col-span-3 lg:col-span-5">
          <Input
            label="Search"
            maxLength={300}
            placeholder='A city, a locality, or a sentence like "2 BHK in Pune under 50k"'
            value={filters.q}
            onChange={(v) => setFilters({ ...filters, q: v })}
          />
          {asked?.asked && (
            <p className="mt-2 text-sm text-slate-600">
              Filters set from “{asked.asked}”.{asked.note && ` ${asked.note}`} Change any of them below.
            </p>
          )}
        </div>
        <Select
          label="Looking to"
          value={filters.listing_type}
          onChange={handleListingType}
          options={[["any", "Any"], ["sale", "Buy"], ["rent", "Rent"]]}
        />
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
          options={[["any", "Any"], ["1", "1"], ["2", "2"], ["3", "3"], ["4", "4"], ["2+", "2+"], ["3+", "3+"], ["4+", "4+"], ["5+", "5+"]]}
        />
        <Input label="Min Price" type="number" disabled={priceDisabled} value={filters.price_min} onChange={(v) => setFilters({ ...filters, price_min: v })} />
        <Input label="Max Price" type="number" disabled={priceDisabled} value={filters.price_max} onChange={(v) => setFilters({ ...filters, price_max: v })} />

        <button
          type="submit"
          disabled={reading}
          className="sm:col-span-3 lg:col-span-5 flex items-center justify-center gap-2 mt-1 py-2.5 rounded-lg bg-brand-600 text-white font-semibold hover:bg-brand-700 disabled:opacity-60 transition"
        >
          <SearchIcon className="w-4 h-4" /> {reading ? "Searching…" : "Search"}
        </button>
      </form>

      {loading && <p className="text-slate-500">Loading properties…</p>}
      {error && <p className="text-rose-600">{error}</p>}

      {!loading && !error && (
        <>
          {like && (
            <p className="mb-4 text-sm text-slate-600">
              {results.matched
                ? `Homes that best fit “${like}” come first, going by what each listing says. Check it with the agent.`
                : `“${like}” has no filter, so it isn't part of these results.`}{" "}
              <button
                type="button"
                onClick={() => search({ ...fromParams(searchParams), like: "", sort: searchParams.get("sort") === "match" ? "newest" : filters.sort })}
                className="font-medium text-brand-700 hover:underline"
              >
                Remove
              </button>
            </p>
          )}
          <div className="flex items-center justify-between gap-3 mb-4">
            <p className="text-sm text-slate-500">{results.total} result(s)</p>
            <label className="text-sm text-slate-500">
              Sort by{" "}
              <select
                value={filters.sort}
                onChange={(e) => search({ ...fromParams(searchParams), sort: e.target.value })}
                className="ml-1 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500"
              >
                {like && <option value="match">Best match</option>}
                <option value="newest">Newest</option>
                <option value="area">Largest area</option>
                {searchParams.get("listing_type") && (
                  <>
                    <option value="price_low">Price: low to high</option>
                    <option value="price_high">Price: high to low</option>
                  </>
                )}
              </select>
            </label>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {results.items.map((p) => (
              <PropertyCard key={p.property_id} property={p} />
            ))}
          </div>
          {results.items.length === 0 && (
            <div className="text-center py-16 text-slate-400">No properties match those filters yet.</div>
          )}
          {pages > 1 && (
            <div className="flex items-center justify-center gap-4 mt-8 text-sm">
              <PageButton disabled={page <= 1} onClick={() => goToPage(Math.min(page - 1, pages))}>Previous</PageButton>
              <span className="text-slate-500">Page {page} of {pages}</span>
              <PageButton disabled={page >= pages} onClick={() => goToPage(page + 1)}>Next</PageButton>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function PageButton(props) {
  return (
    <button
      type="button"
      {...props}
      className="px-4 py-2 rounded-lg border border-slate-300 bg-white font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition"
    />
  );
}

function Input({ label, type = "text", value, onChange, disabled, placeholder, maxLength }) {
  return (
    <label className="text-sm">
      <span className="block text-slate-500 mb-1">{label}</span>
      <input
        type={type}
        value={value}
        disabled={disabled}
        maxLength={maxLength}
        placeholder={disabled ? "Pick Buy or Rent" : placeholder}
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
