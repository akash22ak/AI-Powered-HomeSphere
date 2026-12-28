const STYLES = {
  available: "bg-emerald-100 text-emerald-700",
  held: "bg-amber-100 text-amber-700",
  sold: "bg-slate-200 text-slate-600",
  rented: "bg-slate-200 text-slate-600",
  live: "bg-emerald-100 text-emerald-700",
  withdrawn: "bg-slate-200 text-slate-600",
  taken_down: "bg-rose-100 text-rose-700",
  expired: "bg-amber-100 text-amber-700",
  pending: "bg-amber-100 text-amber-700",
  contacted: "bg-sky-100 text-sky-700",
  closed: "bg-emerald-100 text-emerald-700",
  rejected: "bg-rose-100 text-rose-700",
};

export default function Badge({ status }) {
  const cls = STYLES[status] || "bg-slate-100 text-slate-600";
  return (
    <span className={`inline-block px-2.5 py-1 rounded-full text-xs font-semibold capitalize whitespace-nowrap ${cls}`}>
      {status === "expired" ? "hidden" : status.replaceAll("_", " ")}
    </span>
  );
}
