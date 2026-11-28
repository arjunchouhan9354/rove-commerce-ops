import { Router } from "express";
import { z } from "zod";
import type { Prisma } from "../../generated/prisma/client.js";
import { pageArgs, pageMeta, pageQuery } from "../../lib/pagination.js";
import { requirePermission } from "../../middleware/auth.js";
import { handle } from "../../middleware/validate.js";
import type { ModuleDeps } from "../moduleDeps.js";
import { containsText } from "../../lib/search.js";

export const listCustomersQuery = z.object({
  ...pageQuery,
  search: z.string().trim().max(100).optional(),
});

/**
 * Mounted at /api/v1/customers. Read-only and small, so routes, validation and the query
 * live in this one file. (Customers arrive with marketplace orders; managing them is out of scope.)
 */
export function customersRoutes({ prisma, requireAuth }: ModuleDeps): Router {
  const router = Router();
  router.use(requireAuth);

  const list = handle(
    { query: listCustomersQuery },
    async ({ query }, _req, res) => {
      const where: Prisma.CustomerWhereInput = query.search
        ? {
            OR: [
              { name: containsText(query.search) },
              { email: containsText(query.search) },
            ],
          }
        : {};
      const [customers, total] = await Promise.all([
        prisma.customer.findMany({
          where,
          orderBy: { name: "asc" },
          ...pageArgs(query.page, query.pageSize),
          include: { _count: { select: { orders: true } } },
        }),
        prisma.customer.count({ where }),
      ]);
      res.json({
        data: customers.map(({ _count, ...c }) => ({
          ...c,
          orderCount: _count.orders,
        })),
        meta: pageMeta(query.page, query.pageSize, total),
      });
    }
  );

  router.get("/", requirePermission("customers:read"), list);
  return router;
}
