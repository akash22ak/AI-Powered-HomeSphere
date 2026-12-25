import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Building2, ChevronLeft, ChevronRight, Handshake, Home as HomeIcon, KeyRound, LandPlot, MapPin,
  PhoneCall, Search, ShieldCheck, Tag, Trees,
} from "lucide-react";
import * as api from "../api/client";
import { useAuth } from "../context/AuthContext";
import { smartSearch } from "../api/smartSearch";
import PropertyCard from "../components/PropertyCard";

const SLIDES = [
  { title: "Find your next home, the smart way", text: "Homes to buy and rent across India's top cities.", bg: "from-brand-800 via-brand-600 to-emerald-400" },
  { title: "Rent without the runaround", text: "Request a call and a local agent gets back to you.", bg: "from-sky-800 via-sky-600 to-teal-400" },
  { title: "Selling? List it for free", text: "Every listing gets its own agent from day one.", bg: "from-orange-700 via-orange-500 to-amber-400" },
];

const TABS = [
  { key: "buy", label: "Buy", params: { listing_type: "sale" } },
  { key: "rent", label: "Rent", params: { listing_type: "rent" } },
  { key: "plots", label: "Plots/Land", params: { property_type: "plot" } },
];

const EXPLORE = [
  { label: "Buying a home", to: "/browse?listing_type=sale", icon: HomeIcon, bg: "from-amber-100 to-orange-200 text-orange-700" },
  { label: "Renting a home", to: "/browse?listing_type=rent", icon: KeyRound, bg: "from-teal-100 to-sky-200 text-sky-700" },
  { label: "Sell/Rent your property", post: true, icon: Tag, bg: "from-brand-100 to-brand-200 text-brand-700" },
  { label: "Apartments", to: "/browse?property_type=apartment", icon: Building2, bg: "from-slate-100 to-slate-300 text-slate-700" },
  { label: "Villas", to: "/browse?property_type=villa", icon: Trees, bg: "from-lime-100 to-emerald-200 text-emerald-700" },
  { label: "Plots/Land", to: "/browse?property_type=plot", icon: LandPlot, bg: "from-yellow-100 to-lime-200 text-lime-800" },
];

export default function Home() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [slide, setSlide] = useState(0);
  const [tab, setTab] = useState(TABS[0]);
  const [type, setType] = useState("");
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [cities, setCities] = useState([]);
  const [latest, setLatest] = useState([]);

  // Restarts after every change, so a manual click gets its full 6 seconds.
  useEffect(() => {
    const timer = setTimeout(() => setSlide((slide + 1) % SLIDES.length), 6000);
    return () => clearTimeout(timer);
  }, [slide]);

  // These sections are extras: if either call fails, it simply isn't shown.
  useEffect(() => {
    api.listCities().then(({ data }) => setCities(data)).catch(() => {});
    api.searchProperties({ page_size: 3 }).then(({ data }) => setLatest(data.items)).catch(() => {});
  }, []);

  const canPost = !user || user.role === "seller";
  const postLink = api.postPropertyLink(user);
  const move = (step) => setSlide((slide + step + SLIDES.length) % SLIDES.length);

  const handleSearch = async (e) => {
    e.preventDefault();
    setSearching(true);
    const { filters, state } = await smartSearch(query, { ...(type && { property_type: type }), ...tab.params });
    navigate(`/browse?${new URLSearchParams(Object.entries(filters).filter(([, v]) => v !== ""))}`, { state });
  };

  return (
    <div className="bg-white">
      <section className={`relative h-[360px] overflow-hidden bg-gradient-to-br text-white transition-colors ${SLIDES[slide].bg}`}>
        <Skyline />
        <div className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/50 to-transparent" />
        <div className="relative max-w-3xl mx-auto px-16 pt-28 text-center" aria-live="polite">
          <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight mb-3 drop-shadow">{SLIDES[slide].title}</h1>
          <p className="text-white/90 sm:text-lg drop-shadow">{SLIDES[slide].text}</p>
        </div>
        <SlideButton side="left-3 sm:left-5" label="Previous slide" onClick={() => move(-1)}><ChevronLeft className="w-5 h-5" /></SlideButton>
        <SlideButton side="right-3 sm:right-5" label="Next slide" onClick={() => move(1)}><ChevronRight className="w-5 h-5" /></SlideButton>
      </section>

      <form onSubmit={handleSearch} className="relative z-10 -mt-[72px] mx-4 lg:mx-auto max-w-4xl bg-white rounded-2xl shadow-xl border border-slate-200">
        <div className="flex items-center gap-2 sm:gap-6 px-3 sm:px-6 border-b border-slate-200 overflow-x-auto">
          {TABS.map((t) => (
            <button
              type="button"
              key={t.key}
              onClick={() => setTab(t)}
              aria-pressed={tab.key === t.key}
              className={`px-3 py-4 whitespace-nowrap border-b-4 transition ${
                tab.key === t.key ? "border-brand-600 font-bold text-slate-900" : "border-transparent text-slate-600 hover:text-slate-900"
              }`}
            >
              {t.label}
            </button>
          ))}
          {canPost && (
            <Link to={postLink} className="ml-auto pl-4 sm:pl-6 sm:border-l border-slate-200 whitespace-nowrap text-slate-600 hover:text-slate-900">
              Post Property <FreeTag />
            </Link>
          )}
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 p-4">
          {tab.key !== "plots" && (
            <select
              aria-label="Property type"
              value={type}
              onChange={(e) => setType(e.target.value)}
              className="px-3 py-2.5 rounded-lg bg-white font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500"
            >
              <option value="">All Residential</option>
              <option value="apartment">Apartment</option>
              <option value="villa">Villa</option>
              <option value="independent_house">Independent House</option>
            </select>
          )}
          <label className="flex-1 flex items-center gap-3 px-3 sm:border-l border-slate-200">
            <Search className="w-5 h-5 text-slate-400 shrink-0" />
            <input
              aria-label="Search"
              maxLength={300}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder='Try "Whitefield" or "2 BHK in Pune under 50k"'
              className="w-full py-2.5 focus:outline-none"
            />
          </label>
          <button type="submit" disabled={searching} className="px-6 py-2.5 rounded-lg bg-brand-600 text-white font-semibold hover:bg-brand-700 disabled:opacity-60 transition">
            {searching ? "Searching…" : "Search"}
          </button>
        </div>
      </form>

      <section className="max-w-6xl mx-auto px-6 pt-14">
        <Eyebrow>Get started with exploring real estate options</Eyebrow>
        <div className="mt-6 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
          {EXPLORE.filter((x) => !x.post || canPost).map(({ label, to, post, icon: Icon, bg }) => (
            <Link key={label} to={post ? postLink : to} className="group">
              <div className={`h-28 rounded-xl bg-gradient-to-br flex items-center justify-center group-hover:shadow-lg transition ${bg}`}>
                <Icon className="w-11 h-11 group-hover:scale-110 transition-transform" strokeWidth={1.5} />
              </div>
              <p className="mt-2.5 text-sm font-semibold text-slate-800">{label}</p>
            </Link>
          ))}
        </div>
      </section>

      <section className="max-w-6xl mx-auto px-6 pt-16 text-center">
        <Eyebrow>All property needs, one place</Eyebrow>
        <h2 className="mt-2 text-3xl sm:text-4xl font-bold text-slate-900">A better way to find your place</h2>
        {cities.length > 0 && (
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {cities.slice(0, 8).map((city) => (
              <Link
                key={city}
                to={`/browse?q=${encodeURIComponent(city)}`}
                className="flex items-center gap-1.5 px-4 py-2 rounded-full border border-slate-300 text-sm font-medium hover:border-brand-600 hover:text-brand-700 transition"
              >
                <MapPin className="w-4 h-4" /> {city}
              </Link>
            ))}
          </div>
        )}
      </section>

      {latest.length > 0 && (
        <section className="max-w-6xl mx-auto px-6 pt-14">
          <div className="flex items-baseline justify-between mb-5">
            <h2 className="text-xl font-bold text-slate-900">Latest properties</h2>
            <Link to="/browse" className="text-sm font-medium text-brand-700 hover:underline">View all</Link>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {latest.map((p) => <PropertyCard key={p.property_id} property={p} />)}
          </div>
        </section>
      )}

      <section className="max-w-6xl mx-auto px-6 py-16 grid sm:grid-cols-3 gap-8">
        <Feature icon={<PhoneCall className="w-6 h-6" />} title="Request a call" desc="Leave your number on any property and its agent gets in touch." />
        <Feature icon={<Handshake className="w-6 h-6" />} title="An agent on every listing" desc="New listings are assigned to an agent automatically." />
        <Feature icon={<ShieldCheck className="w-6 h-6" />} title="Your number stays private" desc="Only the agent handling the property and our admins can see it." />
      </section>
    </div>
  );
}

function Skyline() {
  const towers = [[40, 90], [150, 150], [235, 110], [390, 70], [900, 80], [1010, 135], [1105, 175], [1210, 120], [1330, 85]];
  return (
    <svg viewBox="0 0 1440 220" preserveAspectRatio="xMidYMax slice" className="absolute inset-x-0 bottom-0 w-full h-56 opacity-25" aria-hidden="true">
      {towers.map(([x, h]) => (
        <g key={x}>
          <rect x={x} y={220 - h} width="70" height={h} rx="3" fill="white" />
          {Array.from({ length: Math.floor(h / 22) }, (_, row) =>
            [12, 31, 50].map((dx) => (
              <rect key={`${row}-${dx}`} x={x + dx} y={228 - h + row * 22} width="9" height="11" fill="black" opacity="0.35" />
            ))
          )}
        </g>
      ))}
    </svg>
  );
}

function SlideButton({ side, label, onClick, children }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={`absolute top-36 w-10 h-10 rounded-full bg-white text-slate-800 shadow-lg flex items-center justify-center hover:bg-slate-100 transition ${side}`}
    >
      {children}
    </button>
  );
}

function FreeTag() {
  return <span className="ml-1 px-1.5 py-0.5 rounded bg-brand-600 text-white text-xs font-bold">FREE</span>;
}

function Eyebrow({ children }) {
  return <p className="text-center text-xs font-bold uppercase tracking-wide text-slate-500">{children}</p>;
}

function Feature({ icon, title, desc }) {
  return (
    <div className="p-6 rounded-2xl bg-white border border-slate-200">
      <div className="w-11 h-11 rounded-xl bg-brand-100 text-brand-700 flex items-center justify-center mb-4">{icon}</div>
      <h3 className="font-bold text-slate-800 mb-1.5">{title}</h3>
      <p className="text-sm text-slate-500">{desc}</p>
    </div>
  );
}
