import { Router } from "express";
import { z } from "zod";
import { notFound } from "../../errors/AppError.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { currentUser, requirePermission } from "../../middleware/auth.js";
import { handle } from "../../middleware/validate.js";
import type { ModuleDeps } from "../moduleDeps.js";

export const listNotificationsQuery = z.object({
  unreadOnly: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export const activityQuery = z.object({
  entityType: z
    .enum(["order", "product", "variant", "ticket", "user", "category"])
    .optional(),
  entityId: z.string().max(64).optional(),
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(30),
});
export const notificationIdParams = z.object({ id: z.uuid() });

/**
 * Mounted at /api/v1. Notifications (each user sees only their own) and the activity feed
 * (the audit log as a timeline, for managers). Small and read-mostly, so one file.
 * Both use cursor paging ("load more"): these lists only grow, and nobody needs "page 37".
 */
export function notificationsRoutes({
  prisma,
  events,
  requireAuth,
}: ModuleDeps): Router {
  const router = Router();
  // requireAuth goes on each route, NOT router.use(): this router is mounted at /api/v1 itself,
  // so router.use would run for every unknown /api/v1 path and answer 401 instead of 404.

  router.get(
    "/notifications",
    requireAuth,
    handle({ query: listNotificationsQuery }, async ({ query }, req, res) => {
      const userId = currentUser(req).userId;
      const where: Prisma.NotificationWhereInput = {
        userId,
        readAt: query.unreadOnly ? null : undefined,
      };
      const [rows, unreadCount] = await Promise.all([
        prisma.notification.findMany({
          where,
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: query.limit + 1, // one extra tells us whether there's more
          ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
        }),
        prisma.notification.count({ where: { userId, readAt: null } }),
      ]);
      const page = rows.slice(0, query.limit);
      res.json({
        data: page,
        unreadCount,
        nextCursor: rows.length > query.limit ? page.at(-1)!.id : null,
      });
    })
  );

  router.post(
    "/notifications/:id/read",
    requireAuth,
    handle({ params: notificationIdParams }, async ({ params }, req, res) => {
      // The userId in the WHERE means you can only mark your own; anyone else's is "not found".
      const { count } = await prisma.notification.updateMany({
        where: { id: params.id, userId: currentUser(req).userId, readAt: null },
        data: { readAt: new Date() },
      });
      if (count === 0) {
        const own = await prisma.notification.findFirst({
          where: { id: params.id, userId: currentUser(req).userId },
        });
        if (!own) throw notFound("Notification");
      }
      events.publish({ type: "notifications.changed" });
      res.status(204).end();
    })
  );

  router.post(
    "/notifications/read-all",
    requireAuth,
    handle({}, async (_input, req, res) => {
      const { count } = await prisma.notification.updateMany({
        where: { userId: currentUser(req).userId, readAt: null },
        data: { readAt: new Date() },
      });
      events.publish({ type: "notifications.changed" });
      res.json({ data: { marked: count } });
    })
  );

  router.get(
    "/activity",
    requireAuth,
    requirePermission("activity:read"),
    handle({ query: activityQuery }, async ({ query }, _req, res) => {
      const rows = await prisma.auditLog.findMany({
        where: { entityType: query.entityType, entityId: query.entityId },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: query.limit + 1,
        ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
        include: { actor: { select: { name: true } } },
      });
      const page = rows.slice(0, query.limit);
      res.json({
        data: page.map(({ actor, before: _b, after: _a, ...entry }) => ({
          ...entry,
          actorName: actor?.name ?? "System",
        })),
        nextCursor: rows.length > query.limit ? page.at(-1)!.id : null,
      });
    })
  );

  return router;
}
