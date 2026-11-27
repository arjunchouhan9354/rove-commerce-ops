/**
 * What a marketplace should show for a listing. Pure functions, so they're easy to test and explain.
 */

/** The listing's own price if it has one, otherwise the variant's normal price. */
export function effectivePriceCents(
  listing: { priceOverrideCents: number | null },
  variantPriceCents: number
) {
  return listing.priceOverrideCents ?? variantPriceCents;
}

/**
 * How many units to offer:
 * - a fixed override wins (e.g. 0 to pause sales on this marketplace);
 * - otherwise our available stock minus a safety buffer, so we don't sell units that another
 *   channel sold a moment ago (marketplaces only learn our stock when we next sync).
 */
export function effectiveQuantity(
  listing: { stockOverride: number | null; stockBuffer: number },
  availableUnits: number
) {
  if (listing.stockOverride !== null) return listing.stockOverride;
  return Math.max(0, availableUnits - listing.stockBuffer);
}
