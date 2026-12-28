import * as api from "./client";

// Filters that go by the same name in the answer and on the page.
const SAME = ["property_type", "sort", "furnishing", "possession", "no_brokerage"];

// Turns what someone typed, a place or a sentence, into the filters that /browse keeps in its URL.
// `chosen` holds the filters already picked on the page; what the text says wins over them.
// Returns { filters, state }; `state` lets Browse say how the text was read.
export async function smartSearch(text, chosen = {}) {
  const { q: _q, like: _like, sort, ...filters } = chosen;
  if (sort && sort !== "match") filters.sort = sort;
  text = text.trim();
  if (!text) return { filters, state: null };

  let read = {};
  try {
    read = (await api.askSearch(text, filters.listing_type)).data;
  } catch {
    // Fall through to a plain place search.
  }
  const understood = ["city", "locality", "bhk", "price_min", "price_max", ...SAME].some((key) => read[key]) || read.wishes?.length > 0
    || (read.listing_type && read.listing_type !== filters.listing_type);
  if (!understood) return { filters: { ...filters, q: text }, state: null };

  const switched = filters.listing_type && read.listing_type !== filters.listing_type;
  const note = [switched && `Switched to ${read.listing_type === "rent" ? "Rent" : "Buy"} to fit your search.`, read.note].filter(Boolean).join(" ");
  if (read.bhk && filters.property_type === "plot") delete filters.property_type;
  if (switched) {
    delete filters.price_min;
    delete filters.price_max;
    delete filters.furnishing;
  }
  if (read.price_min || read.price_max) {
    filters.price_min = read.price_min ?? "";
    filters.price_max = read.price_max ?? "";
  }
  const q = [read.locality, read.city].filter(Boolean).join(", ");
  if (q) filters.q = q;
  for (const key of ["listing_type", ...SAME]) {
    if (read[key]) filters[key] = read[key];
  }
  if (read.bhk) filters.bhk = read.bhk >= 5 ? "5+" : `${read.bhk}${read.bhk_or_more ? "+" : ""}`;
  if (read.bhk === 1 && read.bhk_or_more) delete filters.bhk;
  // Wishes have no filter; they decide the order instead, unless another order was asked for.
  if (read.wishes.length) {
    filters.like = read.wishes.join(", ");
    if (!read.sort) filters.sort = "match";
  }
  const onlyPlace = q && !note && !read.wishes.length && !["bhk", "price_min", "price_max", ...SAME].some((key) => read[key]);
  return { filters, state: onlyPlace ? null : { asked: text, note } };
}
