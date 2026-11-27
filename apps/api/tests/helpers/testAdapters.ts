import type { MarketplaceCode } from "../../src/generated/prisma/client.js";
import type { Adapters } from "../../src/modules/marketplaces/adapters/mockAdapter.js";
import {
  PermanentMarketplaceError,
  TemporaryMarketplaceError,
  type ExternalOrder,
  type ListingPush,
  type MarketplaceAdapter,
} from "../../src/modules/marketplaces/adapters/types.js";

/**
 * Marketplaces whose behaviour a test controls exactly:
 *   script.failures = ["temporary", "temporary"]  → the next two pushes fail, then they succeed
 *   script.orders = [...]                          → what the next order imports return
 *   script.beforePushResolves = async () => {...}  → run something while a push is "in flight"
 */
export interface AdapterScript {
  failures: ("temporary" | "permanent")[];
  pushes: ListingPush[];
  orders: ExternalOrder[];
  beforePushResolves: (() => Promise<void>) | null;
}

const CODES: MarketplaceCode[] = [
  "AMAZON",
  "WALMART",
  "SHOPIFY",
  "EBAY",
  "BESTBUY",
];

export function createTestAdapters(): Adapters & {
  script: Record<MarketplaceCode, AdapterScript>;
  reset(): void;
} {
  const script = {} as Record<MarketplaceCode, AdapterScript>;
  const reset = () => {
    for (const code of CODES)
      script[code] = {
        failures: [],
        pushes: [],
        orders: [],
        beforePushResolves: null,
      };
  };
  reset();

  const adapter = (code: MarketplaceCode): MarketplaceAdapter => ({
    code,
    async pushListing(input) {
      const s = script[code];
      s.pushes.push(input);
      if (s.beforePushResolves) await s.beforePushResolves();
      const failure = s.failures.shift();
      if (failure === "temporary")
        throw new TemporaryMarketplaceError(`${code}: throttled (test)`);
      if (failure === "permanent")
        throw new PermanentMarketplaceError(`${code}: rejected (test)`);
      return { externalId: input.externalId ?? `${code}-EXT-${input.sku}` };
    },
    async fetchNewOrders() {
      const s = script[code];
      const failure = s.failures.shift();
      if (failure === "temporary")
        throw new TemporaryMarketplaceError(`${code}: timeout (test)`);
      return structuredClone(s.orders);
    },
  });

  return {
    ...(Object.fromEntries(
      CODES.map((code) => [code, adapter(code)])
    ) as Adapters),
    script,
    reset,
  };
}
