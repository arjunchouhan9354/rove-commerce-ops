import type { MarketplaceCode } from "../../../generated/prisma/client.js";

/**
 * What every marketplace integration must do. The rest of the app only talks to this interface.
 * Connecting the real Amazon SP-API later means writing one class that implements it;
 * the jobs, retries, sync status and UI don't change.
 */
export interface MarketplaceAdapter {
  code: MarketplaceCode;
  /** Create or update our offer on the marketplace. Returns the marketplace's id for it. */
  pushListing(input: ListingPush): Promise<{ externalId: string }>;
  /** Orders placed since `since`. May return orders we already have (we de-duplicate). */
  fetchNewOrders(since: Date, catalog: CatalogItem[]): Promise<ExternalOrder[]>;
}

export interface ListingPush {
  externalId: string | null;
  sku: string;
  priceCents: number;
  quantity: number;
}

/** What we currently offer on this marketplace (the mock uses it to invent realistic orders). */
export interface CatalogItem {
  sku: string;
  priceCents: number;
}

export interface ExternalOrder {
  externalOrderId: string;
  placedAt: Date;
  customer: { name: string; email: string; city?: string };
  items: { sku: string; quantity: number; unitPriceCents: number }[];
  shippingCents: number;
}

/** The marketplace is busy or unreachable (rate limit, timeout, 5xx): trying again later may work. */
export class TemporaryMarketplaceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TemporaryMarketplaceError";
  }
}

/** The marketplace rejected our data: retrying the same request will fail the same way. */
export class PermanentMarketplaceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PermanentMarketplaceError";
  }
}
