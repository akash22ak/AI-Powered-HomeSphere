import { useState } from "react";
import { Link } from "react-router-dom";
import { Flag, Link2, MessageCircle } from "lucide-react";
import * as api from "../api/client";
import { useAuth } from "../context/AuthContext";
import { REASONS } from "../reasons";

export default function ShareReport({ property }) {
  const { user } = useAuth();
  const [copied, setCopied] = useState(false);
  const [report, setReport] = useState(null); // null until "Report" is clicked
  const [state, setState] = useState({ loading: false, done: false, error: "" });

  const id = property.property_id;
  const url = `${window.location.origin}/property/${id}`;
  const message = `${api.propertyTitle(property)}, ${api.shortPriceText(property)}\n${url}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("Copy this link:", url); // browsers block copying on sites without https
    }
  };

  const handleReport = async (e) => {
    e.preventDefault();
    setState({ loading: true, done: false, error: "" });
    try {
      await api.reportListing(id, report);
      setState({ loading: false, done: true, error: "" });
    } catch (err) {
      setState({ loading: false, done: false, error: api.errorMessage(err, "Could not send your report.") });
    }
  };

  const action = "flex items-center gap-1.5 hover:text-brand-700 hover:underline";
  return (
    <div className="pb-6">
      <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm font-medium text-slate-600">
        <a href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer" className={action}>
          <MessageCircle className="w-4 h-4" /> Share on WhatsApp
        </a>
        <button type="button" onClick={handleCopy} className={action}>
          <Link2 className="w-4 h-4" /> {copied ? "Link copied" : "Copy link"}
        </button>
        {user?.user_id !== property.owner_id && !report && (
          <button type="button" onClick={() => setReport({ reason: "sold", details: "" })} className={action}>
            <Flag className="w-4 h-4" /> Report this listing
          </button>
        )}
      </div>
      {report && (
        <div className="mt-4 max-w-md rounded-xl border border-slate-200 p-4 text-sm">
          {state.done ? (
            <p role="status" className="text-emerald-700">Thank you. We'll check this listing.</p>
          ) : !user ? (
            <p className="text-slate-600">
              Please <Link to={`/login?next=${encodeURIComponent(`/property/${id}`)}`} className="font-semibold text-brand-700 underline">log in</Link> to report a listing.
            </p>
          ) : (
            <form onSubmit={handleReport} className="space-y-3">
              <label className="block font-medium text-slate-600">
                What's wrong with this listing?
                <select value={report.reason} onChange={(e) => setReport({ ...report, reason: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal focus:outline-none focus:ring-2 focus:ring-brand-500">
                  {REASONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <label className="block font-medium text-slate-600">
                More details{report.reason !== "other" && " (optional)"}
                <textarea required={report.reason === "other"} maxLength={500} rows={2} value={report.details} onChange={(e) => setReport({ ...report, details: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal focus:outline-none focus:ring-2 focus:ring-brand-500" />
              </label>
              {state.error && <p role="alert" className="text-rose-600">{state.error}</p>}
              <div className="flex gap-3">
                <button type="submit" disabled={state.loading} className="px-4 py-2 rounded-lg bg-brand-600 text-white font-semibold hover:bg-brand-700 disabled:opacity-60 transition">Send Report</button>
                <button type="button" onClick={() => setReport(null)} className="px-3 py-2 text-slate-500 hover:text-slate-700">Cancel</button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
