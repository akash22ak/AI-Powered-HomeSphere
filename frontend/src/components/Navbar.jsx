import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Home, LogOut, LayoutDashboard, Search } from "lucide-react";
import * as api from "../api/client";
import { useAuth } from "../context/AuthContext";
import Bell from "./Bell";

const roleDashboard = {
  buyer: { to: "/dashboard/buyer", label: "My Dashboard" },
  seller: { to: "/dashboard/seller", label: "Seller Dashboard" },
  agent: { to: "/dashboard/agent", label: "Agent Dashboard" },
  admin: { to: "/dashboard/admin", label: "Admin Dashboard" },
};

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [cities, setCities] = useState([]);

  useEffect(() => {
    api.listCities().then(({ data }) => setCities(data)).catch(() => {});
  }, []);

  const handleLogout = () => {
    logout();
    navigate("/");
  };

  // On the home page the bar sits on top of the banner.
  const overlay = pathname === "/";
  const link = `flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition ${
    overlay ? "text-white hover:bg-white/15" : "text-slate-600 hover:bg-slate-100"
  }`;

  return (
    <header
      className={
        overlay ? "absolute inset-x-0 top-0 z-30" : "sticky top-0 z-30 bg-white/90 backdrop-blur border-b border-slate-200"
      }
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            to="/"
            className={`flex items-center gap-2 font-display text-xl font-bold ${overlay ? "text-white" : "text-brand-700"}`}
          >
            <Home className="w-6 h-6" />
            HomeSphere
          </Link>
          <select
            aria-label="City"
            value=""
            onChange={(e) => navigate(`/browse?q=${encodeURIComponent(e.target.value)}`)}
            className={`hidden md:block bg-transparent text-sm font-medium py-1 focus:outline-none ${overlay ? "text-white" : "text-slate-600"}`}
          >
            <option value="" disabled className="text-slate-700">All India</option>
            {cities.map((c) => <option key={c} value={c} className="text-slate-700">{c}</option>)}
          </select>
        </div>

        <nav className="flex items-center gap-1 sm:gap-2">
          <Link to="/browse" className={`${link} lg:hidden`} aria-label="Browse"><Search className="w-4 h-4" /></Link>
          <Link to="/browse?listing_type=sale" className={`${link} hidden lg:flex`}>For Buyers</Link>
          <Link to="/browse?listing_type=rent" className={`${link} hidden lg:flex`}>For Tenants</Link>

          {(!user || user.role === "seller") && (
            <Link
              to={api.postPropertyLink(user)}
              className={`hidden sm:flex items-center px-3 py-2 rounded-lg text-sm font-semibold whitespace-nowrap bg-white text-slate-800 ${
                overlay ? "" : "border border-slate-300"
              }`}
            >
              Post property
              <span className="ml-1.5 px-1.5 py-0.5 rounded bg-brand-600 text-white text-xs font-bold">FREE</span>
            </Link>
          )}

          {user ? (
            <>
              {roleDashboard[user.role] && (
                <Link to={roleDashboard[user.role].to} className={link}>
                  <LayoutDashboard className="w-4 h-4" />
                  <span className="hidden sm:inline">{roleDashboard[user.role].label}</span>
                </Link>
              )}
              <Bell key={user.user_id} className={link} />
              <Link to="/account" className={`hidden xl:inline text-sm hover:underline ${overlay ? "text-white" : "text-slate-500"}`}>
                Hi, <span className="font-semibold">{user.name}</span>
              </Link>
              <button
                onClick={handleLogout}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium text-white bg-slate-800 hover:bg-slate-900 transition"
              >
                <LogOut className="w-4 h-4" />
                <span className="hidden sm:inline">Log out</span>
              </button>
            </>
          ) : (
            <Link
              to="/login"
              className="px-4 py-2 rounded-lg text-sm font-semibold whitespace-nowrap text-white bg-brand-600 hover:bg-brand-700 transition shadow-sm"
            >
              Login / Sign Up
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}
