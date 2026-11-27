import { tmpdir } from "node:os";
import path from "node:path";
import request from "supertest";
import type { Express } from "express";
import { createLocalStorage } from "../../src/lib/storage.js";
import { createInlineQueue } from "../../src/jobs/inlineQueue.js";
import { createMemoryEventBus } from "../../src/lib/events.js";
import { createJobHandlers } from "../../src/jobs/handlers.js";
import { createTestAdapters } from "./testAdapters.js";
import { createApp } from "../../src/app.js";
import type { AppEnv } from "../../src/config/env.js";
import type { Role } from "../../src/generated/prisma/client.js";
import { createLogger } from "../../src/lib/logger.js";
import { hashPassword } from "../../src/lib/password.js";
import { createPrisma, type PrismaClient } from "../../src/lib/prisma.js";

export const TEST_ENV: AppEnv = {
  NODE_ENV: "test",
  CORS_ORIGINS: ["http://localhost:3000"],
  JWT_ACCESS_SECRET: "test-secret-that-is-at-least-32-characters-long",
  ACCESS_TOKEN_TTL_MINUTES: 15,
  REFRESH_TOKEN_TTL_DAYS: 7,
  API_RATE_LIMIT: 10_000,
  LOGIN_RATE_LIMIT: 1_000,
};

export const TEST_PASSWORD = "Test@12345";

let prisma: PrismaClient | null = null;

/** One Prisma client per test file, connected to the TEST database only. */
export function testPrisma(): PrismaClient {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("TEST_DATABASE_URL is not set");
  prisma ??= createPrisma(url);
  return prisma;
}

export async function disconnectTestPrisma() {
  await prisma?.$disconnect();
  prisma = null;
}

/** Uploaded files in tests go to a throwaway folder, served the same way as in local development. */
export const testStorage = createLocalStorage(
  path.join(tmpdir(), `rove-test-uploads-${process.pid}`)
);

const silentLogger = createLogger({ NODE_ENV: "test", LOG_LEVEL: "silent" });

/** Jobs queue up in memory; a test runs them (retries included) with `await runJobs()`. */
export const testQueue = createInlineQueue(silentLogger);
export const runJobs = () => testQueue.runPending();

/** Live events stay in memory; tests can subscribe to check what was announced. */
export const testEvents = createMemoryEventBus();

/** Scripted marketplaces: tests decide exactly when they fail (see testAdapters.ts). */
export const testAdapters = createTestAdapters();

export function buildTestApp(overrides: Partial<AppEnv> = {}): Express {
  testQueue.setHandlers(
    createJobHandlers({
      prisma: testPrisma(),
      adapters: testAdapters,
      queue: testQueue,
      logger: silentLogger,
      events: testEvents,
    })
  );
  return createApp({
    env: { ...TEST_ENV, ...overrides },
    logger: silentLogger,
    prisma: testPrisma(),
    storage: testStorage,
    queue: testQueue,
    events: testEvents,
    localPublicDir: testStorage.publicDir,
  });
}

/** Empties every table, so each test starts from nothing. */
export async function resetDatabase() {
  const db = testPrisma();
  const tables = await db.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables
     WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  const list = tables.map((t) => `"${t.tablename}"`).join(", ");
  await db.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
}

// bcrypt is slow on purpose, so hash the shared test password once.
let passwordHash: Promise<string> | null = null;

export async function createUser(
  role: Role,
  overrides: { email?: string; name?: string; isActive?: boolean } = {}
) {
  passwordHash ??= hashPassword(TEST_PASSWORD);
  return testPrisma().user.create({
    data: {
      email: overrides.email ?? `${role.toLowerCase()}@test.dev`,
      name: overrides.name ?? `Test ${role}`,
      role,
      isActive: overrides.isActive ?? true,
      passwordHash: await passwordHash,
    },
  });
}

/** Logs in and returns the access token and the refresh cookie (as a "name=value" string). */
export async function login(
  app: Express,
  email: string,
  password = TEST_PASSWORD
) {
  const res = await request(app)
    .post("/api/v1/auth/login")
    .send({ email, password });
  return {
    res,
    accessToken: res.body?.data?.accessToken as string,
    refreshCookie: readRefreshCookie(res.headers["set-cookie"]),
  };
}

/** Pulls "rove_rt=<value>" out of a Set-Cookie header. */
export function readRefreshCookie(
  setCookie: string | string[] | undefined
): string {
  const cookies = Array.isArray(setCookie)
    ? setCookie
    : setCookie
      ? [setCookie]
      : [];
  const cookie = cookies.find((c) => c.startsWith("rove_rt="));
  return cookie ? cookie.split(";")[0]! : "";
}
