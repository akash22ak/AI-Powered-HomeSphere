import { createContext, useContext, useEffect, useState } from "react";
import * as api from "../api/client";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const stored = localStorage.getItem("hs_user");
    if (stored) setUser(JSON.parse(stored));
    setLoading(false);
  }, []);

  const doLogin = async (email, password) => {
    const { data } = await api.login({ email, password });
    localStorage.setItem("hs_token", data.access_token);
    localStorage.setItem("hs_user", JSON.stringify(data.user));
    setUser(data.user);
    return data.user;
  };

  const doSignup = async (payload) => {
    await api.signup(payload);
  };

  const doLogout = () => {
    localStorage.removeItem("hs_token");
    localStorage.removeItem("hs_user");
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login: doLogin, signup: doSignup, logout: doLogout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
