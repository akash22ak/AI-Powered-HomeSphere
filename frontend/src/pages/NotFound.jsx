import { Link } from "react-router-dom";

export default function NotFound() {
  return (
    <div className="max-w-md mx-auto px-6 py-24 text-center">
      <h1 className="font-display text-2xl font-bold text-slate-800">Page not found</h1>
      <p className="mt-2 text-slate-500">There is nothing at this address. It may be mistyped, or the page has moved.</p>
      <div className="mt-6 flex justify-center gap-3">
        <Link to="/" className="px-4 py-2 rounded-lg bg-brand-600 text-white font-semibold hover:bg-brand-700 transition">Go to the home page</Link>
        <Link to="/browse" className="px-4 py-2 rounded-lg border border-slate-300 bg-white font-medium text-slate-700 hover:bg-slate-50 transition">Browse properties</Link>
      </div>
    </div>
  );
}
