import type { Logger } from "pino";
import { writeAudit } from "../../lib/audit.js";
import type { EventBus } from "../../lib/events.js";
import { notifyRoles } from "../../lib/notifications.js";
import type { PrismaClient } from "../../lib/prisma.js";
import { isUniqueViolation } from "../../lib/prismaErrors.js";
import {
  PermanentJobError,
  type JobContext,
  type JobHandlers,
  type JobQueue,
} from "../../jobs/queue.js";
import type { Adapters } from "./adapters/mockAdapter.js";
import {
  PermanentMarketplaceError,
  type ExternalOrder,
} from "./adapters/types.js";
import { effectivePriceCents, effectiveQuantity } from "./pricing.js";

/** A listing stuck in SYNCING this long means its worker died mid-job: try it again. */
const STUCK_AFTER_MS = 10 * 60_000;

interface Deps {
  prisma: PrismaClient;
  adapters: Adapters;
  queue: JobQueue;
  logger: Logger;
  events: EventBus;
}

/** Total available units of a variant across all warehouses. */
async function availableUnits(prisma: PrismaClient, variantId: string) {
  const levels = await prisma.inventoryLevel.findMany({
    where: { variantId },
    select: { onHand: true, reserved: true },
  });
  return levels.reduce((sum, l) => sum + l.onHand - l.reserved, 0);
}

export function createMarketplaceJobs({
  prisma,
  adapters,
  queue,
  logger,
  events,
}: Deps): Pick<
  JobHandlers,
  "listing-sync" | "order-import" | "sweep-pending-listings"
> {
  /**
   * Records the final result of one listing inside a "sync all" run.
   * One atomic UPDATE, so several jobs finishing at the same moment can't miscount
   * or both think they were the last one.
   */
  async function countRunResult(
    syncRunId: string | null | undefined,
    ok: boolean
  ) {
    if (!syncRunId) return;
    const succeeded = ok ? 1 : 0;
    const failed = ok ? 0 : 1;
    await prisma.$executeRaw`
      UPDATE sync_runs
         SET items_succeeded = items_succeeded + ${succeeded},
             items_failed    = items_failed + ${failed},
             finished_at     = CASE WHEN items_succeeded + items_failed + 1 >= items_total THEN now() END,
             status = CASE
               WHEN items_succeeded + items_failed + 1 < items_total THEN 'RUNNING'::"SyncRunStatus"
               WHEN items_succeeded + ${succeeded} = 0 THEN 'FAILED'::"SyncRunStatus"
               ELSE 'SUCCEEDED'::"SyncRunStatus"
             END
       WHERE id = ${syncRunId}::uuid`;
  }

  /** Push one listing's price and quantity to its marketplace. */
  async function syncListing(
    data: { listingId: string; syncRunId?: string | null },
    { attempt, maxAttempts }: JobContext
  ) {
    const listing = await prisma.listing.findUnique({
      where: { id: data.listingId },
      include: { variant: true, marketplace: true },
    });
    if (!listing || !listing.isActive || !listing.marketplace.isActive) return;

    // Mark it SYNCING. If stock or price changes while we talk to the marketplace, the stock
    // engine sets it back to PENDING. Our "done" update below only matches SYNCING, so the
    // newer change isn't lost: the listing stays PENDING and syncs again.
    await prisma.listing.update({
      where: { id: listing.id },
      data: { syncStatus: "SYNCING" },
    });

    const adapter = adapters[listing.marketplace.code];
    const push = {
      externalId: listing.externalId,
      sku: listing.variant.sku,
      priceCents: effectivePriceCents(listing, listing.variant.priceCents),
      quantity: effectiveQuantity(
        listing,
        await availableUnits(prisma, listing.variantId)
      ),
    };

    try {
      const { externalId } = await adapter.pushListing(push);
      await prisma.listing.updateMany({
        where: { id: listing.id, syncStatus: "SYNCING" },
        data: {
          syncStatus: "SYNCED",
          externalId,
          lastSyncedAt: new Date(),
          lastError: null,
        },
      });
      await countRunResult(data.syncRunId, true);
      events.publish({ type: "listings.updated" });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const permanent = error instanceof PermanentMarketplaceError;
      const lastTry = permanent || attempt >= maxAttempts;

      if (!lastTry) {
        // Leave it PENDING with the error visible; the queue retries after a delay.
        await prisma.listing.updateMany({
          where: { id: listing.id, syncStatus: "SYNCING" },
          data: {
            syncStatus: "PENDING",
            lastError: `${message} (attempt ${attempt} of ${maxAttempts})`,
          },
        });
        events.publish({ type: "listings.updated" });
        throw error;
      }

      await prisma.listing.updateMany({
        where: { id: listing.id, syncStatus: "SYNCING" },
        data: { syncStatus: "FAILED", lastError: message },
      });
      await countRunResult(data.syncRunId, false);
      await notifyRoles(prisma, ["ADMIN", "MANAGER"], {
        type: "SYNC_FAILED",
        title: `${listing.marketplace.name} sync failed: ${listing.variant.sku}`,
        body: message,
        link: `/marketplaces?status=FAILED`,
      });
      events.publish({ type: "listings.updated" });
      events.publish({ type: "notifications.changed" });
      throw new PermanentJobError(message);
    }
  }

  /** Save one marketplace order. Safe to call twice for the same order: the second is skipped. */
  async function saveImportedOrder(
    marketplace: { id: string; name: string },
    order: ExternalOrder
  ) {
    const exists = await prisma.order.findUnique({
      where: {
        marketplaceId_externalOrderId: {
          marketplaceId: marketplace.id,
          externalOrderId: order.externalOrderId,
        },
      },
    });
    if (exists) return false;

    const variants = await prisma.productVariant.findMany({
      where: { sku: { in: order.items.map((i) => i.sku) } },
      include: { product: { select: { name: true } } },
    });
    const items = order.items.flatMap((item) => {
      const variant = variants.find((v) => v.sku === item.sku);
      return variant
        ? [
            {
              variantId: variant.id,
              sku: variant.sku,
              name: `${variant.product.name} (${variant.name})`,
              quantity: item.quantity,
              unitPriceCents: item.unitPriceCents,
            },
          ]
        : [];
    });
    if (items.length === 0) {
      logger.warn(
        { order: order.externalOrderId },
        "Imported order has no SKUs we know; skipped"
      );
      return false;
    }

    // Ship from the warehouse with the most available stock of the first item.
    const best = await prisma.inventoryLevel.findMany({
      where: { variantId: items[0]!.variantId },
      orderBy: { onHand: "desc" },
      take: 1,
    });
    const warehouse = best[0]
      ? { id: best[0].warehouseId }
      : await prisma.warehouse.findFirstOrThrow({ orderBy: { code: "asc" } });

    const subtotal = items.reduce(
      (sum, i) => sum + i.unitPriceCents * i.quantity,
      0
    );
    try {
      const orderId = await prisma.$transaction(async (tx) => {
        const customer = await tx.customer.upsert({
          where: { email: order.customer.email },
          create: {
            name: order.customer.name,
            email: order.customer.email,
            city: order.customer.city,
          },
          update: {},
        });
        const [sequence] = await tx.$queryRaw<
          { next: bigint }[]
        >`SELECT nextval('order_number_seq') AS next`;
        const created = await tx.order.create({
          data: {
            orderNumber: `RO-${sequence!.next}`,
            marketplaceId: marketplace.id,
            externalOrderId: order.externalOrderId,
            customerId: customer.id,
            warehouseId: warehouse.id,
            subtotalCents: subtotal,
            shippingCents: order.shippingCents,
            totalCents: subtotal + order.shippingCents,
            placedAt: order.placedAt,
            items: { create: items },
            statusHistory: {
              create: {
                toStatus: "PENDING",
                note: `Imported from ${marketplace.name}`,
              },
            },
          },
        });
        await writeAudit(tx, {
          actorId: null,
          action: "order.created",
          entityType: "order",
          entityId: created.id,
          summary: `Imported order ${created.orderNumber} from ${marketplace.name}`,
        });
        return created.id;
      });
      events.publish({ type: "order.updated", orderId });
      events.publish({ type: "dashboard.refresh" });
      return true;
    } catch (error) {
      // Two imports racing for the same order: the UNIQUE (marketplace, external id) index lets
      // only one insert win. The other one simply has nothing to do.
      if (isUniqueViolation(error)) return false;
      throw error;
    }
  }

  async function importOrders(
    data: { marketplaceId?: string },
    { attempt, maxAttempts }: JobContext
  ) {
    const marketplaces = await prisma.marketplace.findMany({
      where: { isActive: true, id: data.marketplaceId },
    });
    let lastError: unknown = null;

    for (const marketplace of marketplaces) {
      const run = await prisma.syncRun.create({
        data: { marketplaceId: marketplace.id, type: "ORDER_IMPORT" },
      });
      try {
        const lastRun = await prisma.syncRun.findFirst({
          where: {
            marketplaceId: marketplace.id,
            type: "ORDER_IMPORT",
            status: "SUCCEEDED",
          },
          orderBy: { startedAt: "desc" },
        });
        const since = lastRun?.startedAt ?? new Date(Date.now() - 60 * 60_000);
        const listings = await prisma.listing.findMany({
          where: {
            marketplaceId: marketplace.id,
            isActive: true,
            syncStatus: "SYNCED",
          },
          include: { variant: { select: { sku: true, priceCents: true } } },
        });
        const catalog = listings.map((l) => ({
          sku: l.variant.sku,
          priceCents: effectivePriceCents(l, l.variant.priceCents),
        }));

        const orders = await adapters[marketplace.code].fetchNewOrders(
          since,
          catalog
        );
        let created = 0;
        for (const order of orders) {
          if (await saveImportedOrder(marketplace, order)) created++;
        }
        await prisma.syncRun.update({
          where: { id: run.id },
          data: {
            status: "SUCCEEDED",
            itemsTotal: orders.length,
            itemsSucceeded: created,
            finishedAt: new Date(),
          },
        });
      } catch (error) {
        lastError = error;
        await prisma.syncRun.update({
          where: { id: run.id },
          data: {
            status: "FAILED",
            error: error instanceof Error ? error.message : String(error),
            finishedAt: new Date(),
          },
        });
      }
    }

    // Retry the whole import if any marketplace failed (already-imported orders are skipped).
    if (lastError) {
      if (attempt >= maxAttempts)
        throw new PermanentJobError(String(lastError));
      throw lastError;
    }
  }

  /**
   * The safety net (the "relay" of an outbox). Stock and price changes mark listings PENDING
   * inside their own transaction; this job finds them and queues the sync. So even if Redis
   * was down when the change happened, or a worker crashed, nothing is forgotten.
   */
  async function sweepPendingListings() {
    // A worker that died mid-sync leaves the listing SYNCING forever: put it back in the queue.
    await prisma.listing.updateMany({
      where: {
        syncStatus: "SYNCING",
        updatedAt: { lt: new Date(Date.now() - STUCK_AFTER_MS) },
      },
      data: { syncStatus: "PENDING" },
    });
    const pending = await prisma.listing.findMany({
      where: {
        syncStatus: "PENDING",
        isActive: true,
        marketplace: { isActive: true },
      },
      select: { id: true },
      take: 500,
    });
    for (const listing of pending) {
      // Same jobId as everywhere else, so a listing already in the queue isn't added twice.
      await queue.add(
        "listing-sync",
        { listingId: listing.id },
        { jobId: `listing-${listing.id}` }
      );
    }
  }

  return {
    "listing-sync": syncListing,
    "order-import": importOrders,
    "sweep-pending-listings": sweepPendingListings,
  };
}
