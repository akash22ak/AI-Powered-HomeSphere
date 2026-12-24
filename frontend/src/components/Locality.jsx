import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Car, Flower2, ShieldCheck, Star, ThumbsDown, ThumbsUp, Utensils } from "lucide-react";
import * as api from "../api/client";
import { useAuth } from "../context/AuthContext";

const FEATURES = [
  { key: "connectivity", label: "Connectivity", icon: Car },
  { key: "lifestyle", label: "Lifestyle", icon: Utensils },
  { key: "safety", label: "Safety", icon: ShieldCheck },
  { key: "green_area", label: "Green Area", icon: Flower2 },
];
const LIKES = [
  "Good Public Transport", "Good Schools are nearby", "No Traffic Jams", "Easy Cab/Auto Availability",
  "Markets at a walkable distance", "Well-maintained Roads",
];
const DISLIKES = ["No Metro Connectivity", "No Parks/Parks not maintained", "Traffic Jams", "Poor Roads", "Water Shortage"];
const SORTS = {
  recent: { label: "Recent First", compare: () => 0 }, // the API already sends newest first
  high: { label: "Highest First", compare: (a, b) => b.rating - a.rating },
  low: { label: "Lowest First", compare: (a, b) => a.rating - b.rating },
};

// Renders two sections, so the page passes the ids its tabs scroll to.
export default function Locality({ city, locality, reviewsId, exploreId, sectionClass }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [info, setInfo] = useState(null);
  const [failed, setFailed] = useState(false);
  const [writing, setWriting] = useState(false);
  const [sort, setSort] = useState("recent");
  const [showAll, setShowAll] = useState(false);
  const place = `${locality}, ${city}`;

  const load = useCallback(
    () =>
      api
        .getLocality(city, locality)
        .then(({ data }) => setInfo(data))
        .catch(() => setFailed(true)),
    [city, locality]
  );

  useEffect(() => {
    load();
  }, [load]);

  if (!info) {
    return (
      <section id={reviewsId} className={sectionClass}>
        <p className="text-slate-500">{failed ? "Locality information couldn't be loaded." : "Loading locality…"}</p>
      </section>
    );
  }

  const canReview = !user || user.role === "buyer" || user.role === "seller";
  const mine = info.reviews.find((r) => r.user_id === user?.user_id);
  const reviews = [...info.reviews].sort(SORTS[sort].compare);
  const total = info.reviews.length;
  const likeCount = info.reviews.reduce((n, r) => n + r.likes.length, 0);
  const mentions = likeCount + info.reviews.reduce((n, r) => n + r.dislikes.length, 0);
  const positive = mentions ? Math.round((likeCount / mentions) * 100) : 0;

  const handleWrite = () => {
    if (user) setWriting(true);
    else navigate(`/login?next=${encodeURIComponent(location.pathname)}`);
  };

  const handleDelete = async (review) => {
    if (!window.confirm("Delete this review?")) return;
    try {
      await api.deleteReview(review.review_id);
    } catch (err) {
      window.alert(api.errorMessage(err, "Could not delete the review."));
    }
    load();
  };

  return (
    <>
      <section id={reviewsId} className={sectionClass}>
        <div className="flex flex-wrap items-start justify-between gap-3 mb-6">
          <div>
            <h2 className="text-xl font-bold text-slate-900">Society / Locality Reviews</h2>
            <p className="text-sm text-slate-500">for {place}</p>
          </div>
          {canReview && !writing && (
            <button onClick={handleWrite} className="px-4 py-2 rounded bg-brand-600 text-white font-semibold hover:bg-brand-700 transition">
              {mine ? "Edit your review" : "Review this locality"}
            </button>
          )}
        </div>

        {writing && (
          <ReviewForm city={city} locality={locality} review={mine} onCancel={() => setWriting(false)} onSaved={() => { setWriting(false); load(); }} />
        )}

        {total === 0 ? (
          <p className="text-slate-500">No reviews yet. If you know {locality}, be the first to review it.</p>
        ) : (
          <>
            <div className="border border-slate-200 rounded-lg p-6 grid md:grid-cols-[260px_1fr] gap-8">
              <div className="text-center md:border-r border-slate-200 md:pr-8">
                <p className="text-4xl font-semibold text-slate-900">{info.rating.toFixed(1)}<span className="text-base text-slate-400">/ 5</span></p>
                <Stars value={info.rating} />
                <p className="mt-2 font-semibold text-slate-600">Average Rating</p>
                <p className="text-sm text-slate-400 mb-4">({total} total review{total === 1 ? "" : "s"})</p>
                {[5, 4, 3, 2, 1].map((n) => (
                  <div key={n} className="flex items-center gap-3 mb-2 text-sm text-slate-600">
                    <div className="flex-1 h-2 bg-slate-200">
                      <div className="h-full bg-brand-600" style={{ width: `${((info.stars[n] || 0) / total) * 100}%` }} />
                    </div>
                    <span className="flex items-center gap-1">{n} <Star className="w-3.5 h-3.5 fill-slate-700 text-slate-700" /></span>
                  </div>
                ))}
              </div>
              <div>
                <h3 className="font-semibold text-slate-900 mb-4">Ratings by features</h3>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-7">
                  {FEATURES.map(({ key, label, icon: Icon }) => (
                    <div key={key} className="flex items-center gap-3">
                      <Ring value={info.features[key]}><Icon className="w-5 h-5 text-brand-700" /></Ring>
                      <div>
                        <p className="font-semibold text-slate-900 text-sm">{label}</p>
                        <p className="text-sm">{info.features[key].toFixed(1)} out of 5</p>
                      </div>
                    </div>
                  ))}
                </div>
                {mentions > 0 && (
                  <>
                    <h3 className="font-semibold text-slate-900 mb-3">Popular Mentions</h3>
                    <div className="flex items-center gap-3 mb-5">
                      <div className="flex-1 h-4 flex bg-rose-200"><div className="bg-emerald-200" style={{ width: `${positive}%` }} /></div>
                      <span className="text-sm font-semibold text-emerald-700">{positive}% Positive Mentions</span>
                    </div>
                    <TagRow icon={<ThumbsUp className="w-5 h-5" />} label="Likes" tags={info.likes} />
                    <TagRow icon={<ThumbsDown className="w-5 h-5" />} label="Dislikes" tags={info.dislikes} />
                  </>
                )}
              </div>
            </div>

            <h3 className="text-lg font-bold text-slate-900 mt-10 mb-4">What people say</h3>
            <div className="flex flex-wrap gap-3 mb-5">
              {Object.entries(SORTS).map(([key, { label }]) => (
                <button
                  key={key}
                  onClick={() => setSort(key)}
                  aria-pressed={sort === key}
                  className={`px-4 py-1.5 rounded-full border text-sm transition ${
                    sort === key ? "border-brand-400 bg-brand-50 font-semibold text-slate-900" : "border-slate-200 text-slate-600 hover:border-slate-400"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {(showAll ? reviews : reviews.slice(0, 6)).map((r) => (
                <div key={r.review_id} className="border border-slate-200 rounded p-4 text-sm">
                  <div className="flex justify-between items-center">
                    <span className={`px-2 py-0.5 rounded font-bold text-white ${r.rating >= 4 ? "bg-emerald-700" : r.rating >= 3 ? "bg-amber-600" : "bg-rose-600"}`}>
                      {r.rating.toFixed(1)} ★
                    </span>
                    <span className="text-slate-400">{api.formatDate(r.created_at)}</span>
                  </div>
                  <p className="mt-2 font-semibold text-slate-800">{r.reviewer}</p>
                  {r.likes.length > 0 && <Points title="Positives" text={r.likes.join(", ")} />}
                  {r.dislikes.length > 0 && <Points title="Negatives" text={r.dislikes.join(", ")} />}
                  {r.comment && <p className="mt-3 text-slate-600 whitespace-pre-line">{r.comment}</p>}
                  {(user?.role === "admin" || r === mine) && (
                    <button onClick={() => handleDelete(r)} className="mt-3 text-rose-600 hover:underline">Delete</button>
                  )}
                </div>
              ))}
            </div>
            {total > 6 && !showAll && (
              <button onClick={() => setShowAll(true)} className="mt-5 px-4 py-2 rounded border border-brand-600 text-brand-700 font-semibold hover:bg-brand-50">
                View all {total} reviews
              </button>
            )}
          </>
        )}
      </section>

      <section id={exploreId} className={sectionClass}>
        <h2 className="text-xl font-bold text-slate-900">Explore {locality}</h2>
        <p className="text-sm text-slate-500 mb-5">Based on properties listed on HomeSphere right now</p>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <Fact label="Homes for sale" value={info.listings_for_sale} />
          <Fact label="Average price / sqft" value={info.avg_price_per_sqft ? `₹${api.formatINR(info.avg_price_per_sqft)}` : "—"} />
          <Fact label="Homes for rent" value={info.listings_for_rent} />
          <Fact label="Average rent" value={info.avg_rent ? `₹${api.formatINR(info.avg_rent)}/mo` : "—"} />
        </div>
        <Link to={`/browse?q=${encodeURIComponent(place)}`} className="inline-block mt-5 font-semibold text-brand-700 hover:underline">
          See all properties in {locality}
        </Link>
      </section>
    </>
  );
}

function ReviewForm({ city, locality, review, onSaved, onCancel }) {
  const [form, setForm] = useState({
    connectivity: 0, lifestyle: 0, safety: 0, green_area: 0, likes: [], dislikes: [], comment: "",
    ...(review && {
      connectivity: review.connectivity, lifestyle: review.lifestyle, safety: review.safety, green_area: review.green_area,
      likes: review.likes, dislikes: review.dislikes, comment: review.comment || "",
    }),
  });
  const [state, setState] = useState({ loading: false, error: "" });

  const toggleTag = (field, tag) =>
    setForm({ ...form, [field]: form[field].includes(tag) ? form[field].filter((t) => t !== tag) : [...form[field], tag] });

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (FEATURES.some(({ key }) => !form[key])) {
      setState({ loading: false, error: "Give all four features a rating." });
      return;
    }
    setState({ loading: true, error: "" });
    try {
      await api.saveReview({ city, locality, ...form });
      onSaved();
    } catch (err) {
      setState({ loading: false, error: api.errorMessage(err, "Could not save your review.") });
    }
  };

  return (
    <form onSubmit={handleSubmit} className="mb-8 border border-slate-200 rounded-lg p-5 space-y-5 bg-slate-50">
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {FEATURES.map(({ key, label }) => (
          <div key={key} role="group" aria-label={label}>
            <p className="text-sm font-semibold text-slate-700 mb-1">{label}</p>
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" aria-label={`${n} of 5`} aria-pressed={form[key] === n} onClick={() => setForm({ ...form, [key]: n })}>
                <Star className={`w-7 h-7 ${n <= form[key] ? "fill-emerald-500 text-emerald-500" : "text-slate-300"}`} />
              </button>
            ))}
          </div>
        ))}
      </div>
      {[["likes", "What's good?", LIKES], ["dislikes", "What's not?", DISLIKES]].map(([field, title, tags]) => (
        <div key={field}>
          <p className="text-sm font-semibold text-slate-700 mb-2">{title}</p>
          <div className="flex flex-wrap gap-2">
            {tags.map((tag) => (
              <button
                key={tag}
                type="button"
                aria-pressed={form[field].includes(tag)}
                onClick={() => toggleTag(field, tag)}
                className={`px-3 py-1.5 rounded border text-sm transition ${
                  form[field].includes(tag) ? "bg-brand-600 border-brand-600 text-white" : "bg-white border-slate-300 text-slate-600 hover:border-slate-500"
                }`}
              >
                {tag}
              </button>
            ))}
          </div>
        </div>
      ))}
      <label className="block text-sm font-semibold text-slate-700">
        Anything else? (optional)
        <textarea
          rows={3}
          maxLength={1000}
          value={form.comment}
          onChange={(e) => setForm({ ...form, comment: e.target.value })}
          className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal focus:outline-none focus:ring-2 focus:ring-brand-500"
        />
      </label>
      <p className="text-xs text-slate-500">Your name is shown with your review.</p>
      {state.error && <p className="text-sm text-rose-600">{state.error}</p>}
      <div className="flex gap-3">
        <button type="submit" disabled={state.loading} className="px-5 py-2 rounded bg-brand-600 text-white font-semibold hover:bg-brand-700 disabled:opacity-60">
          {state.loading ? "Saving…" : "Save Review"}
        </button>
        <button type="button" onClick={onCancel} className="px-4 py-2 text-slate-600 hover:text-slate-900">Cancel</button>
      </div>
    </form>
  );
}

function Stars({ value }) {
  return (
    <div className="flex justify-center gap-1 mt-2" aria-hidden="true">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} className={`w-5 h-5 ${n <= Math.round(value) ? "fill-emerald-500 text-emerald-500" : "text-slate-300"}`} />
      ))}
    </div>
  );
}

function Ring({ value, children }) {
  const length = 2 * Math.PI * 20;
  return (
    <div className="relative w-12 h-12 shrink-0 flex items-center justify-center">
      <svg viewBox="0 0 48 48" className="absolute inset-0 -rotate-90" aria-hidden="true">
        <circle cx="24" cy="24" r="20" fill="none" strokeWidth="3" className="stroke-slate-200" />
        <circle cx="24" cy="24" r="20" fill="none" strokeWidth="3" strokeDasharray={`${(value / 5) * length} ${length}`} className="stroke-brand-600" />
      </svg>
      {children}
    </div>
  );
}

function TagRow({ icon, label, tags }) {
  if (!tags.length) return null;
  return (
    <div className="flex gap-4 mb-3">
      <p className="w-24 shrink-0 flex items-center gap-2 h-8 text-slate-600">{icon} {label}</p>
      <div className="flex flex-wrap gap-2">
        {tags.map(({ tag, count }) => <span key={tag} className="px-2 py-1.5 bg-slate-100 text-sm text-slate-800">{tag} ({count})</span>)}
      </div>
    </div>
  );
}

function Points({ title, text }) {
  return (
    <div className="mt-3">
      <p className="text-xs font-semibold uppercase text-slate-400">{title}</p>
      <p className="text-slate-700">{text}</p>
    </div>
  );
}

function Fact({ label, value }) {
  return (
    <div className="border border-slate-200 rounded-lg p-4">
      <p className="text-xl font-bold text-slate-900">{value}</p>
      <p className="text-sm text-slate-500">{label}</p>
    </div>
  );
}
