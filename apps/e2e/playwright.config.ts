import { tmpdir } from "node:os";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { E2E } from "./e2e-env.js";

const CI = Boolean(process.env.CI);

/**
 * End-to-end tests: a real browser against the real API and a production build of the web app,
 * on the seeded TEST database. Run with `npm run test:e2e` from the repo root.
 *
 * Playwright starts both servers itself (below), on their own ports.
 */
export default defineConfig({
  testDir: "tests",
  globalSetup: "./global-setup.ts",
  // The tests share one database and some change it (orders, stock), so one at a time.
  workers: 1,
  fullyParallel: false,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  retries: CI ? 1 : 0,
  forbidOnly: CI,
  reporter: CI ? [["github"], ["html", { open: "never" }]] : [["list"]],
  use: {
    baseURL: E2E.webUrl,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],

  webServer: [
    {
      // The API, with every setting given explicitly (apps/api/.env is not loaded).
      command: "npx tsx src/server.ts",
      cwd: E2E.apiDir,
      url: `${E2E.apiUrl}/api/ready`,
      timeout: 120_000,
      reuseExistingServer: false,
      env: {
        NODE_ENV: "test",
        LOG_LEVEL: "warn",
        PORT: String(E2E.apiPort),
        DATABASE_URL: E2E.databaseUrl,
        CORS_ORIGINS: E2E.webUrl,
        JWT_ACCESS_SECRET: "e2e-secret-that-is-at-least-32-characters-long",
        API_RATE_LIMIT: "100000",
        LOGIN_RATE_LIMIT: "1000",
        STORAGE_DRIVER: "local",
        UPLOAD_DIR: path.join(tmpdir(), "rove-e2e-uploads"),
        // No background jobs: a random marketplace import mid-test would change what we assert.
        RUN_WORKER: "false",
        // CI passes a Redis service, so live events and the dashboard cache run on Redis there.
        ...(process.env.E2E_REDIS_URL
          ? { REDIS_URL: process.env.E2E_REDIS_URL }
          : {}),
      },
    },
    {
      // A production build of the web app, in its own folder (.next-e2e), pointed at that API.
      command: "npx next build && npx next start",
      cwd: E2E.webDir,
      url: `${E2E.webUrl}/login`,
      timeout: 600_000, // includes the build
      reuseExistingServer: false,
      env: {
        PORT: String(E2E.webPort),
        API_URL: E2E.apiUrl,
        NEXT_DIST_DIR: ".next-e2e",
        NEXT_TELEMETRY_DISABLED: "1",
      },
    },
  ],
});
