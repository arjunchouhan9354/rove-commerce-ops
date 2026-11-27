import { Router } from "express";
import { requirePermission } from "../../middleware/auth.js";
import type { ModuleDeps } from "../moduleDeps.js";
import { createUsersController } from "./users.controller.js";
import { createUsersService } from "./users.service.js";

/** Mounted at /api/v1/users. Admin only. */
export function usersRoutes({ prisma, requireAuth }: ModuleDeps): Router {
  const controller = createUsersController(createUsersService({ prisma }));
  const router = Router();

  router.use(requireAuth, requirePermission("users:manage"));
  router.get("/", controller.list);
  router.post("/", controller.create);
  router.patch("/:id", controller.update);

  return router;
}
