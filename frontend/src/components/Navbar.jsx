import { Link, useNavigate } from "react-router-dom";
import { Home, Search, LogOut, LayoutDashboard } from "lucide-react";
import { useAuth } from "../context/AuthContext";

const roleDashboard = {
  buyer: { to: "/dashboard/buyer", label: "My Dashboard" },
  seller: { to: "/dashboard/seller", label: "Seller Dashboard" },
  agent: { to: "/dashboard/agent", label: "Agent Dashboard" },
  admin: { to: "/dashboard/admin", label: "Admin Dashboard" },
};

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate("/");
  };

  return (
    <header className="sticky top-0 z-30 bg-white/90 backdrop-blur border-b border-slate-200">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2 font-display text-xl font-bold text-brand-700">
          <Home className="w-6 h-6" />
          HomeSphere
        </Link>

        <nav className="flex items-center gap-2 sm:gap-4">
          <Link
            to="/browse"
            className="hidden sm:flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100 transition"
          >
            <Search className="w-4 h-4" /> Browse
          </Link>

          {user ? (
            <>
              {roleDashboard[user.role] && (
                <Link
                  to={roleDashboard[user.role].to}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100 transition"
                >
                  <LayoutDashboard className="w-4 h-4" />
                  <span className="hidden sm:inline">{roleDashboard[user.role].label}</span>
                </Link>
              )}
              <span className="hidden md:inline text-sm text-slate-500">
                Hi, <span className="font-semibold text-slate-700">{user.name}</span>
              </span>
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
              className="px-4 py-2 rounded-lg text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 transition shadow-sm"
            >
              Login / Sign Up
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}
