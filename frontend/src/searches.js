import { formatINR, sentence } from "./api/client";

// The filters /browse keeps in its URL, and what each one is when it isn't used.
export const EMPTY = {
  listing_type: "any", property_type: "any", q: "", bhk: "any", price_min: "", price_max: "",
  furnishing: "any", possession: "any", area_min: "", area_max: "", amenities: "", no_brokerage: "", with_photos: "",
  sort: "newest", like: "",
};
export const MORE = ["furnishing", "possession", "area_min", "area_max", "amenities", "no_brokerage", "with_photos"];

export const fromParams = (params) =>
  Object.fromEntries(Object.entries(EMPTY).map(([key, fallback]) => [key, params.get(key) ?? fallback]));

// Page filters → the API's. "3+" is a filter of its own there.
export const toApi = ({ bhk, ...rest }) => ({ ...rest, ...(bhk.endsWith("+") ? { bhk_min: Number.parseInt(bhk, 10) } : { bhk }) });

// A saved search → its results page.
export const searchLink = ({ bhk_min, ...filters }) =>
  `/browse?${new URLSearchParams({ ...filters, ...(bhk_min && { bhk: `${bhk_min}+` }) })}`;

const between = (low, high, show) => {
  if (low && high) return `${show(low)} to ${show(high)}`;
  if (high) return `up to ${show(high)}`;
  return low ? `from ${show(low)}` : "";
};

// "2 BHK apartment for rent in Wakad, Pune · up to ₹50,000 · Furnished"
export const describeSearch = (f) => {
  const what = [
    f.bhk_min ? `${f.bhk_min}+ BHK` : f.bhk && `${f.bhk} BHK`,
    (f.property_type || (f.bhk || f.bhk_min ? "" : "home")).replaceAll("_", " "),
    f.listing_type && `for ${f.listing_type}`,
    f.q && `in ${f.q}`,
  ].filter(Boolean).join(" ");
  return [
    what.charAt(0).toUpperCase() + what.slice(1),
    between(f.price_min, f.price_max, (n) => `₹${formatINR(n)}`),
    between(f.area_min, f.area_max, (n) => `${formatINR(n)} sqft`),
    f.furnishing && sentence(f.furnishing),
    f.possession && (f.possession === "ready" ? "Ready to move" : "Under construction"),
    f.no_brokerage && "No brokerage",
    f.with_photos && "With photos",
    f.amenities?.split(",").join(", "),
  ].filter(Boolean).join(" · ");
};
