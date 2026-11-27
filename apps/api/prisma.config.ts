import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // Migrations need a direct connection: Neon's pooled ("-pooler") URL can't hold the lock
    // Prisma takes while migrating. The app itself uses the pooled DATABASE_URL.
    // `prisma generate` doesn't need a database, so CI can run it without either variable.
    url: process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? "",
  },
});
