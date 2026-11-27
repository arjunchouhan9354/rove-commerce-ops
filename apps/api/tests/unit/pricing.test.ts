import { describe, expect, it } from "vitest";
import {
  effectivePriceCents,
  effectiveQuantity,
} from "../../src/modules/marketplaces/pricing.js";

describe("what a marketplace shows", () => {
  it("uses the listing's own price when it has one", () => {
    expect(effectivePriceCents({ priceOverrideCents: 9999 }, 11999)).toBe(9999);
    expect(effectivePriceCents({ priceOverrideCents: null }, 11999)).toBe(
      11999
    );
  });

  it("holds back the safety buffer, never going below zero", () => {
    expect(effectiveQuantity({ stockOverride: null, stockBuffer: 5 }, 20)).toBe(
      15
    );
    expect(effectiveQuantity({ stockOverride: null, stockBuffer: 5 }, 3)).toBe(
      0
    );
  });

  it("a fixed stock override wins (e.g. 0 pauses sales there)", () => {
    expect(effectiveQuantity({ stockOverride: 0, stockBuffer: 2 }, 100)).toBe(
      0
    );
  });
});
