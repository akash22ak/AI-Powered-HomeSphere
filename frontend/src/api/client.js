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
      window.location.assign("/login?expired=1");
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
export const getProperty = (id) => api.get(`/properties/${id}`);
export const createProperty = (payload) => api.post("/properties", payload);
export const expressInterest = (propertyId) => api.post(`/properties/${propertyId}/interest`);

// ---------- Buyer ----------
export const buyerTransactions = () => api.get("/buyer/transactions");
export const buyerInterests = () => api.get("/buyer/interests");

// ---------- Agent ----------
export const agentProperties = () => api.get("/agent/properties");
export const agentInterests = () => api.get("/agent/interests");
export const finalizeTransaction = (payload) => api.post("/agent/transactions", payload);

// ---------- Admin ----------
export const adminListAgents = () => api.get("/admin/agents");
export const adminAddAgent = (payload) => api.post("/admin/agents", payload);
export const adminDeleteAgent = (agentId, reassignToAgentId) =>
  api.delete(`/admin/agents/${agentId}`, { params: { reassign_to_agent_id: reassignToAgentId } });
export const adminAllTransactions = () => api.get("/admin/transactions");

export default api;
