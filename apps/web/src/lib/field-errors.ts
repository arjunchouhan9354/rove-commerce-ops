import { ApiError } from "./api";

const FIELD_NAMES: Record<string, string> = {
  priceCents: "price",
  compareAtCents: "compare-at price",
  costCents: "cost",
  sku: "SKU",
  name: "name",
};

/** "variants.1.sku" → "Variant 2 SKU". Used to show the API's validation errors in plain words. */
function describeField(field: string): string {
  const parts = field.split(".");
  if (parts[0] === "variants" && parts.length >= 3) {
    return `Variant ${Number(parts[1]) + 1} ${FIELD_NAMES[parts[2]!] ?? parts[2]}`;
  }
  const last = parts[parts.length - 1] ?? field;
  const name = FIELD_NAMES[last] ?? last;
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/** A list of readable messages for any error the API returned. */
export function errorMessages(error: unknown): string[] {
  if (error instanceof ApiError && error.details?.length) {
    return error.details.map((d) =>
      d.field ? `${describeField(d.field)}: ${d.message}` : d.message
    );
  }
  return [error instanceof Error ? error.message : "Something went wrong"];
}
