import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseEnv } from "node:util";

/**
 * Where the end-to-end run gets its database, and the guard that keeps it off real data.
 *
 * The e2e run SEEDS the database, which empties every table first. So it uses the TEST database
 * only: from the environment (CI) or, locally, the TEST_* lines of apps/api/.env. Only those
 * two keys are taken from the file, so nothing else in it (the main DATABASE_URL, storage keys)
 * can leak into the servers this run starts.
 */

const API_DIR = path.resolve(import.meta.dirname, "../api");

function fromApiEnvFile(key: string): string | undefined {
  const file = path.join(API_DIR, ".env");
  if (!existsSync(file)) return undefined;
  return parseEnv(readFileSync(file, "utf8"))[key];
}

const databaseUrl =
  process.env.TEST_DATABASE_URL ?? fromApiEnvFile("TEST_DATABASE_URL");
if (!databaseUrl) {
  throw new Error(
    "TEST_DATABASE_URL is not set (in the environment or apps/api/.env)."
  );
}

/** Refuses anything that isn't clearly a test database. */
function assertTestDatabase(url: string) {
  const { hostname, pathname } = new URL(url);
  const isLocal = hostname === "localhost" || hostname === "127.0.0.1";
  if (!isLocal && pathname !== "/rove_test") {
    throw new Error(
      `End-to-end tests reset their database; refusing to use "${pathname.slice(1)}" on ${hostname}. Use rove_test.`
    );
  }
}
assertTestDatabase(databaseUrl);

const directUrl =
  process.env.TEST_DIRECT_URL ??
  fromApiEnvFile("TEST_DIRECT_URL") ??
  databaseUrl;
assertTestDatabase(directUrl);

export const E2E = {
  apiDir: API_DIR,
  webDir: path.resolve(import.meta.dirname, "../web"),
  // The direct (non-pooler) URL for everything: one short test run needs few connections,
  // and it avoids the pooler's DNS name, which some networks resolve unreliably.
  databaseUrl: directUrl,
  /** Migrations need a direct (non-pooler) connection on Neon. */
  directUrl,
  // Own ports, so the run never collides with the dev servers on 3000/4000.
  apiPort: 4100,
  webPort: 3100,
  get webUrl() {
    return `http://localhost:${this.webPort}`;
  },
  get apiUrl() {
    return `http://localhost:${this.apiPort}`;
  },
  password: "Demo@1234",
};
