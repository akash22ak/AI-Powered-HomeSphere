import { useEffect, useState } from "react";
import * as api from "../api/client";

const EMPTY = { name: "", email: "", phone: "", password: "" };
const IDLE = { loading: false, done: "", error: "" };
const BOX = "mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal focus:outline-none focus:ring-2 focus:ring-brand-500";

export function AddAgent() {
  const [form, setForm] = useState(EMPTY);
  const [state, setState] = useState(IDLE);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setState({ ...IDLE, loading: true });
    try {
      const { data } = await api.adminAddAgent({ role: "agent", ...form });
      setForm(EMPTY);
      setState({ ...IDLE, done: `${data.name} is added and can log in with ${data.email}.` });
    } catch (err) {
      setState({ ...IDLE, error: api.errorMessage(err, "Failed to add agent.") });
    }
  };

  const field = (name, label, input) => (
    <label className="block text-sm font-medium text-slate-600">
      {label}
      <input required {...input} value={form[name]} onChange={(e) => setForm({ ...form, [name]: e.target.value })} className={BOX} />
    </label>
  );

  return (
    <Page title="Add new agent" intro="New listings are shared out to agents automatically." state={state}>
      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        {field("name", "Name", { autoComplete: "off" })}
        {field("email", "Email", { type: "email", autoComplete: "off" })}
        {field("phone", "Phone", { type: "tel", autoComplete: "off" })}
        {field("password", "Temporary password (at least 8 characters)", { type: "password", minLength: 8, autoComplete: "new-password" })}
        <button type="submit" disabled={state.loading} className="w-full py-3 rounded-lg bg-brand-600 text-white font-semibold hover:bg-brand-700 disabled:opacity-60 transition">
          {state.loading ? "Adding…" : "Add Agent"}
        </button>
      </form>
    </Page>
  );
}

export function RemoveAgent() {
  const [agents, setAgents] = useState([]);
  const [removeId, setRemoveId] = useState("");
  const [reassignId, setReassignId] = useState("");
  const [state, setState] = useState(IDLE);

  useEffect(() => {
    api.adminListAgents()
      .then(({ data }) => setAgents(data))
      .catch((err) => setState({ ...IDLE, error: api.errorMessage(err, "Could not load the agents.") }));
  }, []);

  const others = agents.filter((a) => String(a.user_id) !== removeId);
  const nameOf = (id) => agents.find((a) => String(a.user_id) === id)?.name;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setState({ ...IDLE, loading: true });
    try {
      await api.adminDeleteAgent(removeId, reassignId);
      setState({ ...IDLE, done: `${nameOf(removeId)} is removed. ${nameOf(reassignId)} now looks after their properties and buyers.` });
      setAgents(others);
      setRemoveId("");
      setReassignId("");
    } catch (err) {
      setState({ ...IDLE, error: api.errorMessage(err, "Failed to remove agent.") });
    }
  };

  const select = (label, value, onChange, options) => (
    <label className="block text-sm font-medium text-slate-600">
      {label}
      <select required value={value} onChange={(e) => onChange(e.target.value)} className={`${BOX} bg-white`}>
        <option value="">Select…</option>
        {options.map((a) => <option key={a.user_id} value={a.user_id}>{a.name} ({a.email})</option>)}
      </select>
    </label>
  );

  return (
    <Page
      title="Remove an agent"
      intro="They can no longer log in. Their properties and open leads move to the agent you choose; past deals are kept."
      state={state}
    >
      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        {select("Agent to remove", removeId, (id) => { setRemoveId(id); if (id === reassignId) setReassignId(""); }, agents)}
        {select("Reassign to", reassignId, setReassignId, others)}
        {agents.length === 1 && <p className="text-sm text-amber-700">This is your only agent. Add another one first.</p>}
        <button type="submit" disabled={state.loading || !removeId || !reassignId} className="w-full py-3 rounded-lg bg-rose-600 text-white font-semibold hover:bg-rose-700 disabled:opacity-40 transition">
          {state.loading ? "Removing…" : "Confirm Removal"}
        </button>
      </form>
    </Page>
  );
}

function Page({ title, intro, state, children }) {
  return (
    <div className="max-w-md mx-auto px-6 py-16">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-8">
        <h1 className="font-display text-xl font-bold text-slate-800">{title}</h1>
        <p className="mt-1 text-sm text-slate-500">{intro}</p>
        {state.done && <p role="status" className="mt-5 text-sm text-emerald-700 bg-emerald-50 rounded-lg px-3 py-2">{state.done}</p>}
        {state.error && <p role="alert" className="mt-5 text-sm text-rose-600">{state.error}</p>}
        {children}
      </div>
    </div>
  );
}
