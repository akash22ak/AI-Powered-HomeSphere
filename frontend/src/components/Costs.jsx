import { useState } from "react";
import * as api from "../api/client";

// What a home really costs. Everything is worked out here, and every assumption can be changed.
export default function Costs({ property }) {
  return property.listing_type === "sale" ? (
    <BuyingCosts price={property.sale_detail.sale_price} />
  ) : (
    <RentingCosts rental={property.rental_detail} noBrokerage={property.no_brokerage} />
  );
}

// The usual formula for equal monthly payments on a loan.
const monthlyPayment = (loan, yearlyRate, years) => {
  const months = years * 12;
  const rate = yearlyRate / 1200;
  return rate ? (loan * rate) / (1 - (1 + rate) ** -months) : loan / months;
};

function BuyingCosts({ price }) {
  const [form, setForm] = useState({ down: "20", rate: "8.5", years: "20", duty: "7" });
  const value = (key, min, max) => Math.min(max, Math.max(min, Number(form[key]) || 0));
  const [down, rate, years, duty] = [value("down", 0, 100), value("rate", 0, 30), value("years", 1, 40), value("duty", 0, 20)];

  const ownMoney = (price * down) / 100;
  const loan = price - ownMoney;
  const emi = monthlyPayment(loan, rate, years);
  const charges = (price * duty) / 100;
  const field = (key, label, max, step) => (
    <label className="text-sm text-slate-600">
      {label}
      <input
        type="number" min={key === "years" ? 1 : 0} max={max} step={step}
        value={form[key]}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-500"
      />
    </label>
  );

  return (
    <>
      <h2 className="text-xl font-bold text-slate-900 mb-1">EMI and Total Cost</h2>
      <p className="text-slate-500 mb-5">For a price of {api.shortPrice(price)}. Change the numbers to match your loan.</p>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        {field("down", "Down payment (%)", 100, 1)}
        {field("rate", "Loan interest (% a year)", 30, 0.05)}
        {field("years", "Loan length (years)", 40, 1)}
        {field("duty", "Stamp duty and registration (%)", 20, 0.1)}
      </div>
      <div className="grid md:grid-cols-2 gap-6">
        <Total label="Monthly EMI" amount={emi} rows={[["Loan amount", loan], ["Interest over the whole loan", emi * years * 12 - loan]]} />
        <Total label="Needed up front" amount={ownMoney + charges} rows={[["Down payment", ownMoney], ["Stamp duty and registration", charges]]} />
      </div>
      <p className="mt-4 text-sm text-slate-500">
        An estimate, not a loan offer. Stamp duty differs by state, and GST, brokerage and maintenance may be extra.
      </p>
    </>
  );
}

function RentingCosts({ rental, noBrokerage }) {
  const { monthly_rent: rent, security_deposit: deposit } = rental;
  return (
    <>
      <h2 className="text-xl font-bold text-slate-900 mb-5">Cost to Move In</h2>
      <div className="max-w-xl">
        <Total
          label="Needed up front"
          amount={rent + (deposit ?? 0)}
          rows={[["First month's rent", rent], ["Security deposit", deposit]]}
        />
      </div>
      <p className="mt-4 text-sm text-slate-500">
        {deposit == null && "The seller hasn't given the deposit, so ask the agent. "}
        {noBrokerage ? "The seller has marked it as no brokerage. " : "Brokerage may be extra. "}
        Maintenance and moving costs aren't included.
      </p>
    </>
  );
}

function Total({ label, amount, rows }) {
  return (
    <div className="rounded-xl border border-slate-200 p-5">
      <p className="text-sm text-slate-500">{label}</p>
      <p className="text-2xl font-bold text-slate-900 mb-3">₹{api.formatINR(amount)}</p>
      <dl className="text-sm text-slate-600 space-y-1.5 border-t border-slate-100 pt-3">
        {rows.map(([name, value]) => (
          <div key={name} className="flex justify-between gap-4">
            <dt>{name}</dt>
            <dd className="font-medium text-slate-800">{value == null ? "Not given" : `₹${api.formatINR(value)}`}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
