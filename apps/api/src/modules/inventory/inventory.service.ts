import type { z } from "zod";
import { notFound } from "../../errors/AppError.js";
import { Prisma } from "../../generated/prisma/client.js";
import { writeAudit } from "../../lib/audit.js";
import type { EventBus } from "../../lib/events.js";
import type { AccessTokenClaims } from "../../lib/jwt.js";
import { pageMeta } from "../../lib/pagination.js";
import type { PrismaClient } from "../../lib/prisma.js";
import type {
  adjustBody,
  listStockQuery,
  movementsQuery,
  thresholdBody,
  transferBody,
} from "./inventory.schemas.js";
import { adjustStock, transferStock } from "./stock.js";

/** Escapes % and _ so a search for "50%" matches the text "50%", not "50 followed by anything". */
const likePattern = (text: string) =>
  `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

export function createInventoryService({
  prisma,
  events,
}: {
  prisma: PrismaClient;
  events: EventBus;
}) {
  /** After a commit: stock, the dashboard and maybe low-stock alerts changed. */
  function announce(variantId: string) {
    events.publish({ type: "inventory.updated", variantId });
    events.publish({ type: "dashboard.refresh" });
    events.publish({ type: "notifications.changed" });
  }

  async function requireVariantAndWarehouses(
    variantId: string,
    warehouseIds: string[]
  ) {
    const [variant, warehouses] = await Promise.all([
      prisma.productVariant.findUnique({
        where: { id: variantId },
        select: { id: true, sku: true },
      }),
      prisma.warehouse.findMany({ where: { id: { in: warehouseIds } } }),
    ]);
    if (!variant) throw notFound("Variant");
    if (warehouses.length !== new Set(warehouseIds).size)
      throw notFound("Warehouse");
    const code = (id: string) => warehouses.find((w) => w.id === id)!.code;
    return { variant, code };
  }

  return {
    warehouses() {
      return prisma.warehouse.findMany({ orderBy: { code: "asc" } });
    },

    /**
     * The stock table. Raw SQL because "available" (on_hand - reserved) and "below threshold"
     * compare columns with each other, which Prisma's query builder can't express.
     * Every value is passed as a parameter (Prisma.sql), never pasted into the SQL text.
     */
    async list(query: z.output<typeof listStockQuery>) {
      const conditions = [Prisma.sql`TRUE`];
      if (query.warehouseId)
        conditions.push(
          Prisma.sql`l.warehouse_id = ${query.warehouseId}::uuid`
        );
      if (query.lowStock)
        conditions.push(
          Prisma.sql`l.on_hand - l.reserved < l.low_stock_threshold`
        );
      if (query.search) {
        const pattern = likePattern(query.search);
        conditions.push(
          Prisma.sql`(v.sku ILIKE ${pattern} OR p.name ILIKE ${pattern})`
        );
      }
      const where = Prisma.join(conditions, " AND ");
      // Low-stock view: the most urgent rows first.
      const orderBy = query.lowStock
        ? Prisma.sql`(l.on_hand - l.reserved) - l.low_stock_threshold, v.sku`
        : Prisma.sql`p.name, v.sku, w.code`;
      const from = Prisma.sql`
        FROM inventory_levels l
        JOIN product_variants v ON v.id = l.variant_id
        JOIN products p         ON p.id = v.product_id
        JOIN warehouses w       ON w.id = l.warehouse_id`;

      const [rows, [count]] = await Promise.all([
        prisma.$queryRaw<unknown[]>`
          SELECT l.id, l.variant_id AS "variantId", v.sku, v.name AS "variantName",
                 p.id AS "productId", p.name AS "productName",
                 w.id AS "warehouseId", w.code AS "warehouseCode",
                 l.on_hand AS "onHand", l.reserved, l.on_hand - l.reserved AS "available",
                 l.low_stock_threshold AS "lowStockThreshold", l.updated_at AS "updatedAt"
          ${from}
          WHERE ${where}
          ORDER BY ${orderBy}
          LIMIT ${query.pageSize} OFFSET ${(query.page - 1) * query.pageSize}`,
        prisma.$queryRaw<
          { total: number }[]
        >`SELECT count(*)::int AS total ${from} WHERE ${where}`,
      ]);
      return {
        data: rows,
        meta: pageMeta(query.page, query.pageSize, count?.total ?? 0),
      };
    },

    /** Numbers for the cards at the top of the inventory page. */
    async summary(warehouseId?: string) {
      const where = warehouseId
        ? Prisma.sql`WHERE warehouse_id = ${warehouseId}::uuid`
        : Prisma.empty;
      const [row] = await prisma.$queryRaw<
        {
          rows: number;
          unitsOnHand: number;
          unitsReserved: number;
          lowStock: number;
          outOfStock: number;
        }[]
      >`
        SELECT count(*)::int                                                     AS "rows",
               COALESCE(sum(on_hand), 0)::int                                    AS "unitsOnHand",
               COALESCE(sum(reserved), 0)::int                                   AS "unitsReserved",
               count(*) FILTER (WHERE on_hand - reserved < low_stock_threshold)::int AS "lowStock",
               count(*) FILTER (WHERE on_hand - reserved <= 0)::int               AS "outOfStock"
          FROM inventory_levels ${where}`;
      return row;
    },

    /** One variant's stock in every warehouse (zero where it has none yet). */
    async variantStock(variantId: string) {
      const variant = await prisma.productVariant.findUnique({
        where: { id: variantId },
        select: {
          id: true,
          sku: true,
          name: true,
          product: { select: { id: true, name: true } },
          inventoryLevels: true,
        },
      });
      if (!variant) throw notFound("Variant");
      const warehouses = await prisma.warehouse.findMany({
        orderBy: { code: "asc" },
      });

      const levels = warehouses.map((warehouse) => {
        const level = variant.inventoryLevels.find(
          (l) => l.warehouseId === warehouse.id
        );
        const onHand = level?.onHand ?? 0;
        const reserved = level?.reserved ?? 0;
        return {
          warehouseId: warehouse.id,
          warehouseCode: warehouse.code,
          warehouseName: warehouse.name,
          onHand,
          reserved,
          available: onHand - reserved,
          lowStockThreshold: level?.lowStockThreshold ?? 10,
        };
      });
      return {
        id: variant.id,
        sku: variant.sku,
        name: variant.name,
        product: variant.product,
        levels,
      };
    },

    /** The stock ledger, newest first, with "load more" (cursor) paging. */
    async movements(query: z.output<typeof movementsQuery>) {
      const rows = await prisma.inventoryMovement.findMany({
        where: {
          variantId: query.variantId,
          warehouseId: query.warehouseId,
          type: query.type,
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: query.limit + 1, // one extra tells us whether there's another page
        ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
        include: {
          warehouse: { select: { code: true } },
          variant: { select: { sku: true } },
          actor: { select: { name: true } },
        },
      });
      const hasMore = rows.length > query.limit;
      const page = rows.slice(0, query.limit);
      return {
        data: page.map((m) => ({
          id: m.id,
          type: m.type,
          quantity: m.quantity,
          reason: m.reason,
          refType: m.refType,
          refId: m.refId,
          sku: m.variant.sku,
          warehouseCode: m.warehouse.code,
          actorName: m.actor?.name ?? "System",
          createdAt: m.createdAt,
        })),
        nextCursor: hasMore ? page[page.length - 1]!.id : null,
      };
    },

    async adjust(caller: AccessTokenClaims, body: z.output<typeof adjustBody>) {
      const { variant, code } = await requireVariantAndWarehouses(
        body.variantId,
        [body.warehouseId]
      );
      const reason = body.note ? `${body.reason}: ${body.note}` : body.reason;
      const result = await prisma.$transaction(async (tx) => {
        const after = await adjustStock(tx, {
          variantId: body.variantId,
          warehouseId: body.warehouseId,
          delta: body.quantity,
          actorId: caller.userId,
          refType: "ADJUSTMENT",
          reason,
        });
        const signed =
          body.quantity > 0 ? `+${body.quantity}` : `${body.quantity}`;
        await writeAudit(tx, {
          actorId: caller.userId,
          action: "inventory.adjusted",
          entityType: "variant",
          entityId: body.variantId,
          summary: `Adjusted ${variant.sku} at ${code(body.warehouseId)} by ${signed} (${reason})`,
          after: { onHand: after.onHand, reserved: after.reserved },
        });
        return after;
      });
      announce(body.variantId);
      return result;
    },

    async transfer(
      caller: AccessTokenClaims,
      body: z.output<typeof transferBody>
    ) {
      const { variant, code } = await requireVariantAndWarehouses(
        body.variantId,
        [body.fromWarehouseId, body.toWarehouseId]
      );
      const result = await prisma.$transaction(async (tx) => {
        const result = await transferStock(tx, {
          variantId: body.variantId,
          fromWarehouseId: body.fromWarehouseId,
          toWarehouseId: body.toWarehouseId,
          quantity: body.quantity,
          actorId: caller.userId,
          reason: body.note,
        });
        await writeAudit(tx, {
          actorId: caller.userId,
          action: "inventory.transferred",
          entityType: "variant",
          entityId: body.variantId,
          summary: `Moved ${body.quantity} × ${variant.sku} from ${code(body.fromWarehouseId)} to ${code(body.toWarehouseId)}`,
        });
        return result;
      });
      announce(body.variantId);
      return result;
    },

    async setThreshold(
      caller: AccessTokenClaims,
      body: z.output<typeof thresholdBody>
    ) {
      const { variant, code } = await requireVariantAndWarehouses(
        body.variantId,
        [body.warehouseId]
      );
      const result = await prisma.$transaction(async (tx) => {
        const level = await tx.inventoryLevel.upsert({
          where: {
            variantId_warehouseId: {
              variantId: body.variantId,
              warehouseId: body.warehouseId,
            },
          },
          create: {
            variantId: body.variantId,
            warehouseId: body.warehouseId,
            lowStockThreshold: body.lowStockThreshold,
          },
          update: { lowStockThreshold: body.lowStockThreshold },
        });
        await writeAudit(tx, {
          actorId: caller.userId,
          action: "inventory.threshold_changed",
          entityType: "variant",
          entityId: body.variantId,
          summary: `Set low-stock alert for ${variant.sku} at ${code(body.warehouseId)} to ${body.lowStockThreshold}`,
        });
        return level;
      });
      announce(body.variantId);
      return result;
    },
  };
}

export type InventoryService = ReturnType<typeof createInventoryService>;
