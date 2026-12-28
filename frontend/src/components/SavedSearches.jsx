import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import * as api from "../api/client";
import { describeSearch, searchLink } from "../searches";

export default function SavedSearches() {
  const [searches, setSearches] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    api.savedSearches()
      .then(({ data }) => setSearches(data))
      .catch((err) => setError(api.errorMessage(err, "Could not load your saved searches.")));
  }, []);

  const handleRemove = async (id) => {
    setError("");
    try {
      await api.deleteSearch(id);
      setSearches((list) => list.filter((s) => s.search_id !== id));
    } catch (err) {
      setError(api.errorMessage(err, "Could not remove this search."));
    }
  };

  return (
    <section className="mb-10">
      <h2 className="font-display font-bold text-slate-800 mb-1">Your Saved Searches ({searches.length})</h2>
      <p className="text-sm text-slate-500 mb-3">When a new home fits one of these, we tell you in the bell and by email.</p>
      {error && <p role="alert" className="text-sm text-rose-600 mb-3">{error}</p>}
      <div className="space-y-3">
        {searches.map((s) => (
          <div key={s.search_id} className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <Link to={searchLink(s.filters)} className="font-medium text-slate-800 hover:underline">{describeSearch(s.filters)}</Link>
            <button onClick={() => handleRemove(s.search_id)} className="text-sm font-medium text-rose-600 hover:underline">Remove</button>
          </div>
        ))}
        {searches.length === 0 && !error && (
          <p className="text-slate-400 text-sm">None yet. Search in Browse, then choose “Get alerts for this search”.</p>
        )}
      </div>
    </section>
  );
}
