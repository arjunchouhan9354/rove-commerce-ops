import { config } from "dotenv";
import { defineConfig } from "vitest/config";

// Load apps/api/.env so tests can read TEST_DATABASE_URL locally (CI sets it directly).
config({ quiet: true });

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    // Applies migrations to the test database once, before any test file runs.
    globalSetup: ["tests/setup/globalSetup.ts"],
    // Closes the test database connection after each file.
    setupFiles: ["tests/setup/afterEachFile.ts"],
    // Integration tests share one database and empty it between tests, so files run one at a time.
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 60_000,
  },
});
