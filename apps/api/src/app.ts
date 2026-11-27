import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import type { Logger } from "pino";
import type { Env } from "./config/env.js";
import type { PrismaClient } from "./lib/prisma.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import { apiRateLimit } from "./middleware/rateLimit.js";
import { requestLogger } from "./middleware/requestLogger.js";
import { healthRoutes } from "./modules/health/health.routes.js";

/** Everything the app needs from outside. Tests pass their own versions. */
export interface AppDeps {
  env: Pick<Env, "CORS_ORIGINS">;
  logger: Logger;
  prisma: PrismaClient;
}

/** Builds the Express app. It doesn't listen on a port, so tests can call it directly. */
export function createApp({ env, logger, prisma }: AppDeps): Express {
  const app = express();

  // We run behind one proxy (Render / Vercel). This makes req.ip the real client IP for rate limiting.
  app.set("trust proxy", 1);

  // Security headers, then CORS (only our own frontend origins, with cookies).
  app.use(helmet());
  app.use(cors({ origin: env.CORS_ORIGINS, credentials: true }));

  app.use(requestLogger(logger));
  app.use(express.json({ limit: "100kb" }));

  app.use("/api", apiRateLimit);
  app.use("/api", healthRoutes(prisma));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
