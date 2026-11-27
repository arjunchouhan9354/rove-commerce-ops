import type { Cache } from "../../lib/cache.js";
import type { PrismaClient } from "../../lib/prisma.js";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Aggregates are cached briefly; any order or stock change clears them (see dashboard.routes). */
export const DASHBOARD_CACHE_SECONDS = 60;
export const DASHBOARD_CACHE_PREFIX = "dashboard:";

/** Percentage change from `before` to `now`, or null when there's nothing to compare with. */
export function percentChange(now: number, before: number): number | null {
  if (before === 0) return null;
  return Math.round(((now - before) / before) * 1000) / 10; // one decimal
}

/**
 * Fills the days that had no orders with zero, so the chart shows a gap as a dip to 0,
 * not a line drawn straight across the missing days.
 */
export function fillDays(
  rows: { day: string; revenueCents: number; orders: number }[],
  from: Date,
  days: number
) {
  const byDay = new Map(rows.map((r) => [r.day, r]));
  return Array.from({ length: days }, (_, i) => {
    const day = new Date(from.getTime() + i * DAY_MS)
      .toISOString()
      .slice(0, 10);
    return byDay.get(day) ?? { day, revenueCents: 0, orders: 0 };
  });
}

export function createDashboardService({
  prisma,
  cache,
}: {
  prisma: PrismaClient;
  cache: Cache;
}) {
  /**
   * Everything the dashboard shows, in one response. Every number is computed by Postgres
   * (SUM / COUNT / GROUP BY): only the results travel, never the orders themselves.
   * Cancelled orders are never revenue.
   */
  async function compute(days: number) {
    const now = new Date();
    // Whole UTC days: the last `days` days including today.
    const todayStart = new Date(
      `${now.toISOString().slice(0, 10)}T00:00:00.000Z`
    );
    const from = new Date(todayStart.getTime() - (days - 1) * DAY_MS);
    const previousFrom = new Date(from.getTime() - days * DAY_MS);

    // placed_at is stored as UTC without a zone, so compare with UTC strings (not JS Dates,
    // which the driver would send in the server's local zone, e.g. IST, moving the day boundaries).
    const fromUtc = from.toISOString();
    const previousFromUtc = previousFrom.toISOString();

    const [
      periods,
      perDay,
      byChannel,
      byStatus,
      topProducts,
      stock,
      support,
      failedListings,
    ] = await Promise.all([
      // This period and the one before it, for the "vs previous period" change.
      // Units come from a per-order subtotal, so joining items doesn't double-count order totals.
      prisma.$queryRaw<
        {
          period: string;
          revenueCents: number;
          orders: number;
          units: number;
        }[]
      >`
        SELECT CASE WHEN o.placed_at >= ${fromUtc}::timestamp THEN 'current' ELSE 'previous' END AS period,
               COALESCE(SUM(o.total_cents), 0)::int AS "revenueCents",
               COUNT(*)::int                       AS orders,
               COALESCE(SUM(u.units), 0)::int      AS units
          FROM orders o
          JOIN (SELECT order_id, SUM(quantity) AS units FROM order_items GROUP BY order_id) u
            ON u.order_id = o.id
         WHERE o.status <> 'CANCELLED' AND o.placed_at >= ${previousFromUtc}::timestamp
         GROUP BY 1`,
      prisma.$queryRaw<{ day: string; revenueCents: number; orders: number }[]>`
        SELECT to_char(date_trunc('day', placed_at), 'YYYY-MM-DD') AS day,
               SUM(total_cents)::int AS "revenueCents",
               COUNT(*)::int         AS orders
          FROM orders
         WHERE status <> 'CANCELLED' AND placed_at >= ${fromUtc}::timestamp
         GROUP BY 1 ORDER BY 1`,
      prisma.$queryRaw<
        { channel: string; revenueCents: number; orders: number }[]
      >`
        SELECT COALESCE(m.name, 'Manual') AS channel,
               SUM(o.total_cents)::int AS "revenueCents",
               COUNT(*)::int           AS orders
          FROM orders o LEFT JOIN marketplaces m ON m.id = o.marketplace_id
         WHERE o.status <> 'CANCELLED' AND o.placed_at >= ${fromUtc}::timestamp
         GROUP BY 1 ORDER BY 2 DESC`,
      // All orders by current status (not limited to the period: it's the live workload).
      prisma.order.groupBy({ by: ["status"], _count: { _all: true } }),
      prisma.$queryRaw<
        {
          productId: string;
          name: string;
          unitsSold: number;
          revenueCents: number;
        }[]
      >`
        SELECT p.id AS "productId", p.name,
               SUM(i.quantity)::int                      AS "unitsSold",
               SUM(i.quantity * i.unit_price_cents)::int AS "revenueCents"
          FROM order_items i
          JOIN orders o           ON o.id = i.order_id
          JOIN product_variants v ON v.id = i.variant_id
          JOIN products p         ON p.id = v.product_id
         WHERE o.status <> 'CANCELLED' AND o.placed_at >= ${fromUtc}::timestamp
         GROUP BY p.id, p.name
         ORDER BY "revenueCents" DESC
         LIMIT 5`,
      prisma.$queryRaw<{ lowStock: number; outOfStock: number }[]>`
        SELECT count(*) FILTER (WHERE on_hand - reserved < low_stock_threshold)::int AS "lowStock",
               count(*) FILTER (WHERE on_hand - reserved <= 0)::int                  AS "outOfStock"
          FROM inventory_levels`,
      prisma.$queryRaw<{ open: number; breached: number }[]>`
        SELECT count(*)::int AS open,
               count(*) FILTER (WHERE sla_breached OR sla_due_at < (now() AT TIME ZONE 'UTC'))::int AS breached
          FROM tickets
         WHERE status IN ('OPEN', 'IN_PROGRESS', 'WAITING_ON_CUSTOMER')`,
      prisma.listing.count({ where: { syncStatus: "FAILED", isActive: true } }),
    ]);

    const current = periods.find((p) => p.period === "current") ?? {
      revenueCents: 0,
      orders: 0,
      units: 0,
    };
    const previous = periods.find((p) => p.period === "previous") ?? {
      revenueCents: 0,
      orders: 0,
      units: 0,
    };
    const aov = (p: { revenueCents: number; orders: number }) =>
      p.orders ? Math.round(p.revenueCents / p.orders) : 0;
    const statusCount = (s: string) =>
      byStatus.find((r) => r.status === s)?._count._all ?? 0;

    return {
      periodDays: days,
      from: from.toISOString(),
      generatedAt: now.toISOString(),
      kpis: {
        revenueCents: {
          value: current.revenueCents,
          change: percentChange(current.revenueCents, previous.revenueCents),
        },
        orders: {
          value: current.orders,
          change: percentChange(current.orders, previous.orders),
        },
        averageOrderCents: {
          value: aov(current),
          change: percentChange(aov(current), aov(previous)),
        },
        unitsSold: {
          value: current.units,
          change: percentChange(current.units, previous.units),
        },
        // The workload right now, not period totals:
        openOrders:
          statusCount("PENDING") +
          statusCount("CONFIRMED") +
          statusCount("PACKED"),
        lowStock: stock[0]?.lowStock ?? 0,
        outOfStock: stock[0]?.outOfStock ?? 0,
        openTickets: support[0]?.open ?? 0,
        breachedTickets: support[0]?.breached ?? 0,
        failedListings,
      },
      revenueByDay: fillDays(perDay, from, days),
      revenueByChannel: byChannel,
      ordersByStatus: [
        "PENDING",
        "CONFIRMED",
        "PACKED",
        "SHIPPED",
        "DELIVERED",
        "CANCELLED",
      ].map((status) => ({
        status,
        orders: statusCount(status),
      })),
      topProducts,
    };
  }

  return {
    /** Cache-aside: serve the cached copy if there is one, otherwise compute and store it. */
    async summary(days: number) {
      const key = `${DASHBOARD_CACHE_PREFIX}summary:${days}`;
      const cached = await cache.get<Awaited<ReturnType<typeof compute>>>(key);
      if (cached) return { ...cached, cached: true };
      const fresh = await compute(days);
      await cache.set(key, fresh, DASHBOARD_CACHE_SECONDS);
      return { ...fresh, cached: false };
    },
  };
}
