import { describe, expect, it } from "vitest";
import { canMove, nextActionsFor } from "../../src/modules/orders/workflow.js";

describe("order workflow", () => {
  it("allows the normal path, one step at a time", () => {
    expect(canMove("PENDING", "CONFIRMED")).toBe(true);
    expect(canMove("CONFIRMED", "PACKED")).toBe(true);
    expect(canMove("PACKED", "SHIPPED")).toBe(true);
    expect(canMove("SHIPPED", "DELIVERED")).toBe(true);
  });

  it("blocks skipping steps, going backwards, and leaving a final status", () => {
    expect(canMove("PENDING", "SHIPPED")).toBe(false);
    expect(canMove("SHIPPED", "PACKED")).toBe(false);
    expect(canMove("DELIVERED", "CANCELLED")).toBe(false);
    expect(canMove("CANCELLED", "CONFIRMED")).toBe(false);
  });

  it("allows cancelling before shipping, never after", () => {
    expect(canMove("PENDING", "CANCELLED")).toBe(true);
    expect(canMove("PACKED", "CANCELLED")).toBe(true);
    expect(canMove("SHIPPED", "CANCELLED")).toBe(false);
  });

  it("shows each role only the buttons it may press", () => {
    expect(nextActionsFor("PENDING", "MANAGER")).toEqual([
      "CONFIRMED",
      "CANCELLED",
    ]);
    expect(nextActionsFor("PENDING", "WAREHOUSE")).toEqual([]); // can't confirm
    expect(nextActionsFor("CONFIRMED", "WAREHOUSE")).toEqual(["PACKED"]); // can't cancel
    expect(nextActionsFor("PACKED", "VIEWER")).toEqual([]);
  });
});
