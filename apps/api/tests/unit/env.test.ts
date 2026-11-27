import { describe, expect, it } from "vitest";
import { loadEnv } from "../../src/config/env.js";

const valid = {
  DATABASE_URL: "postgresql://u:p@localhost/rove",
  JWT_ACCESS_SECRET: "a-secret-that-is-at-least-32-characters-long",
};

describe("loadEnv", () => {
  it("applies defaults and splits CORS origins", () => {
    const env = loadEnv({
      ...valid,
      CORS_ORIGINS: "http://localhost:3000, https://app.example.com",
    });
    expect(env.PORT).toBe(4000);
    expect(env.ACCESS_TOKEN_TTL_MINUTES).toBe(15);
    expect(env.CORS_ORIGINS).toEqual([
      "http://localhost:3000",
      "https://app.example.com",
    ]);
  });

  it("refuses to start with a non-Postgres database URL", () => {
    expect(() =>
      loadEnv({ ...valid, DATABASE_URL: "mysql://u:p@localhost/rove" })
    ).toThrow(/DATABASE_URL/);
  });

  it("refuses to start with a short JWT secret", () => {
    expect(() => loadEnv({ ...valid, JWT_ACCESS_SECRET: "short" })).toThrow(
      /JWT_ACCESS_SECRET/
    );
  });
});
