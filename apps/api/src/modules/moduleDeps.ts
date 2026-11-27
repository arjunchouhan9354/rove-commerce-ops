import type { RequestHandler } from "express";
import type { AppEnv } from "../config/env.js";
import type { PrismaClient } from "../lib/prisma.js";

/** What every module's routes receive from app.ts. */
export interface ModuleDeps {
  env: AppEnv;
  prisma: PrismaClient;
  requireAuth: RequestHandler;
}
