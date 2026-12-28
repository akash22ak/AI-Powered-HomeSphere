import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { errorMessage } from "../api/client";

const roleRedirect = {
  buyer: "/dashboard/buyer",
  seller: "/dashboard/seller",
  agent: "/dashboard/agent",
  admin: "/dashboard/admin",
};

export default function Login() {
  const [tab, setTab] = useState("login");
  const { login, signup } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const sessionExpired = searchParams.has("expired");
  const next = searchParams.get("next") || "";

  // Back to the page they came from, unless it's outside the site or another role's dashboard.
  const afterLogin = (role) => {
    const home = roleRedirect[role] || "/";
    const usable = /^\/(?![\\/])/.test(next) && (!next.startsWith("/dashboard/") || next === home);
    return usable ? next : home;
  };

  const [loginForm, setLoginForm] = useState({ email: "", password: "" });
  const [loginError, setLoginError] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);

  const [signupForm, setSignupForm] = useState({
    role: next === roleRedirect.seller ? "seller" : "buyer", name: "", email: "", phone: "", password: "",
  });
  const [signupError, setSignupError] = useState("");
  const [signupSuccess, setSignupSuccess] = useState(false);
  const [signupLoading, setSignupLoading] = useState(false);

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoginError("");
    setLoginLoading(true);
    try {
      const user = await login(loginForm.email, loginForm.password);
      navigate(afterLogin(user.role), { replace: true });
    } catch (err) {
      setLoginError(errorMessage(err, "Login failed."));
    } finally {
      setLoginLoading(false);
    }
  };

  const handleSignup = async (e) => {
    e.preventDefault();
    setSignupError("");
    setSignupLoading(true);
    try {
      await signup(signupForm);
      setSignupSuccess(true);
      setTab("login");
    } catch (err) {
      setSignupError(errorMessage(err, "Signup failed."));
    } finally {
      setSignupLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto px-6 py-16">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="flex border-b border-slate-200">
          <TabButton active={tab === "login"} onClick={() => setTab("login")}>
            Login
          </TabButton>
          <TabButton active={tab === "signup"} onClick={() => setTab("signup")}>
            Sign Up
          </TabButton>
        </div>

        <div className="p-8">
          {tab === "login" ? (
            <form onSubmit={handleLogin} className="space-y-4">
              {next.startsWith("/property/") && !sessionExpired && !signupSuccess && (
                <p className="text-sm text-sky-700 bg-sky-50 rounded-lg px-3 py-2">
                  Log in or sign up as a buyer to request a call. We'll bring you back to the property.
                </p>
              )}
              {sessionExpired && !signupSuccess && (
                <p className="text-sm text-amber-700 bg-amber-50 rounded-lg px-3 py-2">
                  Your session has ended — please log in again.
                </p>
              )}
              {signupSuccess && (
                <p className="text-sm text-emerald-600 bg-emerald-50 rounded-lg px-3 py-2">
                  Account created — please log in.
                </p>
              )}
              <Field
                label="Email"
                type="email"
                value={loginForm.email}
                onChange={(v) => setLoginForm({ ...loginForm, email: v })}
              />
              <Field
                label="Password"
                type="password"
                value={loginForm.password}
                onChange={(v) => setLoginForm({ ...loginForm, password: v })}
              />
              {loginError && <p className="text-sm text-rose-600">{loginError}</p>}
              <SubmitButton loading={loginLoading}>Login</SubmitButton>
              <Link to="/forgot-password" className="block text-center text-sm text-brand-700 hover:underline">Forgot your password?</Link>
            </form>
          ) : (
            <form onSubmit={handleSignup} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-600 mb-1.5">I am a...</label>
                <select
                  className="w-full rounded-lg border border-slate-300 px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-brand-500"
                  value={signupForm.role}
                  onChange={(e) => setSignupForm({ ...signupForm, role: e.target.value })}
                >
                  <option value="buyer">Buyer</option>
                  <option value="seller">Seller</option>
                </select>
              </div>
              <Field label="Full Name" value={signupForm.name} onChange={(v) => setSignupForm({ ...signupForm, name: v })} />
              <Field label="Email" type="email" value={signupForm.email} onChange={(v) => setSignupForm({ ...signupForm, email: v })} />
              <Field label="Phone" value={signupForm.phone} onChange={(v) => setSignupForm({ ...signupForm, phone: v })} />
              <Field label="Password (at least 8 characters)" type="password" minLength={8} value={signupForm.password} onChange={(v) => setSignupForm({ ...signupForm, password: v })} />
              {signupError && <p className="text-sm text-rose-600">{signupError}</p>}
              <SubmitButton loading={signupLoading}>Create Account</SubmitButton>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

function TabButton({ active, children, ...props }) {
  return (
    <button
      {...props}
      className={`flex-1 py-3 text-sm font-semibold transition ${
        active ? "text-brand-700 border-b-2 border-brand-600 bg-brand-50/50" : "text-slate-400 hover:text-slate-600"
      }`}
    >
      {children}
    </button>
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
        className="w-full rounded-lg border border-slate-300 px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-brand-500"
      />
    </div>
  );
}

function SubmitButton({ loading, children }) {
  return (
    <button
      type="submit"
      disabled={loading}
      className="w-full py-3 rounded-lg bg-brand-600 text-white font-semibold hover:bg-brand-700 disabled:opacity-60 transition"
    >
      {loading ? "Please wait…" : children}
    </button>
  );
}
