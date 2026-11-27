import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { createLogger } from "../../src/lib/logger.js";
import type { PrismaClient } from "../../src/lib/prisma.js";
import {
  TEST_ENV,
  testEvents,
  testQueue,
  testStorage,
} from "../helpers/testApp.js";

// These checks don't need a database, so Prisma is replaced by a tiny stand-in.
function buildApp(databaseUp = true) {
  const prisma = {
    $queryRaw: async () => {
      if (!databaseUp) throw new Error("connection refused");
      return [{ "?column?": 1 }];
    },
  } as unknown as PrismaClient;
  return createApp({
    env: TEST_ENV,
    logger: createLogger({ NODE_ENV: "test", LOG_LEVEL: "silent" }),
    prisma,
    storage: testStorage,
    queue: testQueue,
    events: testEvents,
  });
}

describe("app basics", () => {
  it("GET /api/health returns ok with a request ID and security headers", async () => {
    const res = await request(buildApp()).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
    expect(res.headers["x-request-id"]).toBeTruthy();
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-powered-by"]).toBeUndefined();
  });

  it("GET /api/ready returns 503 when the database is unreachable", async () => {
    const res = await request(buildApp(false)).get("/api/ready");
    expect(res.status).toBe(503);
    expect(res.body.database).toBe("unreachable");
  });

  it("unknown routes return a JSON 404", async () => {
    const res = await request(buildApp()).get("/api/v1/nope");
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("ROUTE_NOT_FOUND");
  });

  it("invalid JSON returns 400 INVALID_JSON", async () => {
    const res = await request(buildApp())
      .post("/api/health")
      .set("Content-Type", "application/json")
      .send("{bad json");
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("INVALID_JSON");
  });

  it("CORS allows only the configured origin", async () => {
    const allowed = await request(buildApp())
      .get("/api/health")
      .set("Origin", "http://localhost:3000");
    expect(allowed.headers["access-control-allow-origin"]).toBe(
      "http://localhost:3000"
    );
    const blocked = await request(buildApp())
      .get("/api/health")
      .set("Origin", "https://evil.example.com");
    expect(blocked.headers["access-control-allow-origin"]).toBeUndefined();
  });
});
