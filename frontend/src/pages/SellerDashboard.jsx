import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ImagePlus, Pencil, Plus, X } from "lucide-react";
import * as api from "../api/client";
import Badge from "../components/Badge";

const MAX_PHOTOS = 10;

const EMPTY = {
  listing_type: "sale", city: "", locality: "", address: "", bhk: 2, area_sqft: 1000,
  property_type: "apartment", description: "", sale_price: "", year_of_construction: "",
  monthly_rent: "", security_deposit: "", furnishing_status: "unfurnished",
};

const toForm = (p) =>
  Object.fromEntries(
    Object.entries({ ...EMPTY, ...p, ...p.sale_detail, ...p.rental_detail })
      .filter(([key]) => key in EMPTY)
      .map(([key, value]) => [key, value ?? ""])
  );

const number = (value) => (value === "" ? null : Number(value));

const toPayload = (form, original) => {
  const plot = form.property_type === "plot";
  const payload = {
    listing_type: form.listing_type,
    city: form.city.trim(), locality: form.locality.trim(), address: form.address.trim(),
    bhk: plot ? null : number(form.bhk), area_sqft: number(form.area_sqft),
    property_type: form.property_type, description: form.description,
  };
  if (form.listing_type === "sale") {
    payload.sale_detail = {
      sale_price: Number(form.sale_price),
      year_of_construction: plot ? null : number(form.year_of_construction),
    };
  } else {
    payload.rental_detail = {
      monthly_rent: Number(form.monthly_rent),
      security_deposit: number(form.security_deposit),
      furnishing_status: form.furnishing_status || null,
      available_from: original?.rental_detail?.available_from ?? null, // not on the form; keep it
    };
  }
  return payload;
};

export default function SellerDashboard() {
  const [listings, setListings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null); // null, "new", or the listing being edited
  const [message, setMessage] = useState({ type: "", text: "" });

  const load = async () => {
    try {
      const { data } = await api.sellerListings();
      setListings(data);
    } catch (err) {
      setMessage({ type: "error", text: api.errorMessage(err, "Could not load your listings.") });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  // Opening or leaving the form swaps the whole page, so start at the top.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [editing]);

  const run = async (action, text) => {
    try {
      await action();
      setMessage({ type: "success", text });
    } catch (err) {
      setMessage({ type: "error", text: api.errorMessage(err, "That didn't work — please try again.") });
    }
    await load();
  };

  const handleWithdraw = (p) => {
    const waiting = p.open_leads ? ` ${p.open_leads} waiting buyer(s) will be told it's no longer available.` : "";
    if (window.confirm(`Take this listing down?${waiting}`)) {
      run(() => api.withdrawListing(p.property_id), "Listing taken down.");
    }
  };

  const handleSaved = async (result) => {
    setEditing(null);
    setMessage(result);
    await load();
  };

  if (loading) return <div className="max-w-4xl mx-auto px-6 py-16 text-slate-500">Loading…</div>;

  if (editing) {
    return <ListingForm listing={editing === "new" ? null : editing} onSaved={handleSaved} onCancel={() => { setEditing(null); load(); }} />;
  }

  return (
    <div className="max-w-4xl mx-auto px-6 py-10">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-8">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-800 mb-1">My Listings</h1>
          <p className="text-slate-500">New and changed listings go live once an admin approves them.</p>
        </div>
        <button
          onClick={() => { setMessage({ type: "", text: "" }); setEditing("new"); }}
          className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-brand-600 text-white font-semibold hover:bg-brand-700 transition"
        >
          <Plus className="w-5 h-5" /> Post Property
        </button>
      </div>

      {message.text && (
        <p className={`text-sm mb-4 ${message.type === "error" ? "text-rose-600" : "text-emerald-600"}`}>{message.text}</p>
      )}

      <div className="space-y-4">
        {listings.map((p) => {
          const open = p.status === "available" || p.status === "held";
          const canRelist = p.review_status === "withdrawn" || p.review_status === "rejected";
          return (
            <div key={p.property_id} className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap sm:flex-nowrap gap-4">
              <div className="w-28 h-20 shrink-0 rounded-lg overflow-hidden bg-slate-100 flex items-center justify-center text-xs text-slate-400">
                {p.photos[0] ? <img src={api.photoUrl(p.photos[0])} alt="" className="w-full h-full object-cover" /> : "No photos"}
              </div>
              <div className="flex-1 min-w-0">
                <Link to={`/property/${p.property_id}`} className="font-semibold text-slate-800 hover:underline">{api.propertyTitle(p)}</Link>
                <p className="text-sm text-slate-500">
                  {api.priceText(p)} · For {p.listing_type}{open && ` · ${p.open_leads} call request(s) open`}
                </p>
                <div className="mt-2"><Badge status={open ? p.review_status : p.status} /></div>
                {p.review_note && <p className="mt-2 text-sm text-rose-700 bg-rose-50 rounded-lg px-3 py-2">Admin's note: {p.review_note}</p>}
              </div>
              {open && (
                <div className="flex sm:flex-col gap-2 shrink-0">
                  <SmallButton onClick={() => { setMessage({ type: "", text: "" }); setEditing(p); }}><Pencil className="w-4 h-4" /> Edit</SmallButton>
                  {canRelist && (
                    <SmallButton onClick={() => run(() => api.relistListing(p.property_id), "Sent for approval.")}>
                      {p.review_status === "withdrawn" ? "List again" : "Resubmit"}
                    </SmallButton>
                  )}
                  {p.review_status !== "withdrawn" && <SmallButton onClick={() => handleWithdraw(p)}>Take down</SmallButton>}
                </div>
              )}
            </div>
          );
        })}
        {listings.length === 0 && <p className="text-slate-400 text-sm">You haven't posted anything yet.</p>}
      </div>
    </div>
  );
}

function ListingForm({ listing, onSaved, onCancel }) {
  const [form, setForm] = useState(listing ? toForm(listing) : EMPTY);
  const [photos, setPhotos] = useState(listing?.photos || []);
  const [files, setFiles] = useState([]);
  const [status, setStatus] = useState({ loading: false, error: "" });
  const picker = useRef(null);

  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const plot = form.property_type === "plot";

  const handlePick = (e) => {
    const picked = [...files, ...e.target.files];
    e.target.value = ""; // so the same file can be picked again after removing it
    if (photos.length + picked.length > MAX_PHOTOS) {
      setStatus({ loading: false, error: `A listing can have up to ${MAX_PHOTOS} photos.` });
      return;
    }
    setStatus({ loading: false, error: "" });
    setFiles(picked);
  };

  const handleDeletePhoto = async (photo) => {
    if (!window.confirm("Delete this photo?")) return;
    try {
      const { data } = await api.deletePhoto(listing.property_id, photo.photo_id);
      setPhotos(data.photos);
    } catch (err) {
      setStatus({ loading: false, error: api.errorMessage(err, "Could not delete the photo.") });
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setStatus({ loading: true, error: "" });
    let saved;
    try {
      const payload = toPayload(form, listing);
      ({ data: saved } = listing ? await api.updateListing(listing.property_id, payload) : await api.createProperty(payload));
    } catch (err) {
      setStatus({ loading: false, error: api.errorMessage(err, "Could not save the listing.") });
      return;
    }
    try {
      if (files.length) ({ data: saved } = await api.uploadPhotos(saved.property_id, files));
    } catch (err) {
      // The listing itself is saved, so go back to the list rather than risk posting it twice.
      onSaved({ type: "error", text: `Listing saved, but not the photos: ${api.errorMessage(err, "upload failed.")} Use Edit to add them again.` });
      return;
    }
    onSaved({ type: "success", text: saved.review_status === "pending" ? "Saved and sent for approval." : "Changes saved." });
  };

  return (
    <div className="max-w-3xl mx-auto px-6 py-10">
      <h1 className="font-display text-2xl font-bold text-slate-800 mb-1">{listing ? "Edit Listing" : "Post a Property"}</h1>
      <p className="text-slate-500 mb-8">
        {listing?.review_status === "live"
          ? "Price and deposit changes show straight away. Any other change needs approval again, and hides the listing until then."
          : "An admin checks every listing before it goes live."}
      </p>

      <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
        {!listing && (
          <div className="flex gap-2">
            {["sale", "rent"].map((t) => (
              <button
                type="button"
                key={t}
                onClick={() => setForm({ ...form, listing_type: t })}
                className={`px-4 py-2 rounded-lg text-sm font-semibold border transition ${
                  form.listing_type === t
                    ? "bg-brand-600 text-white border-brand-600"
                    : "bg-white text-slate-500 border-slate-300 hover:bg-slate-50"
                }`}
              >
                {t === "sale" ? "For Sale" : "For Rent"}
              </button>
            ))}
          </div>
        )}

        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="City" value={form.city} onChange={set("city")} required maxLength={100} />
          <Field label="Locality" value={form.locality} onChange={set("locality")} maxLength={150} />
        </div>
        <Field label="Address" value={form.address} onChange={set("address")} maxLength={255} />

        <div className="grid sm:grid-cols-3 gap-4">
          <Select
            label="Property Type" value={form.property_type} onChange={set("property_type")}
            options={[["apartment", "Apartment"], ["villa", "Villa"], ["independent_house", "Independent House"], ["plot", "Plot"]]}
          />
          <Field label="Area (sqft)" type="number" min="1" step="any" value={form.area_sqft} onChange={set("area_sqft")} />
          {!plot && <Field label="BHK" type="number" min="1" max="20" value={form.bhk} onChange={set("bhk")} />}
        </div>

        {form.listing_type === "sale" ? (
          <div className="grid sm:grid-cols-3 gap-4">
            <Field label="Sale Price (₹)" type="number" min="1" step="any" value={form.sale_price} onChange={set("sale_price")} required />
            {!plot && <Field label="Year Built" type="number" min="1800" max="2100" value={form.year_of_construction} onChange={set("year_of_construction")} />}
          </div>
        ) : (
          <div className="grid sm:grid-cols-3 gap-4">
            <Field label="Monthly Rent (₹)" type="number" min="1" step="any" value={form.monthly_rent} onChange={set("monthly_rent")} required />
            <Field label="Security Deposit (₹)" type="number" min="0" step="any" value={form.security_deposit} onChange={set("security_deposit")} />
            <Select
              label="Furnishing" value={form.furnishing_status} onChange={set("furnishing_status")}
              options={[["unfurnished", "Unfurnished"], ["semi_furnished", "Semi-furnished"], ["furnished", "Furnished"]]}
            />
          </div>
        )}

        <label className="block text-sm font-medium text-slate-600">
          Description
          <textarea
            value={form.description}
            onChange={set("description")}
            rows={4}
            className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal focus:outline-none focus:ring-2 focus:ring-brand-500"
          />
        </label>

        <div>
          <p className="text-sm font-medium text-slate-600 mb-1.5">Photos ({photos.length + files.length}/{MAX_PHOTOS})</p>
          <p className="text-xs text-slate-400 mb-3">JPG, PNG or WebP, up to 8 MB each. The first one is the cover.</p>
          <div className="flex flex-wrap gap-3">
            {photos.map((photo) => (
              <Thumb key={photo.photo_id} src={api.photoUrl(photo)} onRemove={() => handleDeletePhoto(photo)} />
            ))}
            {files.map((file, index) => (
              <FileThumb key={`${file.name}-${file.lastModified}-${index}`} file={file} onRemove={() => setFiles(files.filter((_, i) => i !== index))} />
            ))}
            <button
              type="button"
              onClick={() => picker.current.click()}
              className="w-28 h-20 rounded-lg border-2 border-dashed border-slate-300 text-slate-500 text-xs flex flex-col items-center justify-center gap-1 hover:border-brand-500 hover:text-brand-700 transition"
            >
              <ImagePlus className="w-5 h-5" /> Add photos
            </button>
            <input ref={picker} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={handlePick} />
          </div>
        </div>

        {status.error && <p className="text-sm text-rose-600">{status.error}</p>}

        <div className="flex gap-3">
          <button
            type="submit"
            disabled={status.loading}
            className="flex-1 py-3 rounded-lg bg-brand-600 text-white font-semibold hover:bg-brand-700 disabled:opacity-60 transition"
          >
            {status.loading ? "Saving…" : listing ? "Save Changes" : "Submit for Approval"}
          </button>
          <button type="button" onClick={onCancel} disabled={status.loading} className="px-5 rounded-lg text-slate-600 hover:bg-slate-100 transition">
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
}

function FileThumb({ file, onRemove }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    const url = URL.createObjectURL(file);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return <Thumb src={src} onRemove={onRemove} />;
}

function Thumb({ src, onRemove }) {
  return (
    <div className="relative w-28 h-20 rounded-lg overflow-hidden bg-slate-100">
      {src && <img src={src} alt="" className="w-full h-full object-cover" />}
      <button
        type="button"
        aria-label="Remove photo"
        onClick={onRemove}
        className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black/80"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}

function SmallButton({ children, ...props }) {
  return (
    <button
      {...props}
      className="flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-sm font-medium text-slate-600 hover:bg-slate-50 transition"
    >
      {children}
    </button>
  );
}

function Field({ label, ...input }) {
  return (
    <label className="block text-sm font-medium text-slate-600">
      {label}
      <input
        {...input}
        className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal focus:outline-none focus:ring-2 focus:ring-brand-500"
      />
    </label>
  );
}

function Select({ label, value, onChange, options }) {
  return (
    <label className="block text-sm font-medium text-slate-600">
      {label}
      <select
        value={value}
        onChange={onChange}
        className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal focus:outline-none focus:ring-2 focus:ring-brand-500"
      >
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
}
