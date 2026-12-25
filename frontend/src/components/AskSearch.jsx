import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Sparkles } from "lucide-react";
import * as api from "../api/client";

// { city: "Pune", bhk: 2, ... } → the /browse filters, so the result can be edited like any other search.
const toBrowse = (f) => {
  const params = new URLSearchParams();
  const q = [f.locality, f.city].filter(Boolean).join(", ");
  if (q) params.set("q", q);
  for (const key of ["listing_type", "property_type", "price_min", "price_max", "sort"]) {
    if (f[key]) params.set(key, f[key]);
  }
  if (f.bhk >= 5) params.set("bhk", "5+");
  else if (f.bhk >= 1 && !(f.bhk === 1 && f.bhk_or_more)) params.set("bhk", `${f.bhk}${f.bhk_or_more ? "+" : ""}`);
  // Wishes have no filter; they decide the order instead, unless another order was asked for.
  if (f.wishes.length) {
    params.set("like", f.wishes.join(", "));
    if (!f.sort) params.set("sort", "match");
  }
  return params;
};

// Search in everyday words. Not shown at all when Ollama isn't running.
export default function AskSearch({ className = "" }) {
  const navigate = useNavigate();
  const [enabled, setEnabled] = useState(false);
  const [text, setText] = useState("");
  const [state, setState] = useState({ loading: false, error: "" });

  useEffect(() => {
    api.aiEnabled().then(setEnabled);
  }, []);

  if (!enabled) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setState({ loading: true, error: "" });
    try {
      const { data } = await api.askSearch(text);
      const params = toBrowse(data);
      setState({
        loading: false,
        error: params.size ? "" : "I couldn't find a place, size or budget in that. Try “2 BHK for rent in Pune under 30k”.",
      });
      if (params.size) navigate(`/browse?${params}`, { state: { asked: text, note: data.note } });
    } catch (err) {
      setState({ loading: false, error: `${api.errorMessage(err, "That didn't work.")} You can still use the normal search.` });
    }
  };

  return (
    <form onSubmit={handleSubmit} className={className}>
      <div className="flex flex-col sm:flex-row gap-3 rounded-xl bg-brand-50 border border-brand-200 p-2">
        <label className="flex-1 flex items-center gap-3 px-3">
          <Sparkles className="w-5 h-5 text-brand-600 shrink-0" />
          <input
            aria-label="Describe the home you want"
            required
            maxLength={300}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder='Or just say it: "2 BHK for rent in Pune under 30k"'
            className="w-full py-2 bg-transparent focus:outline-none"
          />
        </label>
        <button type="submit" disabled={state.loading} className="px-5 py-2 rounded-lg bg-white border border-brand-600 text-brand-700 font-semibold hover:bg-brand-100 disabled:opacity-60 transition">
          {state.loading ? "Thinking…" : "Ask"}
        </button>
      </div>
      {state.error && <p role="alert" className="mt-2 text-sm text-rose-600">{state.error}</p>}
    </form>
  );
}
