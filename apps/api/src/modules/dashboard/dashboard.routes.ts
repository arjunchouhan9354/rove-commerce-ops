import { Router } from "express";
import { z } from "zod";
import { requirePermission } from "../../middleware/auth.js";
import { handle } from "../../middleware/validate.js";
import type { ModuleDeps } from "../moduleDeps.js";
import {
  createDashboardService,
  DASHBOARD_CACHE_PREFIX,
} from "./dashboard.service.js";

export const summaryQuery = z.object({
  days: z.enum(["7", "30", "90"]).default("30").transform(Number),
});

/** Mounted at /api/v1/dashboard. */
export function dashboardRoutes({
  prisma,
  cache,
  events,
  requireAuth,
}: ModuleDeps): Router {
  const router = Router();
  const service = createDashboardService({ prisma, cache });

  // Any change to orders, stock, listings or tickets makes the cached numbers old: drop them.
  // (The browser hears the same event and refetches, so the dashboard updates live.)
  events.subscribe((event) => {
    if (event.type !== "notifications.changed")
      void cache.clear(DASHBOARD_CACHE_PREFIX);
  });

  router.use(requireAuth);
  router.get(
    "/summary",
    requirePermission("dashboard:view"),
    handle({ query: summaryQuery }, async ({ query }, _req, res) => {
      res.json({ data: await service.summary(query.days) });
    })
  );
  return router;
}
