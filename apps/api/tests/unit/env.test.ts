import { describe, expect, it } from "vitest";
import { loadEnv } from "../../src/config/env.js";

describe("loadEnv", () => {
  it("applies defaults and splits CORS origins", () => {
    const env = loadEnv({
      DATABASE_URL: "postgresql://u:p@localhost/rove",
      CORS_ORIGINS: "http://localhost:3000, https://app.example.com",
    });
    expect(env.PORT).toBe(4000);
    expect(env.CORS_ORIGINS).toEqual([
      "http://localhost:3000",
      "https://app.example.com",
    ]);
  });

  it("refuses to start with a non-Postgres database URL", () => {
    expect(() =>
      loadEnv({ DATABASE_URL: "mysql://u:p@localhost/rove" })
    ).toThrow(/DATABASE_URL/);
  });
});
