import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Eye, Heart, ImagePlus, Pencil, PhoneCall, Plus, Sparkles, X } from "lucide-react";
import * as api from "../api/client";
import { BASIC, LIFESTYLE } from "../amenities";
import Badge from "../components/Badge";
import MyReports from "../components/MyReports";
import PriceGuide from "../components/PriceGuide";

const MAX_PHOTOS = 10;
const MAX_PLANS = 10;
const MAX_HIGHLIGHTS = 5;

const EMPTY = {
  listing_type: "sale", city: "", locality: "", address: "", bhk: 2, area_sqft: 1000,
  property_type: "apartment", description: "", sale_price: "", year_of_construction: "",
  monthly_rent: "", security_deposit: "", furnishing_status: "unfurnished",
  project_name: "", builder_name: "", highlights: "", amenities: [], possession_status: "", possession_date: "",
  rera_number: "", no_brokerage: false,
};

const toForm = (p) => ({
  ...Object.fromEntries(
    Object.entries({ ...EMPTY, ...p, ...p.sale_detail, ...p.rental_detail })
      .filter(([key]) => key in EMPTY)
      .map(([key, value]) => [key, value ?? ""])
  ),
  highlights: p.highlights.join("\n"),
  possession_date: p.possession_date?.slice(0, 7) || "", // the picker works in months
});

const lines = (text) => text.split("\n").map((line) => line.trim()).filter(Boolean);

const number = (value) => (value === "" ? null : Number(value));

const toPayload = (form, original) => {
  const plot = form.property_type === "plot";
  const payload = {
    listing_type: form.listing_type,
    city: form.city.trim(), locality: form.locality.trim(), address: form.address.trim(),
    bhk: plot ? null : number(form.bhk), area_sqft: number(form.area_sqft),
    property_type: form.property_type, description: form.description,
    project_name: form.project_name, builder_name: form.builder_name, highlights: lines(form.highlights),
    amenities: form.amenities, possession_status: form.possession_status || null,
    possession_date: form.possession_date ? `${form.possession_date}-01` : null,
    rera_number: form.rera_number, no_brokerage: form.no_brokerage,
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

const isOpen = (p) => p.status === "available" || p.status === "held";
// The seller has to say whether it is still available.
const isAsked = (p) => isOpen(p) && (p.review_status === "expired" || (p.review_status === "live" && p.reminded_at != null));

const count = (n, word) => `${api.formatINR(n)} ${word}${n === 1 ? "" : "s"}`;

const isDown = (p) => isOpen(p) && ["withdrawn", "taken_down"].includes(p.review_status);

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

  const current = listings.filter((p) => isOpen(p) && !isDown(p)).toSorted((a, b) => isAsked(b) - isAsked(a));
  const takenDown = listings.filter(isDown).toSorted((a, b) => new Date(b.taken_down_at) - new Date(a.taken_down_at));
  const closed = listings.filter((p) => !isOpen(p));
  const card = (p) => (
    <ListingCard
      key={p.property_id}
      listing={p}
      onEdit={() => { setMessage({ type: "", text: "" }); setEditing(p); }}
      onRun={run}
      onWithdraw={() => handleWithdraw(p)}
    />
  );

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

      {current.length > 0 && <Totals listings={current} />}

      <section className="mb-10">
        <h2 className="font-display font-bold text-slate-800 mb-3">Property Taken Down ({takenDown.length})</h2>
        <div className="space-y-4">
          {takenDown.map(card)}
          {takenDown.length === 0 && <p className="text-slate-400 text-sm">None of your properties is taken down.</p>}
        </div>
      </section>

      <h2 className="font-display font-bold text-slate-800 mb-3">Your Properties ({current.length})</h2>
      <div className="space-y-4">
        {current.map(card)}
        {current.length === 0 && <p className="text-slate-400 text-sm">You have nothing on the site right now.</p>}
      </div>

      <section className="mt-10">
        <h2 className="font-display font-bold text-slate-800 mb-3">Sold and Rented ({closed.length})</h2>
        <div className="space-y-4">
          {closed.map(card)}
          {closed.length === 0 && <p className="text-slate-400 text-sm">Nothing sold or rented yet.</p>}
        </div>
      </section>

      <MyReports />
    </div>
  );
}

// How buyers respond to everything that is on the site now.
function Totals({ listings }) {
  const sum = (key) => api.formatINR(listings.reduce((total, p) => total + p[key], 0));
  const tiles = [
    ["Views in the last 7 days", sum("views_week")], ["Views in total", sum("views")],
    ["Times shortlisted", sum("shortlisted")], ["Call requests open", sum("open_leads")],
  ];
  return (
    <section aria-label="How your properties are doing" className="mb-10">
      <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {tiles.map(([label, value]) => (
          <div key={label} className="flex flex-col-reverse bg-white border border-slate-200 rounded-xl p-4">
            <dt className="text-sm text-slate-500">{label}</dt>
            <dd className="text-2xl font-bold text-slate-800">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-xs text-slate-400">For the properties you have on the site now. Your own visits, agents and admins aren't counted.</p>
    </section>
  );
}

function ListingCard({ listing: p, onEdit, onRun, onWithdraw }) {
  const open = isOpen(p);
  const down = isDown(p);
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap sm:flex-nowrap gap-4">
      <div className="w-28 h-20 shrink-0 rounded-lg overflow-hidden bg-slate-100 flex items-center justify-center text-xs text-slate-400">
        {p.photos[0] ? <img src={api.photoUrl(p.photos[0])} alt="" className="w-full h-full object-cover" /> : "No photos"}
      </div>
      <div className="flex-1 min-w-0">
        <Link to={`/property/${p.property_id}`} className="font-semibold text-slate-800 hover:underline">{api.propertyTitle(p)}</Link>
        <p className="text-sm text-slate-500">
          {api.priceText(p)} · For {p.listing_type}
        </p>
        <p className="text-xs text-slate-400">
          Posted {api.formatDate(p.created_at)} · Agent: {p.agent ? [p.agent.name, p.agent.phone].filter(Boolean).join(", ") : "not chosen yet"}
        </p>
        <div className="mt-2"><Badge status={open ? p.review_status : p.status} /></div>
        <p className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-600">
          <span className="flex items-center gap-1.5"><Eye className="w-4 h-4 text-slate-400" /> {count(p.views, "view")}{p.views > 0 && ` (${p.views_week} in the last 7 days)`}</span>
          <span className="flex items-center gap-1.5"><Heart className="w-4 h-4 text-slate-400" /> {p.shortlisted} shortlisted</span>
          <span className="flex items-center gap-1.5"><PhoneCall className="w-4 h-4 text-slate-400" /> {count(p.callers, "buyer")} asked for a call{open && p.open_leads > 0 && `, ${p.open_leads} open`}</span>
        </p>
        {p.deal && (
          <p className="mt-2 text-sm text-emerald-800 bg-emerald-50 rounded-lg px-3 py-2">
            {p.listing_type === "sale" ? "Sold" : "Rented"} to {p.deal.buyer_name || "a buyer"} for ₹{api.formatINR(p.deal.final_price)}
            {p.listing_type === "rent" && "/mo"} on {api.formatDate(p.deal.transaction_date)}
          </p>
        )}
        {(down || p.review_note) && (
          <p className="mt-2 text-sm text-rose-700 bg-rose-50 rounded-lg px-3 py-2">
            {down && `Taken down ${p.review_status === "taken_down" ? "by an admin" : "by you"}${p.taken_down_at ? ` on ${api.formatDate(p.taken_down_at)}` : ""}. `}
            {p.review_note && `Admin's note: ${p.review_note}`}
          </p>
        )}
        {isAsked(p) && (
          <div className="mt-2 flex flex-wrap items-center gap-3 text-sm text-amber-900 bg-amber-50 rounded-lg px-3 py-2">
            <span className="flex-1 min-w-48">
              {p.review_status === "expired" ? "Hidden from buyers, as you didn't confirm it's still available." : `Is this still available? Confirm by ${api.formatDate(new Date(p.reminded_at).getTime() + 7 * 864e5)}, or it will be hidden.`}
            </span>
            <button onClick={() => onRun(() => api.confirmListing(p.property_id), "Thanks. Your listing stays on the site for another 30 days.")} className="px-3 py-1.5 rounded-lg bg-brand-600 text-white font-semibold hover:bg-brand-700 transition">
              Still available
            </button>
          </div>
        )}
      </div>
      {open && (
        <div className="flex sm:flex-col gap-2 shrink-0">
          <SmallButton onClick={onEdit}><Pencil className="w-4 h-4" /> Edit</SmallButton>
          {(down || p.review_status === "rejected") && (
            <SmallButton onClick={() => onRun(() => api.relistListing(p.property_id), "Sent for approval.")}>
              {p.review_status === "withdrawn" ? "List again" : "Resubmit"}
            </SmallButton>
          )}
          {!down && <SmallButton onClick={onWithdraw}>Take down</SmallButton>}
        </div>
      )}
    </div>
  );
}

function ListingForm({ listing, onSaved, onCancel }) {
  const [form, setForm] = useState(listing ? toForm(listing) : EMPTY);
  const [photos, setPhotos] = useState(listing?.photos || []);
  const [files, setFiles] = useState([]);
  const [plans, setPlans] = useState(listing?.floor_plans || []);
  const [newPlans, setNewPlans] = useState([]);
  const [status, setStatus] = useState({ loading: false, error: "" });
  const picker = useRef(null);
  const [ai, setAi] = useState({ enabled: false, loading: false, error: "", before: null }); // before: the text a draft replaced

  useEffect(() => {
    api.aiEnabled().then((enabled) => setAi((current) => ({ ...current, enabled })));
  }, []);

  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const plot = form.property_type === "plot";
  const priceField = form.listing_type === "sale" ? "sale_price" : "monthly_rent";

  // The seller's own words go along as notes, and Undo brings them back.
  const handleDraft = async () => {
    const before = form.description;
    setAi({ ...ai, loading: true, error: "" });
    try {
      const { address: _, sale_detail: sale, rental_detail: rental, ...facts } = toPayload(form, listing);
      const { data } = await api.draftDescription({
        ...facts, year_of_construction: sale?.year_of_construction, furnishing_status: rental?.furnishing_status,
      });
      setForm((current) => ({ ...current, description: data.description }));
      setAi({ enabled: true, loading: false, error: "", before });
    } catch (err) {
      setAi({ ...ai, loading: false, error: api.errorMessage(err, "Could not write a draft.") });
    }
  };

  const handleUndoDraft = () => {
    setForm({ ...form, description: ai.before });
    setAi({ ...ai, before: null });
  };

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

  const handleDeletePlan = async (plan) => {
    if (!window.confirm("Delete this floor plan?")) return;
    try {
      const { data } = await api.deleteFloorPlan(listing.property_id, plan.plan_id);
      setPlans(data.floor_plans);
    } catch (err) {
      setStatus({ loading: false, error: api.errorMessage(err, "Could not delete the floor plan.") });
    }
  };

  const setPlan = (index, change) => setNewPlans(newPlans.map((p, i) => (i === index ? { ...p, ...change } : p)));

  const toggleAmenity = (name) =>
    setForm({
      ...form,
      amenities: form.amenities.includes(name) ? form.amenities.filter((a) => a !== name) : [...form.amenities, name],
    });

  const handleSubmit = async (e) => {
    e.preventDefault();
    const highlights = lines(form.highlights);
    if (highlights.length > MAX_HIGHLIGHTS || highlights.some((h) => h.length > 120)) {
      setStatus({ loading: false, error: `Give up to ${MAX_HIGHLIGHTS} highlights, each under 120 characters.` });
      return;
    }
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
      for (const { bedrooms, area_sqft, price, file } of plot ? [] : newPlans) {
        ({ data: saved } = await api.addFloorPlan(saved.property_id, { bedrooms, area_sqft, price, file }));
      }
    } catch (err) {
      // The listing itself is saved, so go back to the list rather than risk posting it twice.
      onSaved({ type: "error", text: `Listing saved, but not every photo or floor plan: ${api.errorMessage(err, "upload failed.")} Use Edit to add what's missing.` });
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

        <PriceGuide
          home={{
            listing_type: form.listing_type, city: form.city.trim(), locality: form.locality.trim(),
            property_type: form.property_type, bhk: plot ? null : number(form.bhk), area_sqft: number(form.area_sqft),
            furnishing_status: form.listing_type === "rent" && !plot ? form.furnishing_status : null,
            year_of_construction: form.listing_type === "sale" && !plot ? number(form.year_of_construction) : null,
            property_id: listing?.property_id,
          }}
          onUse={(amount) => setForm({ ...form, [priceField]: amount })}
        />

        {ai.enabled && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <button
              type="button"
              onClick={handleDraft}
              disabled={ai.loading || !form.city.trim()}
              className="flex items-center gap-1.5 font-medium text-brand-700 hover:underline disabled:text-slate-400 disabled:no-underline"
            >
              <Sparkles className="w-4 h-4" /> {ai.loading ? "Writing…" : "Write the description with AI"}
            </button>
            {ai.before !== null && <button type="button" onClick={handleUndoDraft} className="text-slate-500 hover:text-slate-800 underline">Undo</button>}
            <span className="text-xs text-slate-500">
              {ai.before !== null
                ? "Check that every detail is true before you post it."
                : "Uses what you've filled in, including the details further down. Add your own notes first for a better draft."}
            </span>
            {ai.error && <p role="alert" className="w-full text-rose-600">{ai.error}</p>}
          </div>
        )}

        <label className="block text-sm font-medium text-slate-600">
          Description
          <textarea
            value={form.description}
            onChange={set("description")}
            readOnly={ai.loading}
            rows={ai.before !== null ? 8 : 4}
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

        <h2 className="pt-4 border-t border-slate-200 font-bold text-slate-800">
          Property page details <span className="font-normal text-sm text-slate-400">(optional, but they help buyers decide)</span>
        </h2>

        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Project or Building Name" value={form.project_name} onChange={set("project_name")} maxLength={150} />
          <Field label="Builder" value={form.builder_name} onChange={set("builder_name")} maxLength={150} />
          <Select
            label="Possession" value={form.possession_status} onChange={set("possession_status")}
            options={[["", "Not specified"], ["ready", "Ready to move"], ["under_construction", "Under construction"]]}
          />
          <Field
            label={form.possession_status === "under_construction" ? "Possession By" : "Completed In"}
            type="month" placeholder="YYYY-MM" pattern="[0-9]{4}-(0[1-9]|1[0-2])" value={form.possession_date} onChange={set("possession_date")}
          />
          <Field label="RERA Registration No." value={form.rera_number} onChange={set("rera_number")} maxLength={50} />
          <label className="flex items-center gap-2 sm:mt-7 text-sm font-medium text-slate-600">
            <input type="checkbox" checked={form.no_brokerage} onChange={(e) => setForm({ ...form, no_brokerage: e.target.checked })} className="w-4 h-4 accent-brand-600" />
            No brokerage
          </label>
        </div>

        <label className="block text-sm font-medium text-slate-600">
          Why choose this property? <span className="font-normal text-slate-400">One point per line, up to {MAX_HIGHLIGHTS}</span>
          <textarea
            value={form.highlights}
            onChange={set("highlights")}
            rows={3}
            placeholder={"Only 42 homes in the building\nFive minutes from the metro"}
            className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal focus:outline-none focus:ring-2 focus:ring-brand-500"
          />
        </label>

        <fieldset>
          <legend className="text-sm font-medium text-slate-600 mb-2">Amenities</legend>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-1.5">
            {[...BASIC.map((a) => a.name), ...LIFESTYLE.flatMap((g) => g.names)].map((name) => (
              <label key={name} className="flex items-center gap-2 text-sm text-slate-600">
                <input type="checkbox" checked={form.amenities.includes(name)} onChange={() => toggleAmenity(name)} className="w-4 h-4 accent-brand-600" />
                {name}
              </label>
            ))}
          </div>
        </fieldset>

        {!plot && (
          <div>
            <p className="text-sm font-medium text-slate-600 mb-2">Floor Plans ({plans.length + newPlans.length}/{MAX_PLANS})</p>
            <div className="space-y-3">
              {plans.map((plan) => (
                <div key={plan.plan_id} className="flex items-center justify-between gap-3 text-sm bg-slate-50 rounded-lg px-3 py-2">
                  <span>{plan.bedrooms} bedroom(s) · {plan.area_sqft} sqft · {api.shortPrice(plan.price)}{plan.url ? " · with drawing" : ""}</span>
                  <button type="button" onClick={() => handleDeletePlan(plan)} className="text-rose-600 hover:underline">Delete</button>
                </div>
              ))}
              {newPlans.map((plan, index) => (
                <div key={plan.key} className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-slate-50 rounded-lg p-3">
                  <Field label="Bedrooms" type="number" min="1" max="20" required value={plan.bedrooms} onChange={(e) => setPlan(index, { bedrooms: e.target.value })} />
                  <Field label="Plan Area (sqft)" type="number" min="1" step="any" required value={plan.area_sqft} onChange={(e) => setPlan(index, { area_sqft: e.target.value })} />
                  <Field
                    label={form.listing_type === "rent" ? "Plan Rent (₹)" : "Plan Price (₹)"}
                    type="number" min="1" step="any" required value={plan.price} onChange={(e) => setPlan(index, { price: e.target.value })}
                  />
                  <label className="col-span-2 text-sm font-medium text-slate-600">
                    Drawing (optional)
                    <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setPlan(index, { file: e.target.files[0] })} className="mt-1.5 block w-full text-sm font-normal" />
                  </label>
                  <button type="button" onClick={() => setNewPlans(newPlans.filter((_, i) => i !== index))} className="self-end justify-self-end text-sm text-rose-600 hover:underline">
                    Remove
                  </button>
                </div>
              ))}
            </div>
            {plans.length + newPlans.length < MAX_PLANS && (
              <button
                type="button"
                onClick={() => setNewPlans([...newPlans, { key: Date.now(), bedrooms: form.bhk, area_sqft: form.area_sqft, price: "" }])}
                className="mt-3 flex items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline"
              >
                <Plus className="w-4 h-4" /> Add a floor plan
              </button>
            )}
          </div>
        )}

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
