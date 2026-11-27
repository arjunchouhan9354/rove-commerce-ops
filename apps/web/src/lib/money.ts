/**
 * The API stores money as whole cents (1299 = $12.99) so there are no floating-point errors.
 * These two helpers are the only place the UI converts.
 */

const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

export function formatMoney(cents: number | null | undefined): string {
  return cents === null || cents === undefined ? "—" : usd.format(cents / 100);
}

/** "12.99" → 1299, "12" → 1200, "" → null, "abc" or "1.999" → undefined (invalid). */
export function parseMoney(text: string): number | null | undefined {
  const value = text.trim().replace(/^\$/, "");
  if (value === "") return null;
  if (!/^\d+(\.\d{1,2})?$/.test(value)) return undefined;
  const [dollars, fraction = ""] = value.split(".");
  // Built from the digits, never with floating-point maths (12.29 * 100 = 1228.9999999999998).
  return Number(dollars) * 100 + Number(fraction.padEnd(2, "0"));
}

/** 1299 → "12.99" for an input field. */
export function centsToInput(cents: number | null | undefined): string {
  return cents === null || cents === undefined ? "" : (cents / 100).toFixed(2);
}
