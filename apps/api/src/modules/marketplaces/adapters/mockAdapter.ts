import { randomInt } from "node:crypto";
import type { MarketplaceCode } from "../../../generated/prisma/client.js";
import {
  PermanentMarketplaceError,
  TemporaryMarketplaceError,
  type CatalogItem,
  type ExternalOrder,
  type ListingPush,
  type MarketplaceAdapter,
} from "./types.js";

/**
 * A stand-in for a real marketplace API (we have no seller accounts).
 * It behaves like one where it matters: it's slow, it sometimes fails temporarily
 * (so retries are really exercised), and it rejects some data permanently.
 */
const BEHAVIOUR: Record<
  MarketplaceCode,
  {
    name: string;
    prefix: string;
    temporaryFailureRate: number;
    minPriceCents?: number;
  }
> = {
  AMAZON: { name: "Amazon", prefix: "AMZ", temporaryFailureRate: 0.15 }, // throttles more
  WALMART: { name: "Walmart", prefix: "WMT", temporaryFailureRate: 0.08 },
  SHOPIFY: { name: "Shopify", prefix: "SHP", temporaryFailureRate: 0.05 },
  EBAY: { name: "eBay", prefix: "EBY", temporaryFailureRate: 0.08 },
  // Best Buy enforces a minimum advertised price.
  BESTBUY: {
    name: "Best Buy",
    prefix: "BBY",
    temporaryFailureRate: 0.08,
    minPriceCents: 1_000,
  },
};

const CUSTOMERS = [
  {
    name: "Olivia Bennett",
    email: "olivia.bennett@example.com",
    city: "Austin, TX",
  },
  { name: "Marcus Hill", email: "marcus.hill@example.com", city: "Denver, CO" },
  { name: "Sofia Reyes", email: "sofia.reyes@example.com", city: "Miami, FL" },
  { name: "Daniel Kim", email: "daniel.kim@example.com", city: "Seattle, WA" },
  {
    name: "Grace Turner",
    email: "grace.turner@example.com",
    city: "Boston, MA",
  },
];

export interface MockOptions {
  /** Set to 0 for predictable tests. */
  failureRate?: number;
  /** Simulated network delay. */
  latencyMs?: number;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function createMockAdapter(
  code: MarketplaceCode,
  options: MockOptions = {}
): MarketplaceAdapter {
  const behaviour = BEHAVIOUR[code];
  const failureRate = options.failureRate ?? behaviour.temporaryFailureRate;
  const latencyMs = options.latencyMs ?? 300;

  async function call() {
    await sleep(latencyMs);
    if (Math.random() < failureRate) {
      throw new TemporaryMarketplaceError(
        `${behaviour.name}: request throttled (429), try again later`
      );
    }
  }

  return {
    code,
    async pushListing(input: ListingPush) {
      await call();
      if (
        behaviour.minPriceCents &&
        input.priceCents < behaviour.minPriceCents
      ) {
        throw new PermanentMarketplaceError(
          `${behaviour.name}: price is below the minimum advertised price of $${(behaviour.minPriceCents / 100).toFixed(2)}`
        );
      }
      return {
        externalId:
          input.externalId ??
          `${behaviour.prefix}-L${randomInt(100_000, 999_999)}`,
      };
    },

    async fetchNewOrders(
      _since: Date,
      catalog: CatalogItem[]
    ): Promise<ExternalOrder[]> {
      await call();
      if (catalog.length === 0) return [];
      // 0–2 new orders per import, 1–2 lines each, from what we actually list there.
      return Array.from({ length: randomInt(0, 3) }, () => {
        const lines = Array.from(
          { length: randomInt(1, 3) },
          () => catalog[randomInt(0, catalog.length)]!
        );
        const unique = [...new Map(lines.map((l) => [l.sku, l])).values()];
        return {
          externalOrderId: `${behaviour.prefix}-${randomInt(10_000_000, 99_999_999)}`,
          placedAt: new Date(),
          customer: CUSTOMERS[randomInt(0, CUSTOMERS.length)]!,
          items: unique.map((item) => ({
            sku: item.sku,
            quantity: 1,
            unitPriceCents: item.priceCents,
          })),
          shippingCents: 0,
        };
      });
    },
  };
}

export type Adapters = Record<MarketplaceCode, MarketplaceAdapter>;

export function createMockAdapters(options: MockOptions = {}): Adapters {
  const codes = Object.keys(BEHAVIOUR) as MarketplaceCode[];
  return Object.fromEntries(
    codes.map((code) => [code, createMockAdapter(code, options)])
  ) as Adapters;
}
