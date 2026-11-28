import { execSync } from "node:child_process";
import { E2E } from "./e2e-env.js";

/**
 * Runs once before the browser tests (and before the servers start):
 * brings the test database to the latest migration and fills it with the demo data,
 * so every run starts from the same known state.
 */
export default function globalSetup() {
  const env = {
    ...process.env,
    DATABASE_URL: E2E.databaseUrl,
    DIRECT_URL: E2E.directUrl,
  };
  // Retries: a free-tier Neon database may be waking up, or briefly unreachable.
  const run = (command: string, url: string) => {
    for (let attempt = 1; ; attempt++) {
      try {
        execSync(command, {
          cwd: E2E.apiDir,
          env: { ...env, DATABASE_URL: url },
          stdio: "inherit",
          timeout: 300_000,
        });
        return;
      } catch (error) {
        if (attempt === 3) throw error;
        console.warn(
          `"${command}" failed (attempt ${attempt}), retrying in 10 s`
        );
        // A plain synchronous 10-second wait (works the same on Windows and Linux).
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10_000);
      }
    }
  };

  run("npx prisma migrate deploy", E2E.directUrl);
  // tsx directly (not `npm run db:seed`), so apps/api/.env is never loaded.
  run("npx tsx prisma/seed.ts", E2E.databaseUrl);
}
