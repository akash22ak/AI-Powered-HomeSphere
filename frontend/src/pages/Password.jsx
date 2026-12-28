import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import * as api from "../api/client";
import { useAuth } from "../context/AuthContext";

export function ForgotPassword() {
  return (
    <PasswordForm
      title="Forgot your password?"
      intro="Enter your email and we'll send you a link to choose a new one."
      fields={[{ name: "email", label: "Email", type: "email", autoComplete: "email" }]}
      button="Send Link"
      onSubmit={({ email }) => api.forgotPassword(email)}
      done="If that email has an account, a link is on its way. It works for 30 minutes. Check your spam folder too."
    />
  );
}

export function ResetPassword() {
  const token = useLocation().hash.slice(1);
  return (
    <PasswordForm
      title="Choose a new password"
      fields={[NEW, REPEAT]}
      button="Save Password"
      onSubmit={(form) => api.resetPassword(token, form.next)}
      done={<>Your password is changed. <Link to="/login" className="font-semibold underline">Log in</Link></>}
    />
  );
}

export function Account() {
  const { user, changePassword } = useAuth();
  return (
    <PasswordForm
      title="My Account"
      intro={[user.name, user.email, user.phone].filter(Boolean).join(" · ")}
      fields={[{ name: "current", label: "Current password", type: "password", autoComplete: "current-password" }, NEW, REPEAT]}
      button="Change Password"
      onSubmit={(form) => changePassword(form.current, form.next)}
      done="Your password is changed. Any other device has been logged out."
    />
  );
}

const NEW = { name: "next", label: "New password (at least 8 characters)", type: "password", minLength: 8, autoComplete: "new-password" };
const REPEAT = { name: "repeat", label: "New password again", type: "password", autoComplete: "new-password" };

function PasswordForm({ title, intro, fields, button, onSubmit, done }) {
  const [form, setForm] = useState({});
  const [state, setState] = useState({ loading: false, done: false, error: "" });

  const handleSubmit = async (e) => {
    e.preventDefault();
    if ("repeat" in form && form.repeat !== form.next) {
      setState({ loading: false, done: false, error: "The two new passwords are different." });
      return;
    }
    setState({ loading: true, done: false, error: "" });
    try {
      await onSubmit(form);
      setForm({});
      setState({ loading: false, done: true, error: "" });
    } catch (err) {
      setState({ loading: false, done: false, error: api.errorMessage(err, "That didn't work. Please try again.") });
    }
  };

  return (
    <div className="max-w-md mx-auto px-6 py-16">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-8">
        <h1 className="font-display text-xl font-bold text-slate-800">{title}</h1>
        {intro && <p className="mt-1 text-sm text-slate-500 break-words">{intro}</p>}
        {state.done ? (
          <p role="status" className="mt-5 text-sm text-emerald-700 bg-emerald-50 rounded-lg px-3 py-2">{done}</p>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {fields.map(({ name, label, ...input }) => (
              <label key={name} className="block text-sm font-medium text-slate-600">
                {label}
                <input
                  {...input}
                  required
                  value={form[name] || ""}
                  onChange={(e) => setForm({ ...form, [name]: e.target.value })}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
              </label>
            ))}
            {state.error && <p role="alert" className="text-sm text-rose-600">{state.error}</p>}
            <button type="submit" disabled={state.loading} className="w-full py-3 rounded-lg bg-brand-600 text-white font-semibold hover:bg-brand-700 disabled:opacity-60 transition">
              {state.loading ? "Please wait…" : button}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
