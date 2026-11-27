import type { z } from "zod";
import { AppError, notFound } from "../../errors/AppError.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { writeAudit } from "../../lib/audit.js";
import type { AccessTokenClaims } from "../../lib/jwt.js";
import { pageArgs, pageMeta } from "../../lib/pagination.js";
import type { PrismaClient } from "../../lib/prisma.js";
import { isUniqueViolation } from "../../lib/prismaErrors.js";
import type { JobQueue } from "../../jobs/queue.js";
import type { EventBus } from "../../lib/events.js";
import type {
  createListingBody,
  listListingsQuery,
  runsQuery,
  updateListingBody,
} from "./marketplaces.schemas.js";
import { effectivePriceCents, effectiveQuantity } from "./pricing.js";
import { containsText } from "../../lib/search.js";

export function createMarketplacesService({
  prisma,
  queue,
  events,
}: {
  prisma: PrismaClient;
  queue: JobQueue;
  events: EventBus;
}) {
  /** Queue a listing's sync. The jobId stops the same listing being queued twice at once. */
  // It also tells open browsers the listings changed (the status is now "waiting").
  const queueSync = async (listingId: string, syncRunId?: string) => {
    await queue.add(
      "listing-sync",
      { listingId, syncRunId },
      { jobId: `listing-${listingId}` }
    );
    events.publish({ type: "listings.updated" });
  };

  async function requireListing(id: string) {
    const listing = await prisma.listing.findUnique({
      where: { id },
      include: {
        variant: { select: { sku: true } },
        marketplace: { select: { name: true } },
      },
    });
    if (!listing) throw notFound("Listing");
    return listing;
  }

  return {
    /** Each marketplace with a health summary: listings by sync status, last sync, recent failures. */
    async overview() {
      const [marketplaces, counts, lastSyncs] = await Promise.all([
        prisma.marketplace.findMany({ orderBy: { name: "asc" } }),
        prisma.listing.groupBy({
          by: ["marketplaceId", "syncStatus"],
          _count: { _all: true },
        }),
        prisma.listing.groupBy({
          by: ["marketplaceId"],
          _max: { lastSyncedAt: true },
        }),
      ]);
      return marketplaces.map((m) => {
        const byStatus = { PENDING: 0, SYNCING: 0, SYNCED: 0, FAILED: 0 };
        for (const row of counts.filter((c) => c.marketplaceId === m.id)) {
          byStatus[row.syncStatus] = row._count._all;
        }
        return {
          ...m,
          listings: byStatus,
          lastSyncedAt:
            lastSyncs.find((s) => s.marketplaceId === m.id)?._max
              .lastSyncedAt ?? null,
        };
      });
    },

    async listListings(query: z.output<typeof listListingsQuery>) {
      const where: Prisma.ListingWhereInput = {
        marketplaceId: query.marketplaceId,
        syncStatus: query.status,
        variant: query.search
          ? {
              OR: [
                { sku: containsText(query.search) },
                {
                  product: {
                    name: containsText(query.search),
                  },
                },
              ],
            }
          : undefined,
      };
      const [listings, total] = await Promise.all([
        prisma.listing.findMany({
          where,
          orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
          ...pageArgs(query.page, query.pageSize),
          include: {
            marketplace: { select: { id: true, code: true, name: true } },
            variant: {
              select: {
                id: true,
                sku: true,
                name: true,
                priceCents: true,
                product: { select: { id: true, name: true } },
                inventoryLevels: { select: { onHand: true, reserved: true } },
              },
            },
          },
        }),
        prisma.listing.count({ where }),
      ]);
      return {
        data: listings.map(
          ({ variant: { inventoryLevels, ...variant }, ...listing }) => {
            const available = inventoryLevels.reduce(
              (sum, l) => sum + l.onHand - l.reserved,
              0
            );
            return {
              ...listing,
              variant,
              // What the marketplace shows (or will show after the next sync).
              effectivePriceCents: effectivePriceCents(
                listing,
                variant.priceCents
              ),
              effectiveQuantity: effectiveQuantity(listing, available),
            };
          }
        ),
        meta: pageMeta(query.page, query.pageSize, total),
      };
    },

    /** Offer a variant on a marketplace. It starts PENDING and is queued for its first sync. */
    async createListing(
      caller: AccessTokenClaims,
      body: z.output<typeof createListingBody>
    ) {
      const [variant, marketplace] = await Promise.all([
        prisma.productVariant.findUnique({
          where: { id: body.variantId },
          select: { sku: true },
        }),
        prisma.marketplace.findUnique({ where: { id: body.marketplaceId } }),
      ]);
      if (!variant) throw notFound("Variant");
      if (!marketplace) throw notFound("Marketplace");
      try {
        const listing = await prisma.$transaction(async (tx) => {
          const created = await tx.listing.create({
            data: { ...body, syncStatus: "PENDING" },
          });
          await writeAudit(tx, {
            actorId: caller.userId,
            action: "listing.created",
            entityType: "variant",
            entityId: body.variantId,
            summary: `Listed ${variant.sku} on ${marketplace.name}`,
          });
          return created;
        });
        await queueSync(listing.id); // after the commit, so the job can see the row
        return listing;
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new AppError(
            409,
            "ALREADY_LISTED",
            `${variant.sku} is already listed on ${marketplace.name}`
          );
        }
        throw error;
      }
    },

    /** Change price/stock overrides or pause the listing. Any change is pushed again. */
    async updateListing(
      caller: AccessTokenClaims,
      id: string,
      body: z.output<typeof updateListingBody>
    ) {
      const before = await requireListing(id);
      const listing = await prisma.$transaction(async (tx) => {
        const updated = await tx.listing.update({
          where: { id },
          data: { ...body, syncStatus: "PENDING" },
        });
        await writeAudit(tx, {
          actorId: caller.userId,
          action: "listing.updated",
          entityType: "variant",
          entityId: before.variantId,
          summary: `Changed ${before.variant.sku} on ${before.marketplace.name}`,
          before: {
            priceOverrideCents: before.priceOverrideCents,
            stockBuffer: before.stockBuffer,
            stockOverride: before.stockOverride,
            isActive: before.isActive,
          },
          after: {
            priceOverrideCents: updated.priceOverrideCents,
            stockBuffer: updated.stockBuffer,
            stockOverride: updated.stockOverride,
            isActive: updated.isActive,
          },
        });
        return updated;
      });
      if (listing.isActive) await queueSync(id);
      return listing;
    },

    /** "Retry" / "Sync now" for one listing. */
    async syncListing(id: string) {
      await requireListing(id);
      await prisma.listing.update({
        where: { id },
        data: { syncStatus: "PENDING" },
      });
      await queueSync(id);
    },

    /** Push every active listing of a marketplace, tracked as one sync run. */
    async syncMarketplace(marketplaceId: string) {
      const marketplace = await prisma.marketplace.findUnique({
        where: { id: marketplaceId },
      });
      if (!marketplace) throw notFound("Marketplace");
      const listings = await prisma.listing.findMany({
        where: { marketplaceId, isActive: true },
        select: { id: true },
      });
      if (listings.length === 0)
        throw new AppError(
          400,
          "NOTHING_TO_SYNC",
          "This marketplace has no active listings"
        );

      const run = await prisma.syncRun.create({
        data: {
          marketplaceId,
          type: "LISTING_SYNC",
          itemsTotal: listings.length,
        },
      });
      await prisma.listing.updateMany({
        where: { id: { in: listings.map((l) => l.id) } },
        data: { syncStatus: "PENDING" },
      });
      for (const listing of listings) await queueSync(listing.id, run.id);
      return run;
    },

    async importOrders(marketplaceId: string) {
      const marketplace = await prisma.marketplace.findUnique({
        where: { id: marketplaceId },
      });
      if (!marketplace) throw notFound("Marketplace");
      await queue.add(
        "order-import",
        { marketplaceId },
        { jobId: `import-${marketplaceId}` }
      );
    },

    runs(query: z.output<typeof runsQuery>) {
      return prisma.syncRun.findMany({
        where: { marketplaceId: query.marketplaceId },
        orderBy: { startedAt: "desc" },
        take: query.limit,
        include: { marketplace: { select: { name: true } } },
      });
    },
  };
}

export type MarketplacesService = ReturnType<typeof createMarketplacesService>;
