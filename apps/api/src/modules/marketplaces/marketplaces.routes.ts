import { Router } from "express";
import { requirePermission } from "../../middleware/auth.js";
import type { ModuleDeps } from "../moduleDeps.js";
import { createMarketplacesController } from "./marketplaces.controller.js";
import { createMarketplacesService } from "./marketplaces.service.js";

/** Mounted at /api/v1/marketplaces */
export function marketplacesRoutes({
  prisma,
  queue,
  events,
  requireAuth,
}: ModuleDeps): Router {
  const controller = createMarketplacesController(
    createMarketplacesService({ prisma, queue, events })
  );
  const read = requirePermission("marketplaces:read");
  const manage = requirePermission("marketplaces:manage");
  const router = Router();

  router.use(requireAuth);

  router.get("/", read, controller.overview);
  router.get("/runs", read, controller.runs);
  router.get("/listings", read, controller.listListings);
  router.post("/listings", manage, controller.createListing);
  router.patch("/listings/:id", manage, controller.updateListing);
  router.post("/listings/:id/sync", manage, controller.syncListing);
  router.post("/:id/sync", manage, controller.syncMarketplace);
  router.post("/:id/import-orders", manage, controller.importOrders);

  return router;
}
