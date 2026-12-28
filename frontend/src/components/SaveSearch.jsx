import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { BellPlus, Check } from "lucide-react";
import * as api from "../api/client";
import { useAuth } from "../context/AuthContext";
import { toApi } from "../searches";

const BUTTON = "inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-brand-600 bg-white text-sm font-semibold text-brand-700 hover:bg-brand-50 disabled:opacity-60 transition";

// Saves the search on the page, so the buyer hears about new homes that fit it.
export default function SaveSearch({ filters }) {
  const { user } = useAuth();
  const { pathname, search } = useLocation();
  const [state, setState] = useState({ loading: false, done: false, error: "" });

  if (user && user.role !== "buyer") return null;
  if (!user) {
    return <Link to={`/login?next=${encodeURIComponent(pathname + search)}`} className={BUTTON}><BellPlus className="w-4 h-4" /> Get alerts for this search</Link>;
  }

  const handleSave = async () => {
    setState({ loading: true, done: false, error: "" });
    const { sort: _sort, like: _like, ...rest } = filters;
    try {
      await api.saveSearch(toApi(rest));
      setState({ loading: false, done: true, error: "" });
    } catch (err) {
      setState({ loading: false, done: false, error: api.errorMessage(err, "Could not save this search.") });
    }
  };

  if (state.done) {
    return (
      <p role="status" className="flex items-start gap-2 text-sm text-emerald-700">
        <Check className="w-4 h-4 mt-0.5 shrink-0" />
        <span>
          Saved. We'll tell you when a new home fits{filters.like && ` these filters (“${filters.like}” isn't one)`}.{" "}
          <Link to="/dashboard/buyer" className="font-medium underline">See your searches</Link>
        </span>
      </p>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" onClick={handleSave} disabled={state.loading} className={BUTTON}>
        <BellPlus className="w-4 h-4" /> {state.loading ? "Saving…" : "Get alerts for this search"}
      </button>
      {state.error && <p role="alert" className="text-sm text-rose-600">{state.error}</p>}
    </div>
  );
}
