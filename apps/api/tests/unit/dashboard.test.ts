import { describe, expect, it } from "vitest";
import {
  fillDays,
  percentChange,
} from "../../src/modules/dashboard/dashboard.service.js";

describe("percentChange", () => {
  it("rounds to one decimal", () => {
    expect(percentChange(150, 100)).toBe(50);
    expect(percentChange(2, 3)).toBe(-33.3);
  });
  it("is null when there is nothing to compare with", () => {
    expect(percentChange(500, 0)).toBeNull();
  });
});

describe("fillDays", () => {
  it("adds the missing days as zero, in order", () => {
    const from = new Date("2026-11-01T00:00:00Z");
    const days = fillDays(
      [{ day: "2026-11-02", revenueCents: 900, orders: 1 }],
      from,
      3
    );
    expect(days).toEqual([
      { day: "2026-11-01", revenueCents: 0, orders: 0 },
      { day: "2026-11-02", revenueCents: 900, orders: 1 },
      { day: "2026-11-03", revenueCents: 0, orders: 0 },
    ]);
  });
});
