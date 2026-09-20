import { Link } from "react-router-dom";
import { Search, ShieldCheck, Handshake, TrendingUp } from "lucide-react";

export default function Home() {
  return (
    <div>
      <section className="relative overflow-hidden bg-gradient-to-br from-brand-700 via-brand-600 to-emerald-500 text-white">
        <div className="max-w-6xl mx-auto px-6 py-24 sm:py-32 text-center">
          <h1 className="font-display text-4xl sm:text-6xl font-extrabold tracking-tight mb-5">
            Find your next home,<br className="hidden sm:block" /> the smart way.
          </h1>
          <p className="text-lg text-brand-50/90 max-w-2xl mx-auto mb-10">
            Buy, rent, or sell across India's top cities — with a platform built
            for buyers, sellers, and agents alike.
          </p>
          <div className="flex items-center justify-center gap-4 flex-wrap">
            <Link
              to="/browse"
              className="flex items-center gap-2 px-6 py-3 rounded-xl bg-white text-brand-700 font-semibold shadow-lg hover:shadow-xl hover:-translate-y-0.5 transition-all"
            >
              <Search className="w-5 h-5" /> Search Properties
            </Link>
            <Link
              to="/login"
              className="px-6 py-3 rounded-xl border-2 border-white/70 font-semibold hover:bg-white/10 transition"
            >
              List Your Property
            </Link>
          </div>
        </div>
        <div className="absolute -bottom-24 -right-24 w-96 h-96 bg-white/10 rounded-full blur-3xl" />
        <div className="absolute -top-24 -left-24 w-96 h-96 bg-white/10 rounded-full blur-3xl" />
      </section>

      <section className="max-w-6xl mx-auto px-6 py-16 grid sm:grid-cols-3 gap-8">
        <Feature
          icon={<Search className="w-6 h-6" />}
          title="Search that gets it"
          desc="Filter by city, BHK, price, and listing type across tier-1 and tier-2 cities."
        />
        <Feature
          icon={<Handshake className="w-6 h-6" />}
          title="Agents who close"
          desc="Every property is backed by an agent who tracks interest and finalizes deals."
        />
        <Feature
          icon={<ShieldCheck className="w-6 h-6" />}
          title="Built on trust"
          desc="Transparent transaction history and secure, role-based access for everyone."
        />
      </section>
    </div>
  );
}

function Feature({ icon, title, desc }) {
  return (
    <div className="p-6 rounded-2xl bg-white border border-slate-200 hover:shadow-md transition">
      <div className="w-11 h-11 rounded-xl bg-brand-100 text-brand-700 flex items-center justify-center mb-4">
        {icon}
      </div>
      <h3 className="font-display font-bold text-slate-800 mb-1.5">{title}</h3>
      <p className="text-sm text-slate-500">{desc}</p>
    </div>
  );
}
