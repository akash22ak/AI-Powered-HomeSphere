import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { UserPlus, Trash2 } from "lucide-react";
import * as api from "../api/client";
import Badge from "../components/Badge";
import { decisionText, reasonText } from "../reasons";

export default function AdminDashboard() {
  const [agents, setAgents] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [listings, setListings] = useState([]);
  const [rejected, setRejected] = useState([]);
  const [reports, setReports] = useState([]);
  const [history, setHistory] = useState([]);
  const [latest, setLatest] = useState([]);
  const [takenDown, setTakenDown] = useState([]);
  const [loading, setLoading] = useState(true);

  const [addForm, setAddForm] = useState({ name: "", email: "", phone: "", password: "" });
  const [addStatus, setAddStatus] = useState({ loading: false, error: "" });

  const [removeAgentId, setRemoveAgentId] = useState("");
  const [reassignAgentId, setReassignAgentId] = useState("");
  const [removeStatus, setRemoveStatus] = useState({ loading: false, error: "" });

  const load = async () => {
    const [a, t, l, r, reported, closed, newest, down] = await Promise.all([
      api.adminListAgents(), api.adminAllTransactions(), api.adminPendingListings(), api.adminRejected(), api.adminReports(),
      api.adminReports(true), api.adminLatestListings(), api.adminTakenDown(),
    ]);
    setAgents(a.data);
    setTransactions(t.data);
    setListings(l.data);
    setRejected(r.data);
    setReports(reported.data);
    setHistory(closed.data);
    setLatest(newest.data);
    setTakenDown(down.data);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const handleAddAgent = async (e) => {
    e.preventDefault();
    setAddStatus({ loading: true, error: "" });
    try {
      await api.adminAddAgent({ role: "agent", ...addForm });
      setAddForm({ name: "", email: "", phone: "", password: "" });
      setAddStatus({ loading: false, error: "" });
      await load();
    } catch (err) {
      setAddStatus({ loading: false, error: api.errorMessage(err, "Failed to add agent.") });
    }
  };

  const handleRemoveAgent = async () => {
    if (!removeAgentId || !reassignAgentId) return;
    setRemoveStatus({ loading: true, error: "" });
    try {
      await api.adminDeleteAgent(removeAgentId, reassignAgentId);
      setRemoveStatus({ loading: false, error: "" });
      setRemoveAgentId("");
      setReassignAgentId("");
      await load();
    } catch (err) {
      setRemoveStatus({ loading: false, error: api.errorMessage(err, "Failed to remove agent.") });
    }
  };

  if (loading) return <div className="max-w-5xl mx-auto px-6 py-16 text-slate-500">Loading…</div>;

  return (
    <div className="max-w-5xl mx-auto px-6 py-10">
      <h1 className="font-display text-2xl font-bold text-slate-800 mb-1">Admin Dashboard</h1>
      <p className="text-slate-500 mb-8">Approve listings, manage agents and oversee all platform transactions.</p>

      <section className="mb-10">
        <h2 className="font-display font-bold text-slate-800 mb-3">Listings to Approve ({listings.length})</h2>
        <div className="space-y-4">
          {listings.map((p) => <ReviewCard key={p.property_id} property={p} onDone={load} />)}
          {listings.length === 0 && <p className="text-slate-400 text-sm">Nothing is waiting for approval.</p>}
        </div>
      </section>

      <section className="mb-10">
        <h2 className="font-display font-bold text-slate-800 mb-3">Reported Listings ({reports.length})</h2>
        <div className="space-y-4">
          {reports.map((r) => <ReportCard key={r.report_id} report={r} onDone={load} />)}
          {reports.length === 0 && <p className="text-slate-400 text-sm">No reports are waiting for you.</p>}
        </div>
      </section>

      <Table
        title={`Report History (${history.length})`}
        columns={["Property", "What was reported", "Reported by", "Decision", "Your reply", "Now"]}
        empty="No reports have been closed yet."
      >
        {history.map((r) => (
          <tr key={r.report_id} className="border-t border-slate-100 align-top">
            <PropertyCell property={r.property} />
            <td className="px-4 py-3 min-w-44">
              {reasonText(r.reason)}
              {r.details && <span className="block text-xs text-slate-500">{r.details}</span>}
              <span className="block text-xs text-slate-400">{api.formatDate(r.created_at)}</span>
            </td>
            <Person {...r.user} />
            <td className="px-4 py-3 whitespace-nowrap">
              <span className={r.taken_down ? "font-medium text-rose-700" : "font-medium text-slate-700"}>{decisionText(r)}</span>
              <span className="block text-xs text-slate-400">{api.formatDate(r.resolved_at)}</span>
            </td>
            <td className="px-4 py-3 min-w-40">{r.reply || "Not recorded"}</td>
            <td className="px-4 py-3"><ListingBadge property={r.property} /></td>
          </tr>
        ))}
      </Table>

      <Table
        title={`Property Taken Down (${takenDown.length})`}
        columns={["Property", "Seller", "Agent", "Taken down", "Note"]}
        empty="No property is taken down right now."
      >
        {takenDown.map((p) => (
          <tr key={p.property_id} className="border-t border-slate-100 align-top">
            <PropertyCell property={p} />
            <Person {...p.owner} />
            <Person {...(p.agent || { name: "—" })} />
            <td className="px-4 py-3 whitespace-nowrap">
              {p.review_status === "taken_down" ? "After a report" : "By the seller"}
              {p.taken_down_at && <span className="block text-xs text-slate-400">{api.formatDate(p.taken_down_at)}</span>}
            </td>
            <td className="px-4 py-3 min-w-40">{p.review_note || "—"}</td>
          </tr>
        ))}
      </Table>

      <Table title="New Listings (latest 20)" columns={["Property", "Seller", "Agent", "Posted", "Status"]} empty="No listings yet.">
        {latest.map((p) => (
          <tr key={p.property_id} className="border-t border-slate-100 align-top">
            <PropertyCell property={p} />
            <Person {...p.owner} />
            <Person {...(p.agent || { name: "—" })} />
            <td className="px-4 py-3 whitespace-nowrap">{api.formatDate(p.created_at)}</td>
            <td className="px-4 py-3"><ListingBadge property={p} /></td>
          </tr>
        ))}
      </Table>

      <div className="grid lg:grid-cols-2 gap-8 mb-10">
        <section className="bg-white border border-slate-200 rounded-2xl p-6">
          <h2 className="font-display font-bold text-slate-800 mb-4 flex items-center gap-2">
            <UserPlus className="w-5 h-5 text-brand-600" /> Add New Agent
          </h2>
          <form onSubmit={handleAddAgent} className="space-y-3">
            <Field label="Name" value={addForm.name} onChange={(v) => setAddForm({ ...addForm, name: v })} />
            <Field label="Email" type="email" value={addForm.email} onChange={(v) => setAddForm({ ...addForm, email: v })} />
            <Field label="Phone" value={addForm.phone} onChange={(v) => setAddForm({ ...addForm, phone: v })} />
            <Field label="Temp Password (at least 8 characters)" type="password" minLength={8} value={addForm.password} onChange={(v) => setAddForm({ ...addForm, password: v })} />
            {addStatus.error && <p className="text-sm text-rose-600">{addStatus.error}</p>}
            <button
              type="submit"
              disabled={addStatus.loading}
              className="w-full py-2.5 rounded-lg bg-brand-600 text-white font-semibold hover:bg-brand-700 disabled:opacity-60 transition"
            >
              {addStatus.loading ? "Adding…" : "Add Agent"}
            </button>
          </form>
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-6">
          <h2 className="font-display font-bold text-slate-800 mb-4 flex items-center gap-2">
            <Trash2 className="w-5 h-5 text-rose-600" /> Remove an Agent
          </h2>
          <p className="text-xs text-slate-400 mb-3">
            They can no longer log in. Their properties and open leads move to the agent you choose; past deals are kept.
          </p>
          <div className="space-y-3">
            <SelectAgent label="Agent to remove" value={removeAgentId} onChange={setRemoveAgentId} agents={agents} />
            <SelectAgent
              label="Reassign to"
              value={reassignAgentId}
              onChange={setReassignAgentId}
              agents={agents.filter((a) => String(a.user_id) !== removeAgentId)}
            />
            {removeStatus.error && <p className="text-sm text-rose-600">{removeStatus.error}</p>}
            <button
              onClick={handleRemoveAgent}
              disabled={removeStatus.loading || !removeAgentId || !reassignAgentId}
              className="w-full py-2.5 rounded-lg bg-rose-600 text-white font-semibold hover:bg-rose-700 disabled:opacity-40 transition"
            >
              {removeStatus.loading ? "Removing…" : "Confirm Removal"}
            </button>
          </div>
        </section>
      </div>

      <section>
        <h2 className="font-display font-bold text-slate-800 mb-3">All Transactions ({transactions.length})</h2>
        <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                {["ID", "Property", "Buyer", "Seller", "Agent", "Type", "Price", "Date"].map((h) => (
                  <th key={h} className="text-left px-4 py-3">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {transactions.map((t) => (
                <tr key={t.transaction_id} className="border-t border-slate-100 align-top">
                  <td className="px-4 py-3">#{t.transaction_id}</td>
                  <td className="px-4 py-3 min-w-48">
                    {api.propertyTitle(t.property)}
                    <span className="block text-xs text-slate-400">Property #{t.property_id}</span>
                  </td>
                  <Person name={t.buyer_name || t.buyer.name} phone={t.buyer_phone} email={t.buyer.email} />
                  <Person {...t.property.owner} />
                  <Person {...(t.agent || { name: "—" })} />
                  <td className="px-4 py-3 capitalize">{t.transaction_type}</td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    ₹{new Intl.NumberFormat("en-IN").format(t.final_price)}{t.transaction_type === "rent" && "/mo"}
                  </td>
                  <td className="px-4 py-3">{new Date(t.transaction_date).toLocaleDateString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {transactions.length === 0 && <p className="p-4 text-slate-400 text-sm">No transactions yet.</p>}
        </div>
      </section>

      <section className="mt-10">
        <h2 className="font-display font-bold text-slate-800 mb-3">Buyers Not Going Ahead ({rejected.length})</h2>
        <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                {["Buyer", "Property", "Agent", "Reason", "Requested", "Closed"].map((h) => (
                  <th key={h} className="text-left px-4 py-3">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rejected.map((r) => (
                <tr key={r.interest_id} className="border-t border-slate-100 align-top">
                  <Person name={r.contact_name || r.buyer.name} phone={r.contact_phone} email={r.buyer.email} />
                  <td className="px-4 py-3 min-w-48">
                    {api.propertyTitle(r.property)}
                    <span className="block text-xs text-slate-400">Property #{r.property.property_id}</span>
                  </td>
                  <Person {...(r.agent || { name: "—" })} />
                  <td className="px-4 py-3 min-w-40">{r.close_reason || "No reason recorded"}</td>
                  <td className="px-4 py-3 whitespace-nowrap">{api.formatDate(r.created_at)}</td>
                  <td className="px-4 py-3 whitespace-nowrap">{r.closed_at ? api.formatDate(r.closed_at) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {rejected.length === 0 && <p className="p-4 text-slate-400 text-sm">Nobody so far.</p>}
        </div>
      </section>
    </div>
  );
}

function ReviewCard({ property, onDone }) {
  const [note, setNote] = useState(null); // null until "Send back" is clicked
  const [state, setState] = useState({ loading: false, error: "" });

  const decide = async (approve) => {
    setState({ loading: true, error: "" });
    try {
      await api.adminReviewListing(property.property_id, approve, approve ? null : note);
      await onDone();
    } catch (err) {
      setState({ loading: false, error: api.errorMessage(err, "Could not save your decision.") });
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4">
      <div className="flex flex-wrap justify-between gap-2">
        <div>
          <Link to={`/property/${property.property_id}`} className="font-semibold text-slate-800 hover:underline">
            {api.propertyTitle(property)}
          </Link>
          <span className="ml-2 text-xs text-slate-400">open to preview the full page</span>
          <p className="text-sm text-slate-500">
            {api.priceText(property)} · For {property.listing_type} · {property.area_sqft ?? "—"} sqft
          </p>
          <p className="text-xs text-slate-400">Agent: {property.agent?.name || "none yet, please add one"}</p>
        </div>
        <p className="text-sm text-slate-500 sm:text-right">
          {property.owner.name}
          <span className="block text-xs text-slate-400">{[property.owner.phone, property.owner.email].filter(Boolean).join(" · ")}</span>
        </p>
      </div>
      {property.address && <p className="mt-2 text-sm text-slate-600">{property.address}</p>}
      <p className="mt-2 text-sm text-slate-600 whitespace-pre-line">{property.description || "No description."}</p>
      <div className="flex gap-2 mt-3 overflow-x-auto">
        {property.photos.map((photo) => (
          <a key={photo.photo_id} href={api.photoUrl(photo)} target="_blank" rel="noreferrer" className="shrink-0">
            <img src={api.photoUrl(photo)} alt="" className="w-28 h-20 rounded-lg object-cover" />
          </a>
        ))}
        {property.photos.length === 0 && <span className="text-xs text-amber-700 bg-amber-50 rounded px-2 py-1">No photos</span>}
      </div>
      {state.error && <p className="mt-3 text-sm text-rose-600">{state.error}</p>}
      {note === null ? (
        <div className="flex gap-3 mt-4">
          <button onClick={() => decide(true)} disabled={state.loading} className="px-4 py-2 rounded-lg bg-brand-600 text-white font-semibold hover:bg-brand-700 disabled:opacity-60 transition">
            Approve
          </button>
          <button onClick={() => setNote("")} disabled={state.loading} className="px-4 py-2 rounded-lg border border-slate-300 font-medium text-slate-600 hover:bg-slate-50 transition">
            Send back
          </button>
        </div>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); decide(false); }} className="mt-4 flex flex-wrap gap-3 items-end">
          <label className="flex-1 min-w-60 text-sm text-slate-600">
            What should the seller fix?
            <input
              required
              maxLength={300}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </label>
          <button type="submit" disabled={state.loading} className="px-4 py-2 rounded-lg bg-rose-600 text-white font-semibold hover:bg-rose-700 disabled:opacity-60 transition">
            Send back
          </button>
          <button type="button" onClick={() => setNote(null)} className="px-3 py-2 text-slate-500 hover:text-slate-700">Cancel</button>
        </form>
      )}
    </div>
  );
}

function ReportCard({ report, onDone }) {
  const [takeDown, setTakeDown] = useState(null); // null until one of the two buttons is clicked
  const [reply, setReply] = useState("");
  const [state, setState] = useState({ loading: false, error: "" });
  const { property, user } = report;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setState({ loading: true, error: "" });
    try {
      await api.adminResolveReport(report.report_id, takeDown, reply);
      await onDone();
    } catch (err) {
      setState({ loading: false, error: api.errorMessage(err, "Could not save your decision.") });
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4 text-sm">
      <p className="font-semibold text-slate-800">{reasonText(report.reason)}</p>
      {report.details && <p className="mt-1 text-slate-600 whitespace-pre-line">{report.details}</p>}
      <p className="mt-2 text-slate-600">
        <Link to={`/property/${property.property_id}`} className="font-medium text-brand-700 hover:underline">{api.propertyTitle(property)}</Link>
        {" "}· {api.priceText(property)} · by {[property.owner.name, property.owner.phone, property.owner.email].filter(Boolean).join(", ")}
      </p>
      <p className="mt-1 text-xs text-slate-500">Reported by {user.name} ({user.email}) on {api.formatDate(report.created_at)}</p>
      {state.error && <p role="alert" className="mt-3 text-rose-600">{state.error}</p>}
      {takeDown === null ? (
        <div className="flex gap-3 mt-4">
          <button onClick={() => setTakeDown(false)} className="px-4 py-2 rounded-lg border border-slate-300 font-medium text-slate-600 hover:bg-slate-50 transition">Listing is fine</button>
          <button onClick={() => setTakeDown(true)} className="px-4 py-2 rounded-lg bg-rose-600 text-white font-semibold hover:bg-rose-700 transition">Take down</button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-4 flex flex-wrap gap-3 items-end">
          <label className="flex-1 min-w-60 text-slate-600">
            {takeDown
              ? "Why is it taken down? The seller, the agent and the buyers concerned will see this."
              : `Your reply to ${user.name}. Only they will see this.`}
            <input required maxLength={300} value={reply} onChange={(e) => setReply(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-500" />
          </label>
          <button type="submit" disabled={state.loading} className={`px-4 py-2 rounded-lg text-white font-semibold disabled:opacity-60 transition ${takeDown ? "bg-rose-600 hover:bg-rose-700" : "bg-brand-600 hover:bg-brand-700"}`}>
            {takeDown ? "Take down" : "Send reply"}
          </button>
          <button type="button" onClick={() => setTakeDown(null)} className="px-3 py-2 text-slate-500 hover:text-slate-700">Cancel</button>
        </form>
      )}
    </div>
  );
}

function Table({ title, columns, empty, children }) {
  return (
    <section className="mb-10">
      <h2 className="font-display font-bold text-slate-800 mb-3">{title}</h2>
      <div className="bg-white border border-slate-200 rounded-2xl overflow-auto max-h-[28rem]">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-slate-500 sticky top-0">
            <tr>{columns.map((h) => <th key={h} className="text-left px-4 py-3 whitespace-nowrap">{h}</th>)}</tr>
          </thead>
          <tbody>{children}</tbody>
        </table>
        {children.length === 0 && <p className="p-4 text-slate-400 text-sm">{empty}</p>}
      </div>
    </section>
  );
}

function PropertyCell({ property }) {
  return (
    <td className="px-4 py-3 min-w-48">
      <Link to={`/property/${property.property_id}`} className="font-medium text-slate-800 hover:underline">{api.propertyTitle(property)}</Link>
      <span className="block text-xs text-slate-400">Property #{property.property_id} · {api.priceText(property)}</span>
    </td>
  );
}

const ListingBadge = ({ property: p }) => (
  <Badge status={p.status === "sold" || p.status === "rented" ? p.status : p.review_status} />
);

function Person({ name, phone, email }) {
  return (
    <td className="px-4 py-3">
      {name}
      {phone && <span className="block text-xs text-slate-400">{phone}</span>}
      {email && <span className="block text-xs text-slate-400">{email}</span>}
    </td>
  );
}

function Field({ label, type = "text", value, onChange, minLength }) {
  return (
    <div>
      <label className="block text-sm font-medium text-slate-600 mb-1.5">{label}</label>
      <input
        type={type}
        required
        minLength={minLength}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-lg border border-slate-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-500"
      />
    </div>
  );
}

function SelectAgent({ label, value, onChange, agents }) {
  return (
    <div>
      <label className="block text-sm font-medium text-slate-600 mb-1.5">{label}</label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-lg border border-slate-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-500"
      >
        <option value="">Select…</option>
        {agents.map((a) => (
          <option key={a.user_id} value={a.user_id}>#{a.user_id} {a.name}</option>
        ))}
      </select>
    </div>
  );
}
