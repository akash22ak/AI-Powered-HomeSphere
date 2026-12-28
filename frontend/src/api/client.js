import axios from "axios";

export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "http://localhost:8001";

const api = axios.create({ baseURL: API_BASE_URL });

// Attach the JWT (if present) to every outgoing request.
api.interceptors.request.use((config) => {
  const token = localStorage.getItem("hs_token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// The login form shows its own error, and the bell asks by itself: that must not interrupt a half-filled form.
const QUIET = ["/auth/login", "/notifications"];

// An expired or revoked login sends the user back to the login page.
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && localStorage.getItem("hs_token") && !QUIET.includes(error.config?.url)) {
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
    return detail.map((d) => `${d.loc?.at(-1) ?? "input"}: ${d.msg.replace("Value error, ", "")}`).join(". ");
  }
  return detail || fallback;
};

export const formatINR = (n) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(n);

// "semi_furnished" → "Semi furnished"
export const sentence = (value) => value.charAt(0).toUpperCase() + value.slice(1).replaceAll("_", " ");

export const formatDate = (value) => new Date(value).toLocaleDateString("en-IN", { dateStyle: "medium" });

// "2025-10-01" → "October 2025", without shifting across time zones.
export const formatMonth = (value) =>
  new Date(`${value}T00:00:00`).toLocaleDateString("en-IN", { month: "long", year: "numeric" });

const inUnits = (n) => {
  const [size, unit] = n >= 1e7 ? [1e7, "Cr"] : n >= 1e5 ? [1e5, "Lac"] : [1, ""];
  return { number: size === 1 ? formatINR(n) : String(Number((n / size).toFixed(2))), unit };
};

// 7095000 → "₹70.95 Lac"
export const shortPrice = (n) => {
  const { number, unit } = inUnits(n);
  return `₹${number}${unit && ` ${unit}`}`;
};

export const priceRange = (low, high) => {
  const [a, b] = [inUnits(low), inUnits(high)];
  if (a.number === b.number && a.unit === b.unit) return shortPrice(low);
  return a.unit === b.unit ? `₹${a.number} - ${b.number}${b.unit && ` ${b.unit}`}` : `${shortPrice(low)} - ${shortPrice(high)}`;
};

const TYPES = {
  apartment: ["Flat", "Flats"], villa: ["Villa", "Villas"], independent_house: ["House", "Houses"], plot: ["Plot", "Plots"],
};
export const typePlural = (p) => TYPES[p.property_type]?.[1] || "Properties";

// "3 BHK Flat"
export const typeName = (p) =>
  `${p.bhk && p.property_type !== "plot" ? `${p.bhk} BHK ` : ""}${TYPES[p.property_type]?.[0] || "Property"}`;

// "3 BHK villa in Whitefield, Bangalore"
export const propertyTitle = (p) => {
  const type = (p.property_type || "property").replaceAll("_", " ");
  const size = p.bhk && p.property_type !== "plot" ? `${p.bhk} BHK ` : "";
  return `${size}${type} in ${[p.locality, p.city].filter(Boolean).join(", ")}`;
};

// The price or the monthly rent, as a number.
export const amountOf = (p) => (p.listing_type === "sale" ? p.sale_detail?.sale_price : p.rental_detail?.monthly_rent);

export const priceText = (p) => {
  const amount = amountOf(p);
  if (amount == null) return "Price on request";
  return `₹${formatINR(amount)}${p.listing_type === "rent" ? "/mo" : ""}`;
};

export const shortPriceText = (p) => {
  const amount = amountOf(p);
  if (amount == null) return "Price on request";
  return `${shortPrice(amount)}${p.listing_type === "rent" ? "/mo" : ""}`;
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

export const updateProfile = (payload) => api.put("/auth/me", payload);
export const changePassword = (current_password, new_password) =>
  api.post("/auth/change-password", { current_password, new_password });
export const forgotPassword = (email) => api.post("/auth/forgot-password", { email });
export const resetPassword = (token, new_password) => api.post("/auth/reset-password", { token, new_password });

// ---------- Notifications ----------
export const notifications = () => api.get("/notifications");
export const markNotificationsRead = (upTo) => api.post("/notifications/read", null, { params: { up_to: upTo } });

// ---------- Properties ----------
const given = (filters) =>
  Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== "" && v !== null && v !== undefined && v !== "any"));
export const searchProperties = (params) => api.get("/properties", { params: given(params) });
export const listCities = () => api.get("/properties/cities");
export const getProperty = (id) => api.get(`/properties/${id}`);
// Counts once a day per browser, so reloading a page doesn't make a listing look popular.
export const countView = (id) => {
  const today = new Date().toDateString();
  try {
    const seen = JSON.parse(localStorage.getItem("hs_viewed")) || {};
    const ids = seen.day === today ? seen.ids : [];
    if (ids.includes(id)) return;
    localStorage.setItem("hs_viewed", JSON.stringify({ day: today, ids: [...ids, id] }));
  } catch {
    return; // storage is off, so there is no way to tell a reload from a visit
  }
  api.post(`/properties/${id}/view`).catch(() => {});
};
export const similarProperties = (id) => api.get(`/properties/${id}/similar`);
export const createProperty = (payload) => api.post("/properties", payload);
export const myReports = () => api.get("/properties/my-reports");
export const reportListing = (id, payload) => api.post(`/properties/${id}/report`, payload);
export const requestCall = (propertyId, payload) => api.post(`/properties/${propertyId}/interest`, payload);

// ---------- AI help ----------
let aiCheck; // asked once per visit
export const aiEnabled = () =>
  (aiCheck ??= api.get("/ai/status").then(({ data }) => data.enabled).catch(() => false));
export const askSearch = (text, listing_type) =>
  api.post("/ai/search", { text, ...(["sale", "rent"].includes(listing_type) && { listing_type }) });
export const draftDescription = (facts) => api.post("/ai/description", facts);
export const priceGuidance = (home) => api.post("/ai/price-guidance", home);

// ---------- Localities ----------
export const getLocality = (city, locality) => api.get("/localities", { params: { city, locality } });
export const saveReview = (payload) => api.post("/localities/reviews", payload);
export const deleteReview = (id) => api.delete(`/localities/reviews/${id}`);

// ---------- Seller ----------
export const addFloorPlan = (id, { file, ...plan }) => {
  const body = new FormData();
  Object.entries(plan).forEach(([key, value]) => body.append(key, value));
  if (file) body.append("file", file);
  return api.post(`/seller/properties/${id}/floor-plans`, body);
};
export const deleteFloorPlan = (id, planId) => api.delete(`/seller/properties/${id}/floor-plans/${planId}`);
export const sellerListings = () => api.get("/seller/properties");
export const updateListing = (id, payload) => api.put(`/seller/properties/${id}`, payload);
export const withdrawListing = (id) => api.post(`/seller/properties/${id}/withdraw`);
export const confirmListing = (id) => api.post(`/seller/properties/${id}/confirm`);
export const relistListing = (id) => api.post(`/seller/properties/${id}/relist`);
export const uploadPhotos = (id, files) => {
  const body = new FormData();
  files.forEach((file) => body.append("files", file));
  return api.post(`/seller/properties/${id}/photos`, body);
};
export const deletePhoto = (id, photoId) => api.delete(`/seller/properties/${id}/photos/${photoId}`);

// ---------- Buyer ----------
export const savedSearches = () => api.get("/buyer/searches");
export const saveSearch = (filters) => api.post("/buyer/searches", given(filters));
export const deleteSearch = (id) => api.delete(`/buyer/searches/${id}`);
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
export const agentRejected = () => api.get("/agent/interests/rejected");
export const updateLead = (interestId, status, reason) => api.patch(`/agent/interests/${interestId}`, { status, reason });
export const answerVisit = (interestId, status) => api.patch(`/agent/interests/${interestId}/visit`, { status });
export const agentDeals = () => api.get("/agent/transactions");
export const finalizeTransaction = (payload) => api.post("/agent/transactions", payload);

// ---------- Admin ----------
export const adminRejected = () => api.get("/admin/interests/rejected");
export const adminPendingListings = () => api.get("/admin/listings");
export const adminReviewListing = (id, approve, note) => api.post(`/admin/listings/${id}/review`, { approve, note });
export const adminLatestListings = () => api.get("/admin/listings/latest");
export const adminTakenDown = () => api.get("/admin/listings/taken-down");
export const adminReports = (closed = false) => api.get("/admin/reports", { params: { closed } });
export const adminResolveReport = (id, takeDown, reply) => api.post(`/admin/reports/${id}/resolve`, { take_down: takeDown, reply });
export const adminListAgents = () => api.get("/admin/agents");
export const adminAddAgent = (payload) => api.post("/admin/agents", payload);
export const adminDeleteAgent = (agentId, reassignToAgentId) =>
  api.delete(`/admin/agents/${agentId}`, { params: { reassign_to_agent_id: reassignToAgentId } });
export const adminUsers = (q, blocked) => api.get("/admin/users", { params: { q, blocked } });
export const adminBlockUser = (id, reason) => api.post(`/admin/users/${id}/block`, { reason });
export const adminUnblockUser = (id) => api.post(`/admin/users/${id}/unblock`);
export const adminAllTransactions = () => api.get("/admin/transactions");

export default api;
