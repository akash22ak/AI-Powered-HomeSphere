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

  const keep = (data) => {
    localStorage.setItem("hs_token", data.access_token);
    localStorage.setItem("hs_user", JSON.stringify(data.user));
    setUser(data.user);
    return data.user;
  };

  const doLogin = async (email, password) => keep((await api.login({ email, password })).data);

  // The old login stops working with the old password, so the new one is kept instead.
  const doChangePassword = async (current, next) => keep((await api.changePassword(current, next)).data);

  const doUpdateProfile = async (payload) => {
    const { data } = await api.updateProfile(payload);
    localStorage.setItem("hs_user", JSON.stringify(data));
    setUser(data);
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
    <AuthContext.Provider value={{ user, loading, login: doLogin, signup: doSignup, logout: doLogout, changePassword: doChangePassword, updateProfile: doUpdateProfile }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
