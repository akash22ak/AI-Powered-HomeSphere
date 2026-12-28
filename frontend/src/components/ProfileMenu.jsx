import { Link, useNavigate } from "react-router-dom";
import { Ban, ChevronDown, KeyRound, LogOut, Trash2, UserPen, UserPlus, UserRound } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import useDropdown from "../useDropdown";

export default function ProfileMenu({ className }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { open, setOpen, box } = useDropdown();

  const handleLogout = () => {
    logout();
    navigate("/");
  };

  const item = "flex items-center gap-3 w-full px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50";
  const links = [
    ["/account", "Edit profile", UserPen],
    ...(user.role === "admin" ? [["/admin/agents/add", "Add new agent", UserPlus], ["/admin/agents/remove", "Remove an agent", Trash2], ["/admin/users", "Block a user", Ban]] : []),
    ["/account/password", "Change password", KeyRound],
  ];

  return (
    <div ref={box} className="relative">
      <button onClick={() => setOpen(!open)} aria-expanded={open} aria-label="My profile" className={className}>
        <span className="w-8 h-8 shrink-0 rounded-full bg-brand-600 text-white flex items-center justify-center">
          <UserRound className="w-5 h-5" />
        </span>
        <span className="hidden md:inline max-w-36 truncate">Hi, {user.role === "admin" ? "Admin" : user.name}</span>
        <ChevronDown className={`hidden sm:block w-4 h-4 transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-2 w-64 bg-white rounded-xl border border-slate-200 shadow-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100">
            <p className="font-semibold text-slate-800 truncate">{user.name}</p>
            <p className="text-xs text-slate-500 truncate">{user.email}</p>
          </div>
          {links.map(([to, label, Icon]) => (
            <Link key={to} to={to} onClick={() => setOpen(false)} className={item}>
              <Icon className="w-4 h-4 text-slate-400" /> {label}
            </Link>
          ))}
          <button onClick={handleLogout} className={`${item} border-t border-slate-100 text-rose-600`}>
            <LogOut className="w-4 h-4" /> Log out
          </button>
        </div>
      )}
    </div>
  );
}
