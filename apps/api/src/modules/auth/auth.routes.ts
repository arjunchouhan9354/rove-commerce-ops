import { Router } from "express";
import { createLoginRateLimit } from "../../middleware/rateLimit.js";
import type { ModuleDeps } from "../moduleDeps.js";
import { createAuthController } from "./auth.controller.js";
import { createAuthService } from "./auth.service.js";

/** Mounted at /api/v1/auth */
export function authRoutes({ prisma, env, requireAuth }: ModuleDeps): Router {
  const controller = createAuthController(
    createAuthService({ prisma, env }),
    env
  );
  const router = Router();

  // Public: these work from the refresh cookie, not an access token.
  router.post(
    "/login",
    createLoginRateLimit(env.LOGIN_RATE_LIMIT),
    controller.login
  );
  router.post("/refresh", controller.refresh);
  router.post("/logout", controller.logout);

  // Logged in
  router.get("/me", requireAuth, controller.me);
  router.post("/logout-all", requireAuth, controller.logoutEverywhere);
  router.get("/sessions", requireAuth, controller.listSessions);
  router.delete("/sessions/:id", requireAuth, controller.revokeSession);

  return router;
}
