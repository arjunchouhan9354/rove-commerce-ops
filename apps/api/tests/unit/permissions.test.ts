import { describe, expect, it } from "vitest";
import {
  can,
  PERMISSIONS,
  permissionsFor,
  type Permission,
} from "../../src/modules/auth/permissions.js";

describe("permissions", () => {
  it("ADMIN has every permission", () => {
    for (const permission of Object.keys(PERMISSIONS) as Permission[]) {
      expect(can("ADMIN", permission)).toBe(true);
    }
  });

  it("VIEWER can read but never change anything", () => {
    const viewer = permissionsFor("VIEWER");
    expect(viewer).toContain("orders:read");
    expect(
      viewer.every((p) => p.endsWith(":read") || p.endsWith(":view"))
    ).toBe(true);
  });

  it("WAREHOUSE can ship orders but not confirm or cancel them", () => {
    expect(can("WAREHOUSE", "orders:fulfil")).toBe(true);
    expect(can("WAREHOUSE", "orders:manage")).toBe(false);
    expect(can("WAREHOUSE", "inventory:write")).toBe(true);
    expect(can("WAREHOUSE", "products:write")).toBe(false);
  });

  it("SUPPORT works tickets but can't touch stock or users", () => {
    expect(can("SUPPORT", "support:write")).toBe(true);
    expect(can("SUPPORT", "inventory:write")).toBe(false);
    expect(can("SUPPORT", "users:manage")).toBe(false);
  });

  it("only ADMIN manages users", () => {
    expect(PERMISSIONS["users:manage"]).toEqual(["ADMIN"]);
  });
});
