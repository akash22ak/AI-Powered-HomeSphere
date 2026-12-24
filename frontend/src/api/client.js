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

export const priceText = (p) => {
  const amount = p.listing_type === "sale" ? p.sale_detail?.sale_price : p.rental_detail?.monthly_rent;
  if (amount == null) return "Price on request";
  const rupees = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(amount);
  return `₹${rupees}${p.listing_type === "rent" ? "/mo" : ""}`;
};

export const photoUrl = (photo) => `${API_BASE_URL}${photo.url}`;

export const formatDateTime = (value) =>
  new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });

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

// ---------- Seller ----------
export const sellerListings = () => api.get("/seller/properties");
export const updateListing = (id, payload) => api.put(`/seller/properties/${id}`, payload);
export const withdrawListing = (id) => api.post(`/seller/properties/${id}/withdraw`);
export const relistListing = (id) => api.post(`/seller/properties/${id}/relist`);
export const uploadPhotos = (id, files) => {
  const body = new FormData();
  files.forEach((file) => body.append("files", file));
  return api.post(`/seller/properties/${id}/photos`, body);
};
export const deletePhoto = (id, photoId) => api.delete(`/seller/properties/${id}/photos/${photoId}`);

// ---------- Buyer ----------
export const buyerShortlist = () => api.get("/buyer/shortlist");
export const addToShortlist = (propertyId) => api.put(`/buyer/shortlist/${propertyId}`);
export const removeFromShortlist = (propertyId) => api.delete(`/buyer/shortlist/${propertyId}`);
export const requestVisit = (interestId, visitAt) =>
  api.put(`/buyer/interests/${interestId}/visit`, { visit_at: visitAt });
export const buyerTransactions = () => api.get("/buyer/transactions");
export const buyerInterests = () => api.get("/buyer/interests");

// ---------- Agent ----------
export const agentProperties = () => api.get("/agent/properties");
export const agentInterests = () => api.get("/agent/interests");
export const updateLead = (interestId, status) => api.patch(`/agent/interests/${interestId}`, { status });
export const answerVisit = (interestId, status) => api.patch(`/agent/interests/${interestId}/visit`, { status });
export const agentDeals = () => api.get("/agent/transactions");
export const finalizeTransaction = (payload) => api.post("/agent/transactions", payload);

// ---------- Admin ----------
export const adminPendingListings = () => api.get("/admin/listings");
export const adminReviewListing = (id, approve, note) => api.post(`/admin/listings/${id}/review`, { approve, note });
export const adminListAgents = () => api.get("/admin/agents");
export const adminAddAgent = (payload) => api.post("/admin/agents", payload);
export const adminDeleteAgent = (agentId, reassignToAgentId) =>
  api.delete(`/admin/agents/${agentId}`, { params: { reassign_to_agent_id: reassignToAgentId } });
export const adminAllTransactions = () => api.get("/admin/transactions");

export default api;
