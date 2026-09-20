import { useState } from "react";
import * as api from "../api/client";

export default function SellerDashboard() {
  const [listingType, setListingType] = useState("sale");
  const [form, setForm] = useState({
    city: "", locality: "", address: "", bhk: 2, area_sqft: 1000,
    property_type: "apartment", description: "",
    sale_price: "", price_per_sqft: "", year_of_construction: "",
    monthly_rent: "", security_deposit: "", furnishing_status: "unfurnished",
  });
  const [status, setStatus] = useState({ loading: false, success: false, error: "" });

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setStatus({ loading: true, success: false, error: "" });

    const payload = {
      listing_type: listingType,
      city: form.city, locality: form.locality, address: form.address,
      bhk: Number(form.bhk), area_sqft: Number(form.area_sqft),
      property_type: form.property_type, description: form.description,
    };
    if (listingType === "sale") {
      payload.sale_detail = {
        sale_price: Number(form.sale_price),
        price_per_sqft: form.price_per_sqft ? Number(form.price_per_sqft) : null,
        year_of_construction: form.year_of_construction ? Number(form.year_of_construction) : null,
      };
    } else {
      payload.rental_detail = {
        monthly_rent: Number(form.monthly_rent),
        security_deposit: form.security_deposit ? Number(form.security_deposit) : null,
        furnishing_status: form.furnishing_status,
      };
    }

    try {
      await api.createProperty(payload);
      setStatus({ loading: false, success: true, error: "" });
      setForm({ ...form, city: "", locality: "", address: "", description: "" });
    } catch (err) {
      setStatus({ loading: false, success: false, error: err.response?.data?.detail || "Failed to publish listing." });
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-6 py-10">
      <h1 className="font-display text-2xl font-bold text-slate-800 mb-1">Seller Dashboard</h1>
      <p className="text-slate-500 mb-8">Publish a new listing for sale or rent.</p>

      <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
        <div className="flex gap-2">
          {["sale", "rent"].map((t) => (
            <button
              type="button"
              key={t}
              onClick={() => setListingType(t)}
              className={`px-4 py-2 rounded-lg text-sm font-semibold border transition ${
                listingType === t
                  ? "bg-brand-600 text-white border-brand-600"
                  : "bg-white text-slate-500 border-slate-300 hover:bg-slate-50"
              }`}
            >
              {t === "sale" ? "For Sale" : "For Rent"}
            </button>
          ))}
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="City" value={form.city} onChange={set("city")} required />
          <Field label="Locality" value={form.locality} onChange={set("locality")} />
        </div>
        <Field label="Address" value={form.address} onChange={set("address")} />

        <div className="grid sm:grid-cols-3 gap-4">
          <Field label="BHK" type="number" value={form.bhk} onChange={set("bhk")} />
          <Field label="Area (sqft)" type="number" value={form.area_sqft} onChange={set("area_sqft")} />
          <div>
            <label className="block text-sm font-medium text-slate-600 mb-1.5">Property Type</label>
            <select
              value={form.property_type}
              onChange={set("property_type")}
              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-brand-500"
            >
              <option value="apartment">Apartment</option>
              <option value="villa">Villa</option>
              <option value="independent_house">Independent House</option>
              <option value="plot">Plot</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-600 mb-1.5">Description</label>
          <textarea
            value={form.description}
            onChange={set("description")}
            rows={4}
            className="w-full rounded-lg border border-slate-300 px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-brand-500"
          />
        </div>

        {listingType === "sale" ? (
          <div className="grid sm:grid-cols-3 gap-4">
            <Field label="Sale Price (₹)" type="number" value={form.sale_price} onChange={set("sale_price")} required />
            <Field label="Price / sqft" type="number" value={form.price_per_sqft} onChange={set("price_per_sqft")} />
            <Field label="Year Built" type="number" value={form.year_of_construction} onChange={set("year_of_construction")} />
          </div>
        ) : (
          <div className="grid sm:grid-cols-3 gap-4">
            <Field label="Monthly Rent (₹)" type="number" value={form.monthly_rent} onChange={set("monthly_rent")} required />
            <Field label="Security Deposit" type="number" value={form.security_deposit} onChange={set("security_deposit")} />
            <div>
              <label className="block text-sm font-medium text-slate-600 mb-1.5">Furnishing</label>
              <select
                value={form.furnishing_status}
                onChange={set("furnishing_status")}
                className="w-full rounded-lg border border-slate-300 px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-brand-500"
              >
                <option value="unfurnished">Unfurnished</option>
                <option value="semi_furnished">Semi-furnished</option>
                <option value="furnished">Furnished</option>
              </select>
            </div>
          </div>
        )}

        {status.error && <p className="text-sm text-rose-600">{status.error}</p>}
        {status.success && <p className="text-sm text-emerald-600">Listing published!</p>}

        <button
          type="submit"
          disabled={status.loading}
          className="w-full py-3 rounded-lg bg-brand-600 text-white font-semibold hover:bg-brand-700 disabled:opacity-60 transition"
        >
          {status.loading ? "Publishing…" : "Publish Listing"}
        </button>
      </form>
    </div>
  );
}

function Field({ label, type = "text", value, onChange, required }) {
  return (
    <div>
      <label className="block text-sm font-medium text-slate-600 mb-1.5">{label}</label>
      <input
        type={type}
        required={required}
        value={value}
        onChange={onChange}
        className="w-full rounded-lg border border-slate-300 px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-brand-500"
      />
    </div>
  );
}
