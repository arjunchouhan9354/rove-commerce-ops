import { Router } from "express";
import { requirePermission } from "../../middleware/auth.js";
import type { ModuleDeps } from "../moduleDeps.js";
import { createInventoryController } from "./inventory.controller.js";
import { createInventoryService } from "./inventory.service.js";

/** Mounted at /api/v1/inventory */
export function inventoryRoutes({
  prisma,
  events,
  requireAuth,
}: ModuleDeps): Router {
  const controller = createInventoryController(
    createInventoryService({ prisma, events })
  );
  const read = requirePermission("inventory:read");
  const write = requirePermission("inventory:write");
  const router = Router();

  router.use(requireAuth);

  router.get("/", read, controller.list);
  router.get("/summary", read, controller.summary);
  router.get("/warehouses", read, controller.warehouses);
  router.get("/movements", read, controller.movements);
  router.get("/variants/:variantId", read, controller.variantStock);

  router.post("/adjustments", write, controller.adjust);
  router.post("/transfers", write, controller.transfer);
  router.put("/thresholds", write, controller.setThreshold);

  return router;
}
