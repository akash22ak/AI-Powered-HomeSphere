import { amountOf, formatDate, formatINR, formatMonth, priceText, sentence, typeName } from "./api/client";

export const MAX_COMPARE = 3;

const perSqft = (p) => (amountOf(p) && p.area_sqft ? amountOf(p) / p.area_sqft : null);

const possession = (p) => {
  const month = p.possession_date && formatMonth(p.possession_date);
  if (p.possession_status === "ready") return `Ready to move${month ? `, completed in ${month}` : ""}`;
  if (p.possession_status === "under_construction") return `Under construction${month ? `, ready by ${month}` : ""}`;
  return null;
};

// { label, show, number, best }: `number` and `best` mark the lowest or the largest.
export const rowsFor = (rent, localities) => [
  { label: rent ? "Rent" : "Price", show: priceText, number: amountOf, best: "Lowest" },
  { label: rent ? "Rent per sqft" : "Price per sqft", show: (p) => perSqft(p) && `₹${formatINR(Math.round(perSqft(p)))}`, number: perSqft, best: "Lowest" },
  rent && { label: "Deposit", show: (p) => p.rental_detail?.security_deposit != null && `₹${formatINR(p.rental_detail.security_deposit)}`, number: (p) => p.rental_detail?.security_deposit, best: "Lowest" },
  { label: "Area", show: (p) => p.area_sqft && `${formatINR(p.area_sqft)} sqft`, number: (p) => p.area_sqft, best: "Largest" },
  { label: "Type", show: typeName },
  rent && { label: "Furnishing", show: (p) => p.rental_detail?.furnishing_status && sentence(p.rental_detail.furnishing_status) },
  { label: "Possession", show: possession },
  !rent && { label: "Built in", show: (p) => p.sale_detail?.year_of_construction },
  { label: "Brokerage", show: (p) => (p.no_brokerage ? "No brokerage" : "Ask the agent") },
  { label: "RERA number", show: (p) => p.rera_number },
  { label: "Builder", show: (p) => p.builder_name },
  {
    label: "Locality rating",
    show: (p) => {
      const place = localities[p.property_id];
      return place?.rating ? `${place.rating.toFixed(1)} of 5 (${place.reviews.length} ${place.reviews.length === 1 ? "review" : "reviews"})` : "No reviews yet";
    },
    number: (p) => localities[p.property_id]?.rating, best: "Highest",
  },
  { label: "Posted", show: (p) => formatDate(p.created_at) },
].filter(Boolean);

// The homes that win a row. Nobody does when they are all the same or only one has a figure.
export const winners = ({ number, best }, homes) => {
  if (!number) return [];
  const known = homes.filter((p) => number(p) != null);
  const values = known.map(number);
  if (known.length < 2 || Math.min(...values) === Math.max(...values)) return [];
  const top = best === "Lowest" ? Math.min(...values) : Math.max(...values);
  return known.filter((p) => number(p) === top);
};
