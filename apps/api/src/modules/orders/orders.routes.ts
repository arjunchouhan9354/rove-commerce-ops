import { Router } from "express";
import { requirePermission } from "../../middleware/auth.js";
import type { ModuleDeps } from "../moduleDeps.js";
import { createOrdersController } from "./orders.controller.js";
import { createOrdersService } from "./orders.service.js";

/** Mounted at /api/v1/orders */
export function ordersRoutes({
  prisma,
  events,
  requireAuth,
}: ModuleDeps): Router {
  const controller = createOrdersController(
    createOrdersService({ prisma, events })
  );
  const router = Router();

  router.use(requireAuth);
  router.get("/", requirePermission("orders:read"), controller.list);
  router.post("/", requirePermission("orders:manage"), controller.create);
  router.get("/:id", requirePermission("orders:read"), controller.get);
  // Which status needs which permission is decided per request (see workflow.ts),
  // because confirming and shipping need different permissions.
  router.post(
    "/:id/status",
    requirePermission("orders:read"),
    controller.changeStatus
  );

  return router;
}
