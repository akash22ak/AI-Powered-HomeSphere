import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import * as api from "../api/client";
import { decisionText, reasonText } from "../reasons";

// What this person reported and what the admin replied. Buyers always see the section, others once they report something.
export default function MyReports({ always = false }) {
  const [reports, setReports] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    api.myReports()
      .then(({ data }) => setReports(data))
      .catch((err) => setError(api.errorMessage(err, "Could not load your reports.")));
  }, []);

  if (!always && !reports.length) return null;
  return (
    <section className="mt-10">
      <h2 className="font-display font-bold text-slate-800 mb-3">Your Reports ({reports.length})</h2>
      {error && <p className="text-sm text-rose-600 mb-3">{error}</p>}
      <div className="space-y-3">
        {reports.map((r) => (
          <div key={r.report_id} className="bg-white border border-slate-200 rounded-xl p-4 text-sm">
            <div className="flex flex-wrap justify-between gap-x-4 gap-y-1">
              {r.property.review_status === "live" ? (
                <Link to={`/property/${r.property.property_id}`} className="font-semibold text-slate-800 hover:underline">{api.propertyTitle(r.property)}</Link>
              ) : (
                <span className="font-semibold text-slate-800">{api.propertyTitle(r.property)}</span>
              )}
              <span className={`font-medium ${r.taken_down ? "text-rose-700" : r.resolved_at ? "text-emerald-700" : "text-amber-700"}`}>{decisionText(r)}</span>
            </div>
            <p className="mt-1 text-slate-600">
              You said: {reasonText(r.reason)}{r.details && ` — ${r.details}`}
              <span className="block text-xs text-slate-400">Reported {api.formatDate(r.created_at)}{r.resolved_at && ` · Answered ${api.formatDate(r.resolved_at)}`}</span>
            </p>
            {r.reply && <p className="mt-2 text-slate-700 bg-slate-50 rounded-lg px-3 py-2">Admin's reply: {r.reply}</p>}
          </div>
        ))}
        {!reports.length && !error && <p className="text-slate-400 text-sm">You haven't reported a listing.</p>}
      </div>
    </section>
  );
}
