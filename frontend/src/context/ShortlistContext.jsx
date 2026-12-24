import { createContext, useContext, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import * as api from "../api/client";
import { useAuth } from "./AuthContext";

const ShortlistContext = createContext(null);

// Keeps every heart on the page in step with the buyer's saved shortlist.
export function ShortlistProvider({ children }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [ids, setIds] = useState(() => new Set());
  const buyerId = user?.role === "buyer" ? user.user_id : null;

  useEffect(() => {
    let stale = false;
    setIds(new Set());
    if (buyerId) {
      api
        .buyerShortlist()
        .then(({ data }) => !stale && setIds(new Set(data.map((p) => p.property_id))))
        .catch(() => {});
    }
    return () => {
      stale = true;
    };
  }, [buyerId]);

  const toggle = async (propertyId) => {
    if (!user) {
      navigate(`/login?next=${encodeURIComponent(location.pathname + location.search)}`);
      return;
    }
    const saved = ids.has(propertyId);
    const change = (add) =>
      setIds((current) => {
        const next = new Set(current);
        if (add) next.add(propertyId);
        else next.delete(propertyId);
        return next;
      });
    change(!saved);
    try {
      await (saved ? api.removeFromShortlist(propertyId) : api.addToShortlist(propertyId));
    } catch {
      change(saved); // didn't save, so put the heart back
    }
  };

  return (
    <ShortlistContext.Provider value={{ ids, toggle, canShortlist: !user || Boolean(buyerId) }}>
      {children}
    </ShortlistContext.Provider>
  );
}

export function useShortlist() {
  const ctx = useContext(ShortlistContext);
  if (!ctx) throw new Error("useShortlist must be used within ShortlistProvider");
  return ctx;
}
