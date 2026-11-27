import type { z } from "zod";
import { AppError, forbidden, notFound } from "../../errors/AppError.js";
import type { OrderStatus, Prisma } from "../../generated/prisma/client.js";
import { writeAudit, type Db } from "../../lib/audit.js";
import type { EventBus } from "../../lib/events.js";
import type { AccessTokenClaims } from "../../lib/jwt.js";
import { pageArgs, pageMeta } from "../../lib/pagination.js";
import type { PrismaClient } from "../../lib/prisma.js";
import { can } from "../auth/permissions.js";
import { releaseStock, reserveStock, shipStock } from "../inventory/stock.js";
import type {
  changeStatusBody,
  createOrderBody,
  listOrdersQuery,
} from "./orders.schemas.js";
import {
  HOLDS_RESERVATION,
  PERMISSION_FOR,
  canMove,
  nextActionsFor,
} from "./workflow.js";

type OrderItemRow = { variantId: string; quantity: number };

/**
 * Applies the stock side of a status change to every line.
 * Lines are handled in variantId order: two orders locking the same stock rows always lock
 * them in the same order, so they can wait for each other but never deadlock.
 */
async function moveStockForLines(
  db: Db,
  action: typeof reserveStock,
  order: { id: string; warehouseId: string; items: OrderItemRow[] },
  actorId: string
) {
  const lines = [...order.items].sort((a, b) =>
    a.variantId.localeCompare(b.variantId)
  );
  for (const line of lines) {
    await action(db, {
      variantId: line.variantId,
      warehouseId: order.warehouseId,
      quantity: line.quantity,
      actorId,
      refType: "ORDER",
      refId: order.id,
    });
  }
}

export function createOrdersService({
  prisma,
  events,
}: {
  prisma: PrismaClient;
  events: EventBus;
}) {
  /** After a commit: tell open browsers what changed (they refetch through the API). */
  function announce(orderId: string) {
    events.publish({ type: "order.updated", orderId });
    events.publish({ type: "dashboard.refresh" });
    events.publish({ type: "notifications.changed" }); // stock changes may have raised low-stock alerts
  }

  async function getOrder(id: string, caller: AccessTokenClaims) {
    const order = await prisma.order.findUnique({
      where: { id },
      include: {
        customer: true,
        marketplace: { select: { id: true, code: true, name: true } },
        warehouse: { select: { id: true, code: true, name: true } },
        items: {
          orderBy: { sku: "asc" },
          include: { variant: { select: { productId: true } } },
        },
        statusHistory: {
          orderBy: { createdAt: "desc" },
          include: { actor: { select: { name: true } } },
        },
      },
    });
    if (!order) throw notFound("Order");
    const { items, statusHistory, ...rest } = order;
    return {
      ...rest,
      items: items.map(({ variant, ...item }) => ({
        ...item,
        productId: variant.productId,
        lineTotalCents: item.unitPriceCents * item.quantity,
      })),
      statusHistory: statusHistory.map((h) => ({
        id: h.id,
        fromStatus: h.fromStatus,
        toStatus: h.toStatus,
        note: h.note,
        actorName: h.actor?.name ?? "System",
        createdAt: h.createdAt,
      })),
      // Buttons the caller may press, computed from the same rules the API enforces.
      nextActions: nextActionsFor(order.status, caller.role),
    };
  }

  return {
    get: getOrder,

    async list(query: z.output<typeof listOrdersQuery>) {
      const placedAt: Prisma.DateTimeFilter = {};
      if (query.from) placedAt.gte = new Date(`${query.from}T00:00:00.000Z`);
      if (query.to)
        placedAt.lt = new Date(
          new Date(`${query.to}T00:00:00.000Z`).getTime() + 86_400_000
        );

      const where: Prisma.OrderWhereInput = {
        status: query.status,
        warehouseId: query.warehouseId,
        customerId: query.customerId,
        marketplaceId:
          query.marketplaceId === "manual" ? null : query.marketplaceId,
        placedAt: query.from || query.to ? placedAt : undefined,
        OR: query.search
          ? [
              { orderNumber: { contains: query.search, mode: "insensitive" } },
              {
                externalOrderId: {
                  contains: query.search,
                  mode: "insensitive",
                },
              },
              {
                customer: {
                  name: { contains: query.search, mode: "insensitive" },
                },
              },
              {
                customer: {
                  email: { contains: query.search, mode: "insensitive" },
                },
              },
            ]
          : undefined,
      };

      const [orders, total] = await Promise.all([
        prisma.order.findMany({
          where,
          orderBy: { placedAt: "desc" },
          ...pageArgs(query.page, query.pageSize),
          select: {
            id: true,
            orderNumber: true,
            externalOrderId: true,
            status: true,
            totalCents: true,
            currency: true,
            placedAt: true,
            customer: { select: { id: true, name: true } },
            marketplace: { select: { code: true, name: true } },
            warehouse: { select: { code: true } },
            _count: { select: { items: true } },
          },
        }),
        prisma.order.count({ where }),
      ]);
      return {
        data: orders.map(({ _count, ...order }) => ({
          ...order,
          itemCount: _count.items,
        })),
        meta: pageMeta(query.page, query.pageSize, total),
      };
    },

    /**
     * A manual order (phone, B2B...). Prices are read from the catalog here on the server;
     * the browser only says which variants and how many, never how much they cost.
     */
    async create(
      caller: AccessTokenClaims,
      body: z.output<typeof createOrderBody>
    ) {
      // Merge repeated lines for the same variant.
      const quantities = new Map<string, number>();
      for (const item of body.items) {
        quantities.set(
          item.variantId,
          (quantities.get(item.variantId) ?? 0) + item.quantity
        );
      }

      const [customer, warehouse, variants] = await Promise.all([
        prisma.customer.findUnique({ where: { id: body.customerId } }),
        prisma.warehouse.findUnique({ where: { id: body.warehouseId } }),
        prisma.productVariant.findMany({
          where: { id: { in: [...quantities.keys()] } },
          include: { product: { select: { name: true, status: true } } },
        }),
      ]);
      if (!customer) throw notFound("Customer");
      if (!warehouse) throw notFound("Warehouse");
      if (variants.length !== quantities.size) throw notFound("Variant");
      const notSellable = variants.find((v) => v.product.status !== "ACTIVE");
      if (notSellable) {
        throw new AppError(
          400,
          "PRODUCT_NOT_ACTIVE",
          `${notSellable.sku} belongs to a ${notSellable.product.status.toLowerCase()} product and can't be sold`
        );
      }

      const items = variants.map((variant) => ({
        variantId: variant.id,
        sku: variant.sku,
        name: `${variant.product.name} (${variant.name})`,
        quantity: quantities.get(variant.id)!,
        unitPriceCents: variant.priceCents,
      }));
      const subtotalCents = items.reduce(
        (sum, i) => sum + i.unitPriceCents * i.quantity,
        0
      );

      const order = await prisma.$transaction(async (tx) => {
        const [sequence] = await tx.$queryRaw<
          { next: bigint }[]
        >`SELECT nextval('order_number_seq') AS next`;
        const created = await tx.order.create({
          data: {
            orderNumber: `RO-${sequence!.next}`,
            customerId: customer.id,
            warehouseId: warehouse.id,
            status: "PENDING",
            subtotalCents,
            shippingCents: body.shippingCents,
            totalCents: subtotalCents + body.shippingCents,
            items: { create: items },
            statusHistory: {
              create: {
                toStatus: "PENDING",
                note: "Created manually",
                actorId: caller.userId,
              },
            },
          },
        });
        await writeAudit(tx, {
          actorId: caller.userId,
          action: "order.created",
          entityType: "order",
          entityId: created.id,
          summary: `Created order ${created.orderNumber} for ${customer.name}`,
        });
        return created;
      });
      announce(order.id);
      return getOrder(order.id, caller);
    },

    /**
     * Moves an order to its next status, with the stock side effects, in ONE transaction:
     *   CONFIRMED → reserve every line (all or nothing)
     *   CANCELLED → release the reservation (if it had one)
     *   SHIPPED   → take the reserved units out of on-hand
     * Optimistic lock: the update only matches if the order is still at the version the user saw.
     */
    async changeStatus(
      caller: AccessTokenClaims,
      orderId: string,
      body: z.output<typeof changeStatusBody>
    ) {
      const order = await prisma.order.findUnique({
        where: { id: orderId },
        include: { items: { select: { variantId: true, quantity: true } } },
      });
      if (!order) throw notFound("Order");
      if (body.status === "PENDING" || !canMove(order.status, body.status)) {
        throw new AppError(
          409,
          "INVALID_TRANSITION",
          `An order that is ${order.status} can't be moved to ${body.status}`
        );
      }
      if (!can(caller.role, PERMISSION_FOR[body.status])) throw forbidden();

      const from: OrderStatus = order.status;
      await prisma.$transaction(async (tx) => {
        // 1) The optimistic lock. It also locks the order row until we commit, so two people
        //    pressing buttons on the same order at the same moment are handled one after the other.
        const updated = await tx.order.updateMany({
          where: { id: orderId, version: body.version, status: from },
          data: {
            status: body.status,
            version: { increment: 1 },
            trackingNumber:
              body.status === "SHIPPED" ? body.trackingNumber : undefined,
            cancelReason:
              body.status === "CANCELLED" ? body.cancelReason : undefined,
          },
        });
        if (updated.count === 0) {
          throw new AppError(
            409,
            "ORDER_CHANGED",
            "Someone else updated this order a moment ago. Reload it and try again."
          );
        }

        // 2) Stock. If any line fails (e.g. not enough stock), the whole transaction rolls back,
        //    including the status change above.
        if (body.status === "CONFIRMED") {
          await moveStockForLines(tx, reserveStock, order, caller.userId);
        } else if (
          body.status === "CANCELLED" &&
          HOLDS_RESERVATION.includes(from)
        ) {
          await moveStockForLines(tx, releaseStock, order, caller.userId);
        } else if (body.status === "SHIPPED") {
          await moveStockForLines(tx, shipStock, order, caller.userId);
        }

        // 3) History and audit.
        const note =
          body.status === "CANCELLED" ? body.cancelReason : body.note;
        await tx.orderStatusHistory.create({
          data: {
            orderId,
            fromStatus: from,
            toStatus: body.status,
            note,
            actorId: caller.userId,
          },
        });
        await writeAudit(tx, {
          actorId: caller.userId,
          action: "order.status_changed",
          entityType: "order",
          entityId: orderId,
          summary: `Changed order ${order.orderNumber} from ${from} to ${body.status}`,
          before: { status: from },
          after: { status: body.status },
        });
      });
      announce(orderId);
      return getOrder(orderId, caller);
    },
  };
}

export type OrdersService = ReturnType<typeof createOrdersService>;
