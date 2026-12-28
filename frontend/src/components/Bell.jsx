import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Bell as BellIcon } from "lucide-react";
import * as api from "../api/client";

const EVERY = 60_000;

// News for whoever is logged in. Opening it marks what it shows as read.
export default function Bell({ className }) {
  const [news, setNews] = useState({ unread: 0, items: [] });
  const [open, setOpen] = useState(false);
  const box = useRef(null);

  const load = useCallback(
    () => api.notifications().then(({ data }) => { setNews(data); return data; }).catch(() => null), // tried again in a minute
    []
  );

  useEffect(() => {
    load();
    const timer = setInterval(() => document.visibilityState === "visible" && load(), EVERY);
    return () => clearInterval(timer);
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const close = (e) => (e.key === "Escape" || (e.type === "mousedown" && !box.current?.contains(e.target))) && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const handleOpen = async () => {
    setOpen(!open);
    if (open) return;
    const latest = await load();
    if (!latest?.unread) return;
    await api.markNotificationsRead(latest.items[0].notification_id).catch(() => {});
    setNews({ ...latest, unread: 0 }); // the new ones stay highlighted until the next look
  };

  return (
    <div ref={box} className="relative">
      <button
        onClick={handleOpen}
        aria-expanded={open}
        aria-label={news.unread ? `Notifications, ${news.unread} new` : "Notifications"}
        className={`relative ${className}`}
      >
        <BellIcon className="w-5 h-5" />
        {news.unread > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[11px] font-bold flex items-center justify-center">
            {news.unread > 9 ? "9+" : news.unread}
          </span>
        )}
      </button>
      {open && (
        <div className="fixed inset-x-3 top-16 sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-96 bg-white text-slate-800 rounded-xl border border-slate-200 shadow-xl overflow-hidden">
          <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
            {news.items.map((n) => (
              <Link
                key={n.notification_id}
                to={n.link}
                onClick={() => setOpen(false)}
                className={`block px-4 py-3 text-sm hover:bg-slate-50 ${n.is_read ? "" : "bg-brand-50"}`}
              >
                {n.text}
                <span className="block mt-0.5 text-xs text-slate-500">{api.formatDateTime(n.created_at)}</span>
              </Link>
            ))}
            {news.items.length === 0 && <p className="px-4 py-6 text-sm text-center text-slate-500">Nothing new yet.</p>}
          </div>
          <Link to="/account" onClick={() => setOpen(false)} className="block px-4 py-3 text-sm font-medium text-brand-700 border-t border-slate-200 hover:bg-slate-50">
            My account and password
          </Link>
        </div>
      )}
    </div>
  );
}
