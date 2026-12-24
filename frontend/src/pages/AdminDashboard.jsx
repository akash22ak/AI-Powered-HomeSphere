import { useEffect, useState } from "react";
import { UserPlus, Trash2 } from "lucide-react";
import * as api from "../api/client";

export default function AdminDashboard() {
  const [agents, setAgents] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);

  const [addForm, setAddForm] = useState({ name: "", email: "", phone: "", password: "" });
  const [addStatus, setAddStatus] = useState({ loading: false, error: "" });

  const [removeAgentId, setRemoveAgentId] = useState("");
  const [reassignAgentId, setReassignAgentId] = useState("");
  const [removeStatus, setRemoveStatus] = useState({ loading: false, error: "" });

  const load = async () => {
    setLoading(true);
    const [a, t] = await Promise.all([api.adminListAgents(), api.adminAllTransactions()]);
    setAgents(a.data);
    setTransactions(t.data);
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
      <p className="text-slate-500 mb-8">Manage agents and oversee all platform transactions.</p>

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
    </div>
  );
}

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
