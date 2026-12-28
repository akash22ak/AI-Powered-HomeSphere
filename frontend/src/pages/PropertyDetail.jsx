import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { CheckCircle2, ChevronLeft, ChevronRight, Heart, LayoutGrid, PhoneCall } from "lucide-react";
import * as api from "../api/client";
import { BASIC, LIFESTYLE } from "../amenities";
import { useAuth } from "../context/AuthContext";
import { useShortlist } from "../context/ShortlistContext";
import Badge from "../components/Badge";
import Costs from "../components/Costs";
import Locality from "../components/Locality";
import PropertyCard from "../components/PropertyCard";
import ShareReport from "../components/ShareReport";

const SECTION = "scroll-mt-36 py-10 border-b border-slate-200";
const sqm = (sqft) => (sqft * 0.092903).toFixed(2);
const browse = (params) => `/browse?${new URLSearchParams(params)}`;
const range = (values) => [Math.min(...values), Math.max(...values)];

// A new id gets a fresh page, so nothing carries over between properties.
const NOT_PUBLIC = {
  pending: "waiting for approval",
  rejected: "waiting for the seller to make a change",
  withdrawn: "taken down by the seller",
  taken_down: "taken down by an admin",
  expired: "hidden until the seller confirms it is still available",
};

export default function PropertyDetail() {
  const { id } = useParams();
  return <PropertyPage key={id} id={Number(id)} />;
}

function PropertyPage({ id }) {
  const [property, setProperty] = useState(null);
  const [similar, setSimilar] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    window.scrollTo(0, 0);
    api
      .getProperty(id)
      .then(({ data }) => {
        setProperty(data);
        if (data.review_status === "live") api.countView(id);
      })
      .catch(() => {}) // shown as "not available" below
      .finally(() => setLoading(false));
    api.similarProperties(id).then(({ data }) => setSimilar(data)).catch(() => {});
  }, [id]);

  if (loading) return <div className="max-w-6xl mx-auto px-6 py-16 text-slate-500">Loading…</div>;
  if (!property) return <div className="max-w-6xl mx-auto px-6 py-16 text-slate-500">This property isn't available.</div>;

  const { photos } = property;
  const hasPrice = property.listing_type === "sale" ? property.sale_detail : property.rental_detail;
  const sections = [
    photos.length > 0 && ["photos", "Photos"],
    ["floor-plan", "Floor Plan"],
    ["details", "Project Details"],
    hasPrice && ["costs", property.listing_type === "sale" ? "EMI & Costs" : "Costs"],
    ["reviews", "Society Reviews"],
    ["explore", "Explore Locality"],
    ["similar", "Recommendations"],
    ["faq", "FAQ"],
    ["builder", "Builder Details"],
  ].filter(Boolean);

  return (
    <div className="bg-white">
      <Hero property={property} />

      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        {property.review_status !== "live" && (
          <p className="mt-4 text-sm text-amber-800 bg-amber-50 rounded-lg px-4 py-3">
            Not public: this listing is {NOT_PUBLIC[property.review_status]}.
          </p>
        )}
        <Summary property={property} />
        {property.review_status === "live" && <ShareReport property={property} />}
      </div>

      <Tabs sections={sections} />

      <div className="max-w-6xl mx-auto px-4 sm:px-6 pb-12">
        {photos.length > 0 && <section id="photos" className={SECTION}><Gallery photos={photos} /></section>}
        <section id="floor-plan" className={SECTION}><FloorPlans property={property} /></section>
        <section id="details" className={SECTION}><Details property={property} /></section>
        {hasPrice && <section id="costs" className={SECTION}><Costs property={property} /></section>}
        {property.locality ? (
          <Locality city={property.city} locality={property.locality} reviewsId="reviews" exploreId="explore" sectionClass={SECTION} />
        ) : (
          <>
            <EmptySection id="reviews" title="Society Reviews">The seller hasn't given a locality, so there are no reviews to show.</EmptySection>
            <EmptySection id="explore" title="Explore Locality">The seller hasn't given a locality for this property.</EmptySection>
          </>
        )}
        {similar.length > 0 ? (
          <section id="similar" className={SECTION}>
            <h2 className="text-xl font-bold text-slate-900 mb-5">Similar Properties</h2>
            <div className="flex gap-4 overflow-x-auto pb-4 -mx-1 px-1">
              {similar.map((p) => <div key={p.property_id} className="w-60 shrink-0"><PropertyCard property={p} /></div>)}
            </div>
          </section>
        ) : (
          <EmptySection id="similar" title="Similar Properties">No similar properties in {property.city} right now.</EmptySection>
        )}
        <section id="faq" className={SECTION}><Faq property={property} /></section>
        {property.builder_name ? (
          <section id="builder" className={SECTION}>
            <h2 className="text-xl font-bold text-slate-900 mb-3">Builder Details</h2>
            <p className="font-semibold text-slate-800">{property.builder_name}</p>
            <p className="text-sm text-slate-500">
              {[property.project_name && `Project: ${property.project_name}`, property.rera_number && `RERA registration: ${property.rera_number}`]
                .filter(Boolean).join(" · ") || "As given by the seller."}
            </p>
          </section>
        ) : (
          <EmptySection id="builder" title="Builder Details">The seller hasn't added builder details.</EmptySection>
        )}
      </div>
    </div>
  );
}

function EmptySection({ id, title, children }) {
  return (
    <section id={id} className={SECTION}>
      <h2 className="text-xl font-bold text-slate-900 mb-3">{title}</h2>
      <p className="text-slate-500">{children}</p>
    </section>
  );
}

// The seller's own points, or plain facts from the listing when there are none.
const highlightsOf = (p) =>
  p.highlights.length
    ? p.highlights
    : [
        `${api.typeName(p)}${p.area_sqft ? ` of ${p.area_sqft} sqft` : ""}`,
        `Located in ${[p.locality, p.city].filter(Boolean).join(", ")}`,
        p.possession_status === "ready" && "Ready to move",
        p.no_brokerage && "No brokerage",
        p.rental_detail?.furnishing_status && `${api.sentence(p.rental_detail.furnishing_status)} home`,
        "A HomeSphere agent calls you back about it",
      ].filter(Boolean);

// Answers come only from what the listing says; questions it can't answer are left out.
const faqsOf = (p) => {
  const month = p.possession_date && api.formatMonth(p.possession_date);
  const deposit = p.rental_detail?.security_deposit;
  return [
    [`What is the ${p.listing_type === "rent" ? "rent" : "price"} of this property?`, `${api.priceText(p)}.`],
    deposit != null && ["How much is the security deposit?", `₹${api.formatINR(deposit)}.`],
    p.area_sqft && ["How big is it?", `${p.area_sqft} sqft (${sqm(p.area_sqft)} sq.m.).`],
    p.possession_status === "ready" && ["Is it ready to move into?", `Yes.${month ? ` It was completed in ${month}.` : ""}`],
    p.possession_status === "under_construction" && ["Is it ready to move into?", `No, it is under construction.${month ? ` Possession is expected by ${month}.` : ""}`],
    p.no_brokerage && ["Is there any brokerage?", "No, the seller has marked it as no brokerage."],
    p.rera_number && ["Does it have a RERA registration?", `The seller has given the number ${p.rera_number}. Check it on your state's RERA website before you pay anything.`],
    p.amenities.length > 0 && ["Which amenities are available?", `${p.amenities.join(", ")}.`],
    p.status === "available" && ["How can I visit it?", "Use Request Call and the agent will phone you. You can then ask for a site visit from your dashboard."],
  ].filter(Boolean);
};

function Faq({ property }) {
  return (
    <>
      <h2 className="text-xl font-bold text-slate-900 mb-4">Frequently Asked Questions</h2>
      <div className="border border-slate-200 rounded-lg divide-y divide-slate-200">
        {faqsOf(property).map(([question, answer], i) => (
          <details key={question} open={i === 0} className="p-4">
            <summary className="cursor-pointer font-semibold text-slate-800">{question}</summary>
            <p className="mt-2 text-slate-600">{answer}</p>
          </details>
        ))}
      </div>
    </>
  );
}

function Hero({ property }) {
  const cover = property.photos[0];
  const place = [property.locality, property.city].filter(Boolean).join(", ");
  return (
    <div className="relative bg-gradient-to-r from-slate-800 to-slate-600 text-white overflow-hidden">
      {cover && <img src={api.photoUrl(cover)} alt="" className="absolute inset-0 w-full h-full object-cover" />}
      <div className="absolute inset-0 bg-black/55" />
      <div className="relative max-w-6xl mx-auto px-4 sm:px-6 py-8 min-h-[190px] flex flex-wrap items-center justify-between gap-6">
        <div>
          <p className="text-xl sm:text-2xl">{api.typeName(property)}</p>
          <h1 className="text-3xl sm:text-4xl font-bold">{property.project_name || place}</h1>
          <p className="mt-1 text-white/90">{property.project_name ? place : `For ${property.listing_type}`}</p>
        </div>
        <div className="w-full md:w-[420px] bg-white/90 text-slate-900 p-5 border-l-8 border-amber-400">
          <h2 className="font-bold mb-2">Why choose this project?</h2>
          <ul className="list-disc pl-5 text-sm space-y-1.5">{highlightsOf(property).map((h) => <li key={h}>{h}</li>)}</ul>
        </div>
      </div>
    </div>
  );
}

function Summary({ property }) {
  const { floor_plans: plans, sale_detail: sale, rental_detail: rent } = property;
  const sale_ = property.listing_type === "sale";
  const price = sale_ ? sale?.sale_price : rent?.monthly_rent;
  const [low, high] = range([price ?? 0, ...plans.map((p) => p.price)]);
  const areas = [property.area_sqft, ...plans.map((p) => p.area_sqft)].filter(Boolean);
  const [small, large] = areas.length ? range(areas) : [null, null];
  const month = property.possession_date && api.formatMonth(property.possession_date);
  const place = property.locality || property.city;

  const crumbs = [
    ["Home", "/"],
    [`Property in ${property.city}`, browse({ q: property.city })],
    property.property_type && [`${api.typePlural(property)} in ${place}`, browse({ q: [property.locality, property.city].filter(Boolean).join(", "), property_type: property.property_type })],
  ].filter(Boolean);

  return (
    <>
      <div className="flex flex-wrap justify-between gap-2 py-4 text-sm text-slate-500">
        <nav aria-label="Breadcrumb">
          {crumbs.map(([label, to]) => <span key={label}><Link to={to} className="hover:underline">{label}</Link> › </span>)}
          <span>{api.typeName(property)}</span>
        </nav>
        <p>Posted on {api.formatDate(property.created_at)} by {property.posted_by}</p>
      </div>

      <div className="flex flex-col md:flex-row justify-between gap-8 pb-6">
        <div className="flex flex-wrap gap-x-12 gap-y-6">
          <div>
            <p className="text-3xl sm:text-4xl font-bold text-slate-700">
              {price == null ? "Price on request" : api.priceRange(low, high)}
              {!sale_ && <span className="text-lg font-semibold">/mo</span>}
            </p>
            {sale?.price_per_sqft && <p className="mt-1 text-slate-500">Base Price: ₹{api.formatINR(sale.price_per_sqft)} per sqft</p>}
            {!sale_ && rent?.security_deposit != null && <p className="mt-1 text-slate-500">Deposit: ₹{api.formatINR(rent.security_deposit)}</p>}
          </div>
          {small && (
            <div>
              <p className="text-xl text-slate-700">{small === large ? small : `${small} - ${large}`} <span className="text-brand-700 font-semibold">sqft</span></p>
              <p className="text-slate-500">({small === large ? sqm(small) : `${sqm(small)} - ${sqm(large)}`} sq.m.)</p>
              <a href="#floor-plan" className="mt-1 flex items-center gap-1.5 text-sm text-brand-700 hover:underline"><LayoutGrid className="w-4 h-4" /> View Floor Plans</a>
            </div>
          )}
          <div>
            <p className="text-xl text-slate-700">
              {property.possession_status === "ready" ? "Ready to move" : property.possession_status === "under_construction" ? "Under construction" : <span className="capitalize">{property.status}</span>}
            </p>
            {month && <p className="text-slate-500">{property.possession_status === "under_construction" ? "Possession by" : "Completed in"}: {month}</p>}
            {rent?.furnishing_status && <p className="text-slate-500 capitalize">{rent.furnishing_status.replaceAll("_", " ")}</p>}
            {property.status !== "available" && <div className="mt-1"><Badge status={property.status} /></div>}
          </div>
        </div>
        <Actions property={property} />
      </div>

      {(property.no_brokerage || property.rera_number) && (
        <div className="flex flex-wrap items-center gap-3 pb-6 text-sm">
          {property.no_brokerage && <span className="px-2 py-1 bg-emerald-100 text-emerald-800 font-bold uppercase">No brokerage</span>}
          {property.rera_number && (
            <span className="bg-slate-100 pr-3">
              <span className="inline-block px-2 py-1 mr-3 bg-teal-700 text-white">RERA</span>
              <b>Registration No:</b> {property.rera_number} <span className="text-slate-500">(given by the seller)</span>
            </span>
          )}
        </div>
      )}
    </>
  );
}

function Actions({ property }) {
  const id = property.property_id;
  const { user } = useAuth();
  const { ids, toggle, canShortlist } = useShortlist();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const isBuyer = user?.role === "buyer";
  const contact = () => ({ name: user?.name || "", phone: user?.phone || "" });
  // "Enquire Now" links here with ?call=1, which opens the form straight away.
  const [callForm, setCallForm] = useState(() => (isBuyer && searchParams.has("call") ? contact() : null));
  const [callState, setCallState] = useState({ loading: false, done: false, error: "" });
  const saved = ids.has(id);

  // A buyer who already asked sees that instead of the button.
  useEffect(() => {
    if (!isBuyer) return;
    api
      .buyerInterests()
      .then(({ data }) => {
        if (data.some((i) => i.property_id === id && i.status !== "rejected")) setCallState({ loading: false, done: true, error: "" });
      })
      .catch(() => {}); // the server still refuses duplicates
  }, [id, isBuyer]);

  const handleRequestClick = () => {
    if (user) setCallForm(contact());
    else navigate(`/login?next=${encodeURIComponent(`/property/${id}`)}`);
  };

  const handleCallSubmit = async (e) => {
    e.preventDefault();
    setCallState({ loading: true, done: false, error: "" });
    try {
      await api.requestCall(id, callForm);
      setCallState({ loading: false, done: true, error: "" });
    } catch (err) {
      setCallState({ loading: false, done: false, error: api.errorMessage(err, "Could not request the call.") });
    }
  };

  if (!canShortlist) {
    return <p className="md:w-64 shrink-0 text-sm text-slate-500">Log in with a buyer account to request a call.</p>;
  }

  return (
    <div className="w-full md:w-64 shrink-0 space-y-3">
      {property.status === "available" &&
        (callState.done ? (
          <div className="text-sm text-emerald-700 bg-emerald-50 rounded px-4 py-3">
            <p className="flex gap-2 font-medium"><CheckCircle2 className="w-5 h-5 shrink-0" /> Call requested — the agent for this property will phone you.</p>
            <Link to="/dashboard/buyer" className="block mt-1 ml-7 font-medium underline">Request a site visit from your dashboard</Link>
          </div>
        ) : callForm ? (
          <form onSubmit={handleCallSubmit} className="border border-slate-200 rounded p-4 space-y-3">
            <h2 className="font-bold text-slate-800">Who should the agent call?</h2>
            <CallField label="Name" autoComplete="name" maxLength={120} value={callForm.name} onChange={(v) => setCallForm({ ...callForm, name: v })} />
            <CallField label="Contact number" type="tel" autoComplete="tel" value={callForm.phone} onChange={(v) => setCallForm({ ...callForm, phone: v })} />
            {callState.error && <p className="text-rose-600 text-sm">{callState.error}</p>}
            <button type="submit" disabled={callState.loading} className="w-full py-2.5 rounded bg-brand-600 text-white font-semibold hover:bg-brand-700 disabled:opacity-60 transition">
              {callState.loading ? "Sending…" : "Confirm Request"}
            </button>
            <button type="button" onClick={() => setCallForm(null)} className="w-full text-sm text-slate-500 hover:text-slate-800">Cancel</button>
          </form>
        ) : (
          <button onClick={handleRequestClick} className="w-full flex items-center justify-center gap-2 py-3 rounded bg-brand-600 text-white font-semibold hover:bg-brand-700 transition">
            <PhoneCall className="w-5 h-5" /> Request Call
          </button>
        ))}
      <button
        onClick={() => toggle(id)}
        aria-pressed={saved}
        className="w-full flex items-center justify-center gap-2 py-2.5 rounded border border-brand-600 text-brand-700 font-semibold hover:bg-brand-50 transition"
      >
        <Heart className={`w-5 h-5 ${saved ? "fill-rose-500 text-rose-500" : ""}`} /> {saved ? "Shortlisted" : "Shortlist"}
      </button>
    </div>
  );
}

function CallField({ label, value, onChange, ...input }) {
  return (
    <label className="block text-sm font-medium text-slate-600">
      {label}
      <input
        {...input}
        required
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 w-full rounded border border-slate-300 px-3 py-2 font-normal focus:outline-none focus:ring-2 focus:ring-brand-500"
      />
    </label>
  );
}

function Tabs({ sections }) {
  const [active, setActive] = useState(sections[0][0]);
  const ids = sections.map(([id]) => id).join(" ");

  // Highlight the last section whose top has passed under the tab bar.
  useEffect(() => {
    const update = () => {
      const list = ids.split(" ");
      const passed = list.filter((id) => (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) < 160);
      const atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      setActive(atEnd && window.scrollY > 0 ? list.at(-1) : passed.at(-1) || list[0]);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, [ids]);

  return (
    <div className="sticky top-16 z-20 bg-white border-b border-slate-200 shadow-sm">
      <nav aria-label="Sections" className="max-w-6xl mx-auto px-4 sm:px-6 flex gap-1 overflow-x-auto">
        {sections.map(([id, label]) => (
          <a
            key={id}
            href={`#${id}`}
            aria-current={active === id ? "true" : undefined}
            className={`px-3 py-4 whitespace-nowrap border-b-[3px] transition ${
              active === id ? "border-brand-600 text-brand-700 font-bold" : "border-transparent text-slate-800 hover:text-brand-700"
            }`}
          >
            {label}
          </a>
        ))}
      </nav>
    </div>
  );
}

function Gallery({ photos }) {
  const [index, setIndex] = useState(0);
  const move = (step) => setIndex((index + step + photos.length) % photos.length);

  return (
    <>
      <div className="relative rounded-lg overflow-hidden h-72 sm:h-[440px] bg-slate-900">
        <img src={api.photoUrl(photos[index])} alt={`Photo ${index + 1} of ${photos.length}`} className="w-full h-full object-contain" />
        {photos.length > 1 && (
          <>
            <GalleryButton side="left-3" label="Previous photo" onClick={() => move(-1)}><ChevronLeft className="w-5 h-5" /></GalleryButton>
            <GalleryButton side="right-3" label="Next photo" onClick={() => move(1)}><ChevronRight className="w-5 h-5" /></GalleryButton>
          </>
        )}
      </div>
      {photos.length > 1 && (
        <div className="flex gap-2 mt-3 overflow-x-auto">
          {photos.map((photo, i) => (
            <button
              key={photo.photo_id}
              onClick={() => setIndex(i)}
              aria-label={`Show photo ${i + 1}`}
              className={`w-20 h-14 shrink-0 rounded overflow-hidden border-2 ${i === index ? "border-brand-600" : "border-transparent"}`}
            >
              <img src={api.photoUrl(photo)} alt="" className="w-full h-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </>
  );
}

function GalleryButton({ side, label, onClick, children }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={`absolute top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/90 text-slate-800 shadow flex items-center justify-center hover:bg-white ${side}`}
    >
      {children}
    </button>
  );
}

function FloorPlans({ property }) {
  const price = property.listing_type === "sale" ? property.sale_detail?.sale_price : property.rental_detail?.monthly_rent;
  // Without uploaded plans, the table still shows the home's own size and price.
  const own = property.property_type !== "plot" && property.bhk && property.area_sqft && price != null;
  const plans = property.floor_plans.length
    ? property.floor_plans
    : own ? [{ plan_id: "own", bedrooms: property.bhk, area_sqft: property.area_sqft, price }] : [];

  if (!plans.length) {
    return (
      <>
        <h2 className="text-xl font-bold text-slate-900 mb-3">Floor Plan</h2>
        <p className="text-slate-500">{property.property_type === "plot" ? "This is a plot, so it has no floor plan." : "The seller hasn't added a floor plan."}</p>
      </>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-left border-separate border-spacing-y-3">
        <thead>
          <tr className="text-sm uppercase text-slate-600">
            {["Floor plan", "Inclusions", "Area details", "Price details"].map((h) => (
              <th key={h} className="px-4 py-3 font-semibold border-y border-r first:border-l border-slate-200">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {plans.map((plan) => (
            <tr key={plan.plan_id} className="align-top shadow-sm">
              <Cell>
                {plan.url ? (
                  <a href={api.photoUrl(plan)} target="_blank" rel="noreferrer"><img src={api.photoUrl(plan)} alt="Floor plan" className="w-36 h-28 object-contain" /></a>
                ) : (
                  <div className="w-36 h-20 bg-slate-50 flex items-center justify-center text-xs text-slate-400">No drawing</div>
                )}
              </Cell>
              <Cell><span className="text-slate-500">{plan.bedrooms} bedroom{plan.bedrooms === 1 ? "" : "s"}</span></Cell>
              <Cell>
                <b>{plan.area_sqft} sqft</b>
                <span className="block text-xs text-slate-500">{sqm(plan.area_sqft)} sq.m.</span>
              </Cell>
              <Cell>
                <span className="text-slate-500">{property.listing_type === "rent" ? "Rent" : "Base Price"}:</span>{" "}
                <b>{api.shortPrice(plan.price)}{property.listing_type === "rent" && "/mo"}</b>
              </Cell>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Cell({ children }) {
  return <td className="px-4 py-4 border-y border-r first:border-l border-slate-200">{children}</td>;
}

function Details({ property }) {
  const [open, setOpen] = useState(false);
  const has = new Set(property.amenities);
  const lifestyle = LIFESTYLE.map((g) => ({ ...g, names: g.names.filter((n) => has.has(n)) })).filter((g) => g.names.length);
  const text = property.description || "No description provided.";
  const long = text.length > 320;
  const address = property.address || [property.locality, property.city].filter(Boolean).join(", ");

  return (
    <>
      {has.size === 0 && (
        <div className="mb-10">
          <h2 className="text-xl font-bold text-slate-900 mb-3">Amenities</h2>
          <p className="text-slate-500">The seller hasn't listed any amenities.</p>
        </div>
      )}
      {has.size > 0 && (
        <div className="mb-10">
          <h2 className="text-xl font-bold text-slate-900 mb-6">Amenities</h2>
          <div className="grid md:grid-cols-[2fr_3fr] gap-12">
            <div>
              <h3 className="font-bold uppercase text-slate-800 border-b border-slate-300 pb-2 mb-5">Basic</h3>
              <ul className="grid grid-cols-3 gap-y-7 gap-x-3 text-center text-sm">
                {BASIC.map(({ name, icon: Icon, color }) => (
                  <li key={name} className={has.has(name) ? "text-slate-800" : "text-slate-400"}>
                    <Icon className={`w-10 h-10 mx-auto mb-2 ${has.has(name) ? color : "text-slate-300"}`} strokeWidth={1.5} />
                    {name}
                    {!has.has(name) && <span className="sr-only"> (not available)</span>}
                  </li>
                ))}
              </ul>
            </div>
            {lifestyle.length > 0 && (
              <div>
                <h3 className="font-bold uppercase text-slate-800 border-b border-slate-300 pb-2 mb-5">Lifestyle</h3>
                <div className="grid sm:grid-cols-2 gap-6">
                  {lifestyle.map(({ title, names }) => (
                    <div key={title}>
                      <h4 className="font-semibold uppercase text-sm text-slate-800 mb-2">{title}</h4>
                      <ul className="space-y-1 text-slate-600">{names.map((n) => <li key={n}>{n}</li>)}</ul>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
      <h2 className="text-xl font-bold text-slate-900 mb-3">More About This Property</h2>
      <p className="text-slate-600"><b>Address:</b> {address}</p>
      {property.sale_detail?.year_of_construction && <p className="text-slate-600"><b>Year built:</b> {property.sale_detail.year_of_construction}</p>}
      <p className="mt-3 text-slate-600 leading-relaxed whitespace-pre-line">{long && !open ? `${text.slice(0, 300)}…` : text}</p>
      {long && <button onClick={() => setOpen(!open)} className="mt-1 text-brand-700 hover:underline">{open ? "Less" : "More"}</button>}
    </>
  );
}
