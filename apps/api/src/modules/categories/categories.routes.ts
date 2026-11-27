import { Router } from "express";
import { requirePermission } from "../../middleware/auth.js";
import type { ModuleDeps } from "../moduleDeps.js";
import { createCategoriesController } from "./categories.controller.js";
import { createCategoriesService } from "./categories.service.js";

/** Mounted at /api/v1/categories */
export function categoriesRoutes({ prisma, requireAuth }: ModuleDeps): Router {
  const controller = createCategoriesController(
    createCategoriesService({ prisma })
  );
  const router = Router();

  router.use(requireAuth);
  router.get("/", requirePermission("products:read"), controller.tree);
  router.post("/", requirePermission("products:write"), controller.create);
  router.patch("/:id", requirePermission("products:write"), controller.update);

  return router;
}
