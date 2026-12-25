import { useState } from "react";
import { TrendingUp } from "lucide-react";
import * as api from "../api/client";

// `home` is what the price depends on; a result is hidden once any of it changes.
export default function PriceGuide({ home, onUse }) {
  const [result, setResult] = useState(null);
  const [state, setState] = useState({ loading: false, error: "" });
  const key = JSON.stringify(home);
  const guide = result?.key === key ? result.data : null;
  const ready = home.city && home.area_sqft > 0;
  const perMonth = home.listing_type === "rent" ? "/mo" : "";

  const handleCheck = async () => {
    setState({ loading: true, error: "" });
    try {
      const { data } = await api.priceGuidance(home);
      setResult({ key, data });
      setState({ loading: false, error: "" });
      // The range shows at once. A better-worded explanation replaces the plain one when it's ready.
      if (data.low != null && (await api.aiEnabled())) {
        api
          .priceGuidance({ ...home, explain: true })
          .then(({ data: worded }) => setResult((current) => (current?.key === key ? { key, data: worded } : current)))
          .catch(() => {});
      }
    } catch (err) {
      setState({ loading: false, error: api.errorMessage(err, "Could not check similar prices.") });
    }
  };

  return (
    <div>
      <button
        type="button"
        onClick={handleCheck}
        disabled={!ready || state.loading}
        className="flex items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline disabled:text-slate-400 disabled:no-underline"
      >
        <TrendingUp className="w-4 h-4" /> {state.loading ? "Checking similar listings…" : "What are similar homes asking?"}
      </button>
      {!ready && <p className="mt-1 text-xs text-slate-400">Fill in the city and area first.</p>}
      {state.error && <p role="alert" className="mt-1 text-sm text-rose-600">{state.error}</p>}
      {guide && (
        <div className="mt-3 rounded-lg bg-brand-50 border border-brand-200 p-4 text-sm" aria-live="polite">
          {guide.low == null ? (
            <p className="text-slate-600">
              There aren't enough similar listings here yet to suggest a price
              {guide.count > 0 && ` (only ${guide.count} found)`}.
            </p>
          ) : (
            <>
              <p className="text-lg font-bold text-slate-900">{api.priceRange(guide.low, guide.high)}{perMonth}</p>
              <p className="mt-1 text-slate-600">{guide.explanation}</p>
              <p className="mt-1 text-xs text-slate-500">These are asking prices on HomeSphere, not a valuation.</p>
              <button type="button" onClick={() => onUse(guide.mid)} className="mt-2 font-semibold text-brand-700 hover:underline">
                Use the middle price, {api.shortPrice(guide.mid)}{perMonth}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
