import cookieParser from "cookie-parser";
import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import swaggerUi from "swagger-ui-express";
import type { Logger } from "pino";
import type { AppEnv } from "./config/env.js";
import type { PrismaClient } from "./lib/prisma.js";
import { LOCAL_PUBLIC_PATH, type FileStorage } from "./lib/storage.js";
import type { JobQueue } from "./jobs/queue.js";
import type { EventBus } from "./lib/events.js";
import { createMemoryCache, type Cache } from "./lib/cache.js";
import { buildOpenApiDocument } from "./docs/openapi.js";
import { createRequireAuth } from "./middleware/auth.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import { createApiRateLimit } from "./middleware/rateLimit.js";
import { requestLogger } from "./middleware/requestLogger.js";
import { authRoutes } from "./modules/auth/auth.routes.js";
import { categoriesRoutes } from "./modules/categories/categories.routes.js";
import { eventsRoutes } from "./modules/events/events.routes.js";
import { dashboardRoutes } from "./modules/dashboard/dashboard.routes.js";
import { customersRoutes } from "./modules/customers/customers.routes.js";
import { healthRoutes } from "./modules/health/health.routes.js";
import { inventoryRoutes } from "./modules/inventory/inventory.routes.js";
import { marketplacesRoutes } from "./modules/marketplaces/marketplaces.routes.js";
import type { ModuleDeps } from "./modules/moduleDeps.js";
import { notificationsRoutes } from "./modules/notifications/notifications.routes.js";
import { ordersRoutes } from "./modules/orders/orders.routes.js";
import { productsRoutes } from "./modules/products/products.routes.js";
import { searchRoutes } from "./modules/search/search.routes.js";
import { supportRoutes } from "./modules/support/support.routes.js";
import { usersRoutes } from "./modules/users/users.routes.js";

/** Everything the app needs from outside. Tests pass their own versions. */
export interface AppDeps {
  env: AppEnv;
  logger: Logger;
  prisma: PrismaClient;
  storage: FileStorage;
  queue: JobQueue;
  events: EventBus;
  /** Shared cache for expensive reads. Defaults to this process's memory. */
  cache?: Cache;
  /** Set only with local storage: the folder whose public files the API serves itself. */
  localPublicDir?: string;
}

/** Builds the Express app. It doesn't listen on a port, so tests can call it directly. */
export function createApp({
  env,
  logger,
  prisma,
  storage,
  queue,
  events,
  cache = createMemoryCache(),
  localPublicDir,
}: AppDeps): Express {
  const app = express();

  // We run behind one proxy (Render / Vercel). This makes req.ip the real client IP for rate limiting.
  app.set("trust proxy", 1);

  // Security headers, then CORS (only our own frontend origins, with cookies).
  app.use(helmet());
  app.use(cors({ origin: env.CORS_ORIGINS, credentials: true }));

  app.use(requestLogger(logger));
  app.use(express.json({ limit: "100kb" }));
  app.use(cookieParser());

  // Public product images in local development (in production they come straight from the bucket).
  if (localPublicDir) {
    app.use(
      LOCAL_PUBLIC_PATH,
      express.static(localPublicDir, {
        index: false,
        dotfiles: "deny",
        immutable: true, // a new upload always gets a new file name
        maxAge: "365d",
      })
    );
  }

  // API docs (Swagger UI) and the raw OpenAPI document, built from the routes' own Zod schemas.
  const openApi = buildOpenApiDocument();
  app.get("/api/docs.json", (_req, res) => {
    res.json(openApi);
  });
  app.use(
    "/api/docs",
    swaggerUi.serve,
    swaggerUi.setup(openApi, {
      customSiteTitle: "Rove Commerce Ops API",
      swaggerOptions: { persistAuthorization: true },
    })
  );

  app.use("/api", createApiRateLimit(env.API_RATE_LIMIT));
  app.use("/api", healthRoutes(prisma));

  // Feature modules. Each one gets the same dependencies.
  const deps: ModuleDeps = {
    env,
    prisma,
    storage,
    queue,
    events,
    cache,
    requireAuth: createRequireAuth(env.JWT_ACCESS_SECRET),
  };
  app.use("/api/v1/auth", authRoutes(deps));
  app.use("/api/v1/users", usersRoutes(deps));
  app.use("/api/v1/categories", categoriesRoutes(deps));
  app.use("/api/v1/products", productsRoutes(deps));
  app.use("/api/v1/inventory", inventoryRoutes(deps));
  app.use("/api/v1/orders", ordersRoutes(deps));
  app.use("/api/v1/customers", customersRoutes(deps));
  app.use("/api/v1/marketplaces", marketplacesRoutes(deps));
  app.use("/api/v1/support", supportRoutes(deps));
  app.use("/api/v1/events", eventsRoutes(deps));
  app.use("/api/v1/dashboard", dashboardRoutes(deps));
  app.use("/api/v1/search", searchRoutes(deps));
  app.use("/api/v1", notificationsRoutes(deps));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
