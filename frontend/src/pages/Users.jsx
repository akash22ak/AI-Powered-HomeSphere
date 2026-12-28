import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import * as api from "../api/client";

// For the admin: find a buyer or seller, and block or unblock them.
export default function Users() {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") || "";
  const blocked = params.has("blocked");
  const [text, setText] = useState(q);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState({ done: "", error: "" });

  useEffect(() => {
    let stale = false;
    setText(q);
    setLoading(true);
    api.adminUsers(q, blocked)
      .then(({ data }) => !stale && setUsers(data))
      .catch((err) => !stale && setMessage({ done: "", error: api.errorMessage(err, "Could not load the users.") }))
      .finally(() => !stale && setLoading(false));
    return () => {
      stale = true;
    };
  }, [q, blocked]);

  const show = (nextQ, onlyBlocked) => {
    setMessage({ done: "", error: "" });
    setParams({ ...(nextQ.trim() && { q: nextQ.trim() }), ...(onlyBlocked && { blocked: "1" }) });
  };

  const save = async (action, done) => {
    setMessage({ done: "", error: "" });
    try {
      const { data } = await action();
      setUsers((list) => list.map((u) => (u.user_id === data.user_id ? data : u)));
      setMessage({ done, error: "" });
    } catch (err) {
      setMessage({ done: "", error: api.errorMessage(err, "Could not save this.") });
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-6 py-10">
      <h1 className="font-display text-2xl font-bold text-slate-800">Block a user</h1>
      <p className="mt-1 text-slate-500">
        A blocked person can't log in. A seller's listings are taken down, and a buyer's call requests are closed. Past deals stay.
      </p>

      <form onSubmit={(e) => { e.preventDefault(); show(text, blocked); }} className="mt-6 flex flex-wrap gap-3">
        <input
          type="search"
          aria-label="Name, email or phone"
          placeholder="Name, email or phone"
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="flex-1 min-w-52 rounded-lg border border-slate-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-500"
        />
        <button type="submit" className="px-5 py-2 rounded-lg bg-brand-600 text-white font-semibold hover:bg-brand-700 transition">Search</button>
      </form>
      <div className="mt-4 flex gap-2 text-sm font-medium">
        {[["Buyers and sellers", false], ["Blocked", true]].map(([label, value]) => (
          <button
            key={label}
            onClick={() => show(q, value)}
            aria-pressed={blocked === value}
            className={`px-3 py-1.5 rounded-full border transition ${blocked === value ? "bg-brand-600 border-brand-600 text-white" : "bg-white border-slate-300 text-slate-600 hover:bg-slate-50"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {message.done && <p role="status" className="mt-4 text-sm text-emerald-700 bg-emerald-50 rounded-lg px-3 py-2">{message.done}</p>}
      {message.error && <p role="alert" className="mt-4 text-sm text-rose-600">{message.error}</p>}

      <div className="mt-4 space-y-3">
        {loading ? <p className="text-slate-500">Loading…</p> : users.map((u) => <UserCard key={u.user_id} user={u} onSave={save} />)}
        {!loading && users.length === 0 && <p className="text-slate-400 text-sm">{blocked ? "Nobody is blocked." : "Nobody found."}</p>}
        {users.length === 50 && <p className="text-slate-400 text-sm">Showing the newest 50. Search to find others.</p>}
      </div>
    </div>
  );
}

function UserCard({ user, onSave }) {
  const [reason, setReason] = useState(null); // null until "Block" is clicked
  const [saving, setSaving] = useState(false);
  const seller = user.role === "seller";
  const listings = `${user.open_listings} open ${user.open_listings === 1 ? "listing" : "listings"}`;

  const run = async (action, done) => {
    setSaving(true);
    await onSave(action, done);
    setSaving(false);
    setReason(null);
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-semibold text-slate-800">
            {user.name} <span className="ml-1 font-normal text-slate-500 capitalize">{user.role}</span>
          </p>
          <p className="text-slate-600 break-all">{[user.email, user.phone].filter(Boolean).join(" · ")}</p>
          <p className="text-xs text-slate-400">
            {[user.created_at && `Joined ${api.formatDate(user.created_at)}`, seller && listings].filter(Boolean).join(" · ")}
          </p>
        </div>
        {user.is_active ? (
          reason === null && <button onClick={() => setReason("")} className="px-4 py-2 rounded-lg border border-rose-300 font-medium text-rose-700 hover:bg-rose-50 transition">Block</button>
        ) : (
          <button
            onClick={() => run(() => api.adminUnblockUser(user.user_id), `${user.name} can log in again.${seller ? " Their listings stay down until they send them for approval." : ""}`)}
            disabled={saving}
            className="px-4 py-2 rounded-lg border border-slate-300 font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-60 transition"
          >
            Unblock
          </button>
        )}
      </div>
      {!user.is_active && (
        <p className="mt-2 text-rose-700 bg-rose-50 rounded-lg px-3 py-2">Blocked{user.blocked_at && ` on ${api.formatDate(user.blocked_at)}`}: {user.block_reason}</p>
      )}
      {user.is_active && reason !== null && (
        <form
          onSubmit={(e) => { e.preventDefault(); run(() => api.adminBlockUser(user.user_id, reason), `${user.name} is blocked.`); }}
          className="mt-4 flex flex-wrap gap-3 items-end"
        >
          <label className="flex-1 min-w-60 text-slate-600">
            {seller && user.open_listings > 0
              ? `Why? Their ${listings} will be taken down. The seller, their agents and the buyers waiting will see this.`
              : `Why? ${user.name} will see this.`}
            <input required maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-500" />
          </label>
          <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg bg-rose-600 text-white font-semibold hover:bg-rose-700 disabled:opacity-60 transition">
            {saving ? "Blocking…" : `Block ${user.name}`}
          </button>
          <button type="button" onClick={() => setReason(null)} className="px-3 py-2 text-slate-500 hover:text-slate-700">Cancel</button>
        </form>
      )}
    </div>
  );
}
