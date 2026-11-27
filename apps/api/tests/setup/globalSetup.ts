import { execSync } from "node:child_process";

/**
 * Runs once before all tests: brings the TEST database up to the latest migration.
 * Refuses to run against the main database, because tests delete all rows.
 */
export default function globalSetup() {
  const testUrl = process.env.TEST_DATABASE_URL;
  if (!testUrl) {
    throw new Error(
      "TEST_DATABASE_URL is not set. Add a separate test database URL to apps/api/.env (see .env.example)."
    );
  }
  if (testUrl === process.env.DATABASE_URL) {
    throw new Error(
      "TEST_DATABASE_URL must not be the main DATABASE_URL: tests delete all data."
    );
  }

  execSync("npx prisma migrate deploy", {
    env: { ...process.env, DATABASE_URL: testUrl, DIRECT_URL: testUrl },
    stdio: "pipe",
    // A pooled Neon URL can hang on migrations; fail with a clear message instead of waiting forever.
    timeout: 120_000,
  });
}
