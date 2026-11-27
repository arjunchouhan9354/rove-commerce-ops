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

  // Migrations take a lock for the whole run, which Neon's connection pooler can't hold reliably
  // (the same reason the app uses DIRECT_URL). Use the test database's direct URL for them.
  const migrateUrl = process.env.TEST_DIRECT_URL ?? testUrl;
  if (migrateUrl.includes("-pooler.")) {
    throw new Error(
      'TEST_DATABASE_URL uses Neon\'s pooler ("-pooler" in the host). Add TEST_DIRECT_URL: the same URL without "-pooler".'
    );
  }

  execSync("npx prisma migrate deploy", {
    env: { ...process.env, DATABASE_URL: migrateUrl, DIRECT_URL: migrateUrl },
    stdio: "pipe",
    timeout: 120_000,
  });
}
