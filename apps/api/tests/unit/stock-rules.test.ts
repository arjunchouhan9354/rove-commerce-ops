import { describe, expect, it } from "vitest";
import { crossedBelowThreshold } from "../../src/modules/inventory/stock.js";

describe("low-stock alert rule", () => {
  it("fires only when stock crosses from at/above the threshold to below it", () => {
    expect(crossedBelowThreshold(10, 9, 10)).toBe(true); // 10 → 9 with threshold 10: crossed
    expect(crossedBelowThreshold(25, 3, 10)).toBe(true); // a big drop also counts
  });

  it("stays quiet while stock is already low, or still above the threshold", () => {
    expect(crossedBelowThreshold(9, 8, 10)).toBe(false); // already low: no repeat alert per sale
    expect(crossedBelowThreshold(20, 10, 10)).toBe(false); // exactly at the threshold is fine
    expect(crossedBelowThreshold(5, 12, 10)).toBe(false); // restocked: going up never alerts
  });
});
