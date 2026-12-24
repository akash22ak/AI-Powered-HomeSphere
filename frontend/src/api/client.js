import axios from "axios";

export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "http://localhost:8000";

const api = axios.create({ baseURL: API_BASE_URL });

// Attach the JWT (if present) to every outgoing request.
api.interceptors.request.use((config) => {
  const token = localStorage.getItem("hs_token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// An expired or revoked login sends the user back to the login page.
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && localStorage.getItem("hs_token") && error.config?.url !== "/auth/login") {
      localStorage.removeItem("hs_token");
      localStorage.removeItem("hs_user");
      const here = window.location.pathname + window.location.search;
      window.location.assign(`/login?expired=1&next=${encodeURIComponent(here)}`);
    }
    return Promise.reject(error);
  }
);

// The API sends `detail` as a string, or as a list of field errors on a 422.
export const errorMessage = (err, fallback) => {
  const detail = err.response?.data?.detail;
  if (Array.isArray(detail)) {
    return detail.map((d) => `${d.loc?.at(-1) ?? "input"}: ${d.msg}`).join(". ");
  }
  return detail || fallback;
};

// "3 BHK villa in Whitefield, Bangalore"
export const propertyTitle = (p) => {
  const type = (p.property_type || "property").replaceAll("_", " ");
  const size = p.bhk && p.property_type !== "plot" ? `${p.bhk} BHK ` : "";
  return `${size}${type} in ${[p.locality, p.city].filter(Boolean).join(", ")}`;
};

// Where "Post property" goes: visitors log in first, then land on the form.
export const postPropertyLink = (user) =>
  user ? "/dashboard/seller" : `/login?next=${encodeURIComponent("/dashboard/seller")}`;

// ---------- Auth ----------
export const signup = (payload) => api.post("/auth/signup", payload);
export const login = (payload) => api.post("/auth/login", payload);

// ---------- Properties ----------
export const searchProperties = (params) => {
  const cleaned = Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== "" && v !== null && v !== undefined && v !== "any")
  );
  return api.get("/properties", { params: cleaned });
};
export const listCities = () => api.get("/properties/cities");
export const getProperty = (id) => api.get(`/properties/${id}`);
export const createProperty = (payload) => api.post("/properties", payload);
export const requestCall = (propertyId, payload) => api.post(`/properties/${propertyId}/interest`, payload);

// ---------- Buyer ----------
export const buyerTransactions = () => api.get("/buyer/transactions");
export const buyerInterests = () => api.get("/buyer/interests");

// ---------- Agent ----------
export const agentProperties = () => api.get("/agent/properties");
export const agentInterests = () => api.get("/agent/interests");
export const agentDeals = () => api.get("/agent/transactions");
export const finalizeTransaction = (payload) => api.post("/agent/transactions", payload);

// ---------- Admin ----------
export const adminListAgents = () => api.get("/admin/agents");
export const adminAddAgent = (payload) => api.post("/admin/agents", payload);
export const adminDeleteAgent = (agentId, reassignToAgentId) =>
  api.delete(`/admin/agents/${agentId}`, { params: { reassign_to_agent_id: reassignToAgentId } });
export const adminAllTransactions = () => api.get("/admin/transactions");

export default api;
