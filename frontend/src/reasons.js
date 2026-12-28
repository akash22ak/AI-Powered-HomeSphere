// Why someone reports a listing. The names match the API.
export const REASONS = [
  ["sold", "It's already sold or rented"],
  ["wrong_price", "The price is wrong"],
  ["wrong_details", "The photos or details are wrong"],
  ["fake", "It looks fake"],
  ["other", "Something else"],
];

export const reasonText = (reason) => REASONS.find(([value]) => value === reason)?.[1] || reason;

// Reports closed before decisions were saved have none.
export const decisionText = (report) => {
  if (!report.resolved_at) return "Being checked";
  if (report.taken_down == null) return "Closed";
  return report.taken_down ? "Taken down" : "Stays on the site";
};
