import { Router } from "express";
import { z } from "zod";
import { can } from "../auth/permissions.js";
import { currentUser } from "../../middleware/auth.js";
import { handle } from "../../middleware/validate.js";
import { containsText } from "../../lib/search.js";
import type { ModuleDeps } from "../moduleDeps.js";

export const searchQuery = z.object({ q: z.string().trim().min(2).max(100) });
const LIMIT = 5;

/**
 * Mounted at /api/v1/search. The header's Ctrl+K box: the top few products, orders and
 * customers matching the text. Each group is searched only if the caller may read it.
 *
 * `contains` + `insensitive` becomes ILIKE '%text%', which the pg_trgm GIN indexes from the
 * init migration can answer without scanning whole tables.
 */
export function searchRoutes({ prisma, requireAuth }: ModuleDeps): Router {
  const router = Router();
  router.use(requireAuth);

  router.get(
    "/",
    handle({ query: searchQuery }, async ({ query }, req, res) => {
      const { role } = currentUser(req);
      const text = containsText(query.q);

      const [products, orders, customers] = await Promise.all([
        can(role, "products:read")
          ? prisma.product.findMany({
              where: {
                OR: [{ name: text }, { variants: { some: { sku: text } } }],
              },
              select: {
                id: true,
                name: true,
                status: true,
                _count: { select: { variants: true } },
              },
              orderBy: { updatedAt: "desc" },
              take: LIMIT,
            })
          : null,
        can(role, "orders:read")
          ? prisma.order.findMany({
              where: {
                OR: [
                  { orderNumber: text },
                  { externalOrderId: text },
                  { customer: { OR: [{ name: text }, { email: text }] } },
                ],
              },
              select: {
                id: true,
                orderNumber: true,
                status: true,
                totalCents: true,
                currency: true,
                customer: { select: { name: true } },
              },
              orderBy: { placedAt: "desc" },
              take: LIMIT,
            })
          : null,
        can(role, "customers:read")
          ? prisma.customer.findMany({
              where: { OR: [{ name: text }, { email: text }] },
              select: {
                id: true,
                name: true,
                email: true,
                _count: { select: { orders: true } },
              },
              orderBy: { name: "asc" },
              take: LIMIT,
            })
          : null,
      ]);

      // A group the caller can't read is null (not []), so the UI can hide it entirely.
      res.json({
        data: {
          products:
            products?.map(({ _count, ...p }) => ({
              ...p,
              variantCount: _count.variants,
            })) ?? null,
          orders:
            orders?.map(({ customer, ...o }) => ({
              ...o,
              customerName: customer.name,
            })) ?? null,
          customers:
            customers?.map(({ _count, ...c }) => ({
              ...c,
              orderCount: _count.orders,
            })) ?? null,
        },
      });
    })
  );
  return router;
}
