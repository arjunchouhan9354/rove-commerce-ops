import { Router } from "express";
import type { PrismaClient } from "../../lib/prisma.js";

/**
 * /health: is the process running? (used by the hosting platform to restart a dead process)
 * /ready:  can it reach the database? (a running process with a broken database is not ready)
 */
export function healthRoutes(prisma: Pick<PrismaClient, "$queryRaw">): Router {
  const router = Router();

  router.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  router.get("/ready", async (req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ status: "ready", database: "ok" });
    } catch (err) {
      req.log.error({ err }, "Readiness check failed");
      res.status(503).json({ status: "not_ready", database: "unreachable" });
    }
  });

  return router;
}
