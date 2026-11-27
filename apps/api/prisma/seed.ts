/**
 * Fills the database with realistic demo data for a dashcam and car-accessories seller.
 * It EMPTIES every table first, so it can be re-run at any time to reset the demo.
 *
 *   npm run db:seed -w apps/api
 *
 * The data is generated from a fixed random seed, so every run produces the same shape of data
 * (dates are relative to "now", so the dashboard always shows recent activity).
 */
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { createPrisma } from "../src/lib/prisma.js";
import type {
  MarketplaceCode,
  OrderStatus,
  Prisma,
  Role,
  TicketPriority,
  TicketStatus,
} from "../src/generated/prisma/client.js";
import {
  CATEGORIES,
  CITIES,
  DEMO_PASSWORD,
  FIRST_NAMES,
  LAST_NAMES,
  MARKETPLACES,
  PRODUCTS,
  SYNC_ERRORS,
  TICKET_SUBJECTS,
  USERS,
  WAREHOUSES,
} from "./seed-data.js";

// ─────────────── Small helpers ───────────────

/** Deterministic random numbers (mulberry32), so the demo data is the same on every run. */
function createRandom(seed: number) {
  let state = seed;
  const next = () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (min: number, max: number) =>
      min + Math.floor(next() * (max - min + 1)),
    pick: <T>(items: readonly T[]): T =>
      items[Math.floor(next() * items.length)]!,
    chance: (probability: number) => next() < probability,
    weighted: <T extends { weight: number }>(items: readonly T[]): T => {
      const total = items.reduce((sum, item) => sum + item.weight, 0);
      let roll = next() * total;
      for (const item of items) {
        roll -= item.weight;
        if (roll <= 0) return item;
      }
      return items[items.length - 1]!;
    },
  };
}

const random = createRandom(20261127);
const NOW = Date.now();
const HOUR = 60 * 60 * 1000;
const hoursAgo = (hours: number) => new Date(NOW - hours * HOUR);

/** Inserts rows in chunks, so one huge INSERT doesn't hit query size limits. */
async function insertInChunks<T>(
  rows: T[],
  insert: (chunk: T[]) => Promise<unknown>
) {
  for (let i = 0; i < rows.length; i += 1000) {
    await insert(rows.slice(i, i + 1000));
  }
}

/** Background colour (hex, no #) of the placeholder image for each category. */
const CATEGORY_COLORS: Record<string, string> = {
  "front-dash-cams": "1e3a8a",
  "dual-dash-cams": "312e81",
  "memory-cards": "065f46",
  mounts: "7c2d12",
  "power-cables": "854d0e",
  accessories: "831843",
  "car-electronics": "3f3f46",
};

const SLA_HOURS: Record<TicketPriority, number> = {
  URGENT: 4,
  HIGH: 8,
  MEDIUM: 24,
  LOW: 72,
};
const WORKFLOW: OrderStatus[] = [
  "PENDING",
  "CONFIRMED",
  "PACKED",
  "SHIPPED",
  "DELIVERED",
];

// ─────────────── Main ───────────────

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL is not set");
  if (
    process.env.NODE_ENV === "production" &&
    process.env.SEED_CONFIRM !== "yes"
  ) {
    throw new Error(
      "Refusing to reset a production database. Set SEED_CONFIRM=yes to do it on purpose."
    );
  }

  const prisma = createPrisma(databaseUrl);
  try {
    await resetDatabase(prisma);
    await seed(prisma);
  } finally {
    await prisma.$disconnect();
  }
}

async function resetDatabase(prisma: ReturnType<typeof createPrisma>) {
  // A fixed list of our own table names (never user input). RESTART IDENTITY resets ticket numbers.
  await prisma.$executeRawUnsafe(`
    TRUNCATE TABLE
      notifications, audit_logs, attachments, ticket_messages, tickets,
      order_status_history, order_items, orders, customers,
      sync_runs, listings, marketplaces,
      inventory_movements, inventory_levels, warehouses,
      product_media, product_variants, products, categories,
      sessions, users
    RESTART IDENTITY CASCADE`);
  console.log("Emptied all tables");
}

async function seed(prisma: ReturnType<typeof createPrisma>) {
  // ── Users: one per role, all with the same demo password ──
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 12);
  const users = USERS.map((u) => ({
    id: randomUUID(),
    ...u,
    role: u.role as Role,
    passwordHash,
  }));
  await prisma.user.createMany({ data: users });
  const userByRole = Object.fromEntries(
    users.map((u) => [u.role, u])
  ) as Record<Role, (typeof users)[number]>;

  // ── Warehouses and marketplaces ──
  const warehouses = WAREHOUSES.map((w) => ({ id: randomUUID(), ...w }));
  await prisma.warehouse.createMany({ data: warehouses });

  const marketplaces = MARKETPLACES.map((m) => ({ id: randomUUID(), ...m }));
  await prisma.marketplace.createMany({
    data: marketplaces.map(({ id, code, name }) => ({
      id,
      code: code as MarketplaceCode,
      name,
    })),
  });

  // ── Categories (parents first) ──
  const categoryIdBySlug = new Map<string, string>();
  for (const category of CATEGORIES) {
    const id = randomUUID();
    categoryIdBySlug.set(category.slug, id);
    await prisma.category.create({
      data: {
        id,
        name: category.name,
        slug: category.slug,
        parentId: category.parent
          ? categoryIdBySlug.get(category.parent)
          : null,
      },
    });
  }

  // ── Products, variants and images ──
  const products: Prisma.ProductCreateManyInput[] = [];
  const variants: (Prisma.ProductVariantCreateManyInput & {
    id: string;
    priceCents: number;
  })[] = [];
  const media: Prisma.ProductMediaCreateManyInput[] = [];

  for (const [
    name,
    code,
    categorySlug,
    brand,
    basePrice,
    options,
  ] of PRODUCTS) {
    const productId = randomUUID();
    const createdAt = hoursAgo(random.int(70, 120) * 24);
    products.push({
      id: productId,
      name,
      slug: code.toLowerCase(),
      brand,
      description: `${name} by ${brand}. Built for everyday driving, with a 1-year warranty.`,
      status: random.chance(0.08) ? "DRAFT" : "ACTIVE",
      categoryId: categoryIdBySlug.get(categorySlug),
      createdAt,
    });
    // A coloured placeholder per category with the product code, readable even as a 40px thumbnail.
    const color = CATEGORY_COLORS[categorySlug] ?? "475569";
    media.push({
      productId,
      url: `https://placehold.co/400x400/${color}/ffffff/png?text=${encodeURIComponent(code)}&font=roboto`,
      alt: name,
      sortOrder: 0,
    });
    for (const option of options.values) {
      const priceCents = basePrice + option.extraCents;
      variants.push({
        id: randomUUID(),
        productId,
        sku: `${code}-${option.code}`,
        name: option.name,
        attributes: { [options.label]: option.name },
        priceCents,
        compareAtCents: random.chance(0.25)
          ? Math.round(priceCents * 1.2)
          : null,
        costCents: Math.round(priceCents * 0.55),
        barcode: String(random.int(100000000000, 999999999999)),
        createdAt,
      });
    }
  }
  await prisma.product.createMany({ data: products });
  await prisma.productVariant.createMany({ data: variants });
  await prisma.productMedia.createMany({ data: media });
  console.log(
    `Created ${products.length} products with ${variants.length} variants`
  );

  // ── Customers ──
  const customers = Array.from({ length: 60 }, (_, i) => {
    const first = random.pick(FIRST_NAMES);
    const last = random.pick(LAST_NAMES);
    return {
      id: randomUUID(),
      name: `${first} ${last}`,
      email: `${first}.${last}${i + 1}@example.com`.toLowerCase(),
      phone: `+1-555-${String(random.int(1000, 9999))}`,
      city: random.pick(CITIES),
      country: "US",
      createdAt: hoursAgo(random.int(65, 200) * 24),
    };
  });
  await prisma.customer.createMany({ data: customers });

  // ── Orders, with items and status history that match their age ──
  // Reserved and shipped quantities are tracked so stock levels and the ledger agree with the orders.
  const levelKey = (variantId: string, warehouseId: string) =>
    `${variantId}:${warehouseId}`;
  const reservedByLevel = new Map<string, number>();
  const shippedByLevel = new Map<string, number>();
  const add = (map: Map<string, number>, key: string, qty: number) =>
    map.set(key, (map.get(key) ?? 0) + qty);

  const orders: Prisma.OrderCreateManyInput[] = [];
  const orderItems: Prisma.OrderItemCreateManyInput[] = [];
  const history: Prisma.OrderStatusHistoryCreateManyInput[] = [];
  const movements: Prisma.InventoryMovementCreateManyInput[] = [];
  const auditLogs: Prisma.AuditLogCreateManyInput[] = [];
  const sellable = variants.filter(
    (v) => products.find((p) => p.id === v.productId)?.status === "ACTIVE"
  );

  for (let i = 0; i < 300; i++) {
    const orderId = randomUUID();
    const orderNumber = `RO-${100001 + i}`;
    const ageHours = random.next() ** 1.6 * 60 * 24; // more orders in recent days
    const placedAt = hoursAgo(ageHours);
    const isManual = random.chance(0.04);
    const marketplace = isManual ? null : random.weighted(marketplaces);
    const warehouse = random.pick(warehouses);
    const customer = random.pick(customers);

    // How far along the workflow an order of this age is.
    let finalStatus: OrderStatus;
    if (random.chance(0.06)) finalStatus = "CANCELLED";
    else if (ageHours > 7 * 24) finalStatus = "DELIVERED";
    else if (ageHours > 3 * 24)
      finalStatus = random.pick(["SHIPPED", "DELIVERED"] as const);
    else if (ageHours > 24)
      finalStatus = random.pick(["CONFIRMED", "PACKED", "SHIPPED"] as const);
    else
      finalStatus = random.pick([
        "PENDING",
        "PENDING",
        "CONFIRMED",
        "PACKED",
      ] as const);

    // Items
    const lines = random.int(1, 3);
    let subtotalCents = 0;
    const chosen = new Set<string>();
    for (let line = 0; line < lines; line++) {
      const variant = random.pick(sellable);
      if (chosen.has(variant.id)) continue;
      chosen.add(variant.id);
      const quantity = random.chance(0.8) ? 1 : 2;
      subtotalCents += variant.priceCents * quantity;
      const product = products.find((p) => p.id === variant.productId)!;
      orderItems.push({
        orderId,
        variantId: variant.id,
        sku: variant.sku,
        name: `${product.name} (${variant.name})`,
        quantity,
        unitPriceCents: variant.priceCents,
      });

      const key = levelKey(variant.id, warehouse.id);
      if (finalStatus === "CONFIRMED" || finalStatus === "PACKED")
        add(reservedByLevel, key, quantity);
      if (finalStatus === "SHIPPED" || finalStatus === "DELIVERED")
        add(shippedByLevel, key, quantity);
    }
    const shippingCents = subtotalCents >= 5000 ? 0 : 599;

    // Status history: walk the workflow up to the final status, with growing timestamps.
    const steps: OrderStatus[] =
      finalStatus === "CANCELLED"
        ? random.chance(0.5)
          ? ["PENDING", "CANCELLED"]
          : ["PENDING", "CONFIRMED", "CANCELLED"]
        : WORKFLOW.slice(0, WORKFLOW.indexOf(finalStatus) + 1);
    const stepGapHours = Math.max(ageHours / (steps.length + 1), 0.2);
    let previous: OrderStatus | null = null;
    steps.forEach((status, index) => {
      const at = new Date(placedAt.getTime() + index * stepGapHours * HOUR);
      const actor =
        status === "CONFIRMED" || status === "CANCELLED"
          ? userByRole.MANAGER
          : status === "PACKED" || status === "SHIPPED"
            ? userByRole.WAREHOUSE
            : null; // PENDING (import) and DELIVERED (carrier update) are done by the system
      history.push({
        orderId,
        fromStatus: previous,
        toStatus: status,
        actorId: actor?.id ?? null,
        createdAt: at,
      });
      auditLogs.push({
        actorId: actor?.id ?? null,
        action: index === 0 ? "order.created" : "order.status_changed",
        entityType: "order",
        entityId: orderId,
        summary:
          index === 0
            ? `${marketplace ? `Imported order ${orderNumber} from ${marketplace.name}` : `Created order ${orderNumber}`}`
            : `Changed order ${orderNumber} from ${previous} to ${status}`,
        before: previous ? { status: previous } : undefined,
        after: { status },
        createdAt: at,
      });
      previous = status;
    });

    orders.push({
      id: orderId,
      orderNumber,
      marketplaceId: marketplace?.id ?? null,
      externalOrderId: marketplace
        ? `${marketplace.orderPrefix}-${random.int(10000000, 99999999)}`
        : null,
      customerId: customer.id,
      warehouseId: warehouse.id,
      status: finalStatus,
      subtotalCents,
      shippingCents,
      totalCents: subtotalCents + shippingCents,
      trackingNumber:
        finalStatus === "SHIPPED" || finalStatus === "DELIVERED"
          ? `1Z${random.int(100000000, 999999999)}`
          : null,
      cancelReason:
        finalStatus === "CANCELLED" ? "Customer requested cancellation" : null,
      version: steps.length,
      placedAt,
      createdAt: placedAt,
    });
  }

  // ── Stock levels for every variant in every warehouse ──
  // on_hand is always at least what's reserved. A few rows are deliberately below their threshold.
  const levels: Prisma.InventoryLevelCreateManyInput[] = [];
  for (const variant of variants) {
    for (const warehouse of warehouses) {
      const key = levelKey(variant.id, warehouse.id);
      const reserved = reservedByLevel.get(key) ?? 0;
      const threshold = random.pick([5, 10, 15, 20]);
      const isLow = random.chance(0.08);
      const onHand =
        reserved +
        (isLow ? random.int(0, threshold - 1) : random.int(threshold + 5, 180));
      levels.push({
        variantId: variant.id,
        warehouseId: warehouse.id,
        onHand,
        reserved,
        lowStockThreshold: threshold,
      });

      // Ledger: the opening stock count + every shipment = today's on_hand.
      const shipped = shippedByLevel.get(key) ?? 0;
      movements.push({
        variantId: variant.id,
        warehouseId: warehouse.id,
        type: "ADJUSTMENT",
        quantity: onHand + shipped,
        reason: "Opening stock count",
        refType: "ADJUSTMENT",
        actorId: userByRole.WAREHOUSE.id,
        createdAt: hoursAgo(62 * 24),
      });
    }
  }

  // Ledger rows for each order's reservations and shipments.
  for (const item of orderItems) {
    const order = orders.find((o) => o.id === item.orderId)!;
    const base = {
      variantId: item.variantId,
      warehouseId: order.warehouseId,
      refType: "ORDER",
      refId: order.id,
    };
    if (order.status === "CONFIRMED" || order.status === "PACKED") {
      movements.push({
        ...base,
        type: "RESERVE",
        quantity: item.quantity,
        createdAt: order.placedAt,
      });
    }
    if (order.status === "SHIPPED" || order.status === "DELIVERED") {
      movements.push({
        ...base,
        type: "SHIP",
        quantity: -item.quantity,
        createdAt: order.placedAt,
      });
    }
  }

  await insertInChunks(orders, (chunk) =>
    prisma.order.createMany({ data: chunk })
  );
  // New orders created in the app continue after the seeded numbers (RO-100301, ...).
  await prisma.$executeRaw`SELECT setval('order_number_seq', ${100000 + orders.length})`;
  await insertInChunks(orderItems, (chunk) =>
    prisma.orderItem.createMany({ data: chunk })
  );
  await insertInChunks(history, (chunk) =>
    prisma.orderStatusHistory.createMany({ data: chunk })
  );
  await insertInChunks(levels, (chunk) =>
    prisma.inventoryLevel.createMany({ data: chunk })
  );
  await insertInChunks(movements, (chunk) =>
    prisma.inventoryMovement.createMany({ data: chunk })
  );
  console.log(
    `Created ${orders.length} orders, ${levels.length} stock levels, ${movements.length} stock movements`
  );

  // ── Marketplace listings with mixed sync status ──
  const listings: Prisma.ListingCreateManyInput[] = [];
  for (const variant of sellable) {
    const count = random.int(2, 4);
    const onMarketplaces = [...marketplaces]
      .sort(() => random.next() - 0.5)
      .slice(0, count);
    for (const marketplace of onMarketplaces) {
      const roll = random.next();
      const syncStatus =
        roll < 0.82 ? "SYNCED" : roll < 0.9 ? "PENDING" : "FAILED";
      listings.push({
        variantId: variant.id,
        marketplaceId: marketplace.id,
        externalId:
          syncStatus === "PENDING"
            ? null
            : `${marketplace.orderPrefix}-L${random.int(100000, 999999)}`,
        priceOverrideCents: random.chance(0.2)
          ? Math.round(variant.priceCents * 1.05)
          : null,
        stockBuffer: random.pick([0, 0, 2, 5]),
        stockOverride: random.chance(0.03) ? 0 : null,
        syncStatus,
        lastSyncedAt:
          syncStatus === "PENDING" ? null : hoursAgo(random.int(1, 30)),
        lastError:
          syncStatus === "FAILED" ? SYNC_ERRORS[marketplace.code] : null,
      });
    }
  }
  await insertInChunks(listings, (chunk) =>
    prisma.listing.createMany({ data: chunk })
  );

  const syncRuns: Prisma.SyncRunCreateManyInput[] = [];
  for (const marketplace of marketplaces) {
    for (let run = 0; run < 6; run++) {
      const startedAt = hoursAgo(run * 4 + random.int(0, 3));
      const failed = random.chance(0.15);
      const total = random.int(20, 60);
      const itemsFailed = failed ? total : random.int(0, 3);
      syncRuns.push({
        marketplaceId: marketplace.id,
        type: run % 2 === 0 ? "LISTING_SYNC" : "ORDER_IMPORT",
        status: failed ? "FAILED" : "SUCCEEDED",
        itemsTotal: total,
        itemsSucceeded: total - itemsFailed,
        itemsFailed,
        error: failed ? SYNC_ERRORS[marketplace.code] : null,
        startedAt,
        finishedAt: new Date(startedAt.getTime() + random.int(20, 180) * 1000),
      });
    }
  }
  await prisma.syncRun.createMany({ data: syncRuns });
  console.log(
    `Created ${listings.length} listings and ${syncRuns.length} sync runs`
  );

  // ── Support tickets with SLA due dates; some are overdue ──
  const priorities: TicketPriority[] = [
    "URGENT",
    "HIGH",
    "HIGH",
    "MEDIUM",
    "MEDIUM",
    "MEDIUM",
    "LOW",
    "LOW",
  ];
  const ticketIds: string[] = [];
  for (let i = 0; i < 25; i++) {
    const priority = random.pick(priorities);
    const createdAt = hoursAgo(random.int(1, 120));
    const slaDueAt = new Date(createdAt.getTime() + SLA_HOURS[priority] * HOUR);
    // Tickets past their SLA window are mostly resolved (a real team keeps up); newer ones are mostly open.
    const pastSla = slaDueAt.getTime() < NOW;
    const status: TicketStatus = pastSla
      ? random.pick([
          "RESOLVED",
          "CLOSED",
          "CLOSED",
          "RESOLVED",
          "IN_PROGRESS",
          "OPEN",
        ])
      : random.pick([
          "OPEN",
          "OPEN",
          "IN_PROGRESS",
          "WAITING_ON_CUSTOMER",
          "RESOLVED",
        ]);
    const done = status === "RESOLVED" || status === "CLOSED";
    // Most are resolved inside the SLA; about 1 in 6 is resolved late.
    const resolveHours = random.chance(0.85)
      ? random.int(1, SLA_HOURS[priority])
      : SLA_HOURS[priority] + random.int(1, 6);
    const resolvedAt = done
      ? new Date(Math.min(createdAt.getTime() + resolveHours * HOUR, NOW))
      : null;
    const slaBreached = done
      ? resolvedAt! > slaDueAt
      : slaDueAt.getTime() < NOW;
    const customerOrders = orders.filter((o) => o.customerId);
    const order = random.chance(0.7) ? random.pick(customerOrders) : null;
    const customerId = order?.customerId ?? random.pick(customers).id;
    const answered = status !== "OPEN" || random.chance(0.3);
    const firstResponseAt = answered
      ? new Date(createdAt.getTime() + random.int(1, 3) * HOUR)
      : null;

    const ticket = await prisma.ticket.create({
      data: {
        customerId,
        orderId: order?.id ?? null,
        subject: random.pick(TICKET_SUBJECTS),
        priority,
        status,
        assigneeId: random.chance(0.8)
          ? random.pick([
              userByRole.SUPPORT.id,
              userByRole.SUPPORT.id,
              userByRole.MANAGER.id,
            ])
          : null,
        slaDueAt,
        firstResponseAt,
        resolvedAt,
        slaBreached,
        createdAt,
        messages: {
          create: [
            {
              authorId: null,
              body: "Hi, I need help with this, please. Thanks!",
              createdAt,
            },
            ...(firstResponseAt
              ? [
                  {
                    authorId: userByRole.SUPPORT.id,
                    body: "Thanks for reaching out. We're looking into this and will update you shortly.",
                    createdAt: firstResponseAt,
                  },
                ]
              : []),
            ...(random.chance(0.4)
              ? [
                  {
                    authorId: userByRole.SUPPORT.id,
                    body: "Internal: checked the order history, looks like a carrier delay.",
                    isInternal: true,
                    createdAt: new Date(createdAt.getTime() + HOUR / 2),
                  },
                ]
              : []),
          ],
        },
      },
    });
    ticketIds.push(ticket.id);
  }
  console.log(`Created ${ticketIds.length} support tickets`);

  // ── A few product and stock audit entries for the activity feed ──
  for (const product of products.slice(0, 8)) {
    auditLogs.push({
      actorId: userByRole.MANAGER.id,
      action: "product.updated",
      entityType: "product",
      entityId: product.id!,
      summary: `Updated product ${product.name}`,
      createdAt: hoursAgo(random.int(2, 72)),
    });
  }
  await insertInChunks(auditLogs, (chunk) =>
    prisma.auditLog.createMany({ data: chunk })
  );

  // ── Notifications for each role ──
  const lowStockSkus = levels
    .filter(
      (l) => (l.onHand ?? 0) - (l.reserved ?? 0) < (l.lowStockThreshold ?? 10)
    )
    .slice(0, 4)
    .map((l) => variants.find((v) => v.id === l.variantId)!.sku);
  const notifications: Prisma.NotificationCreateManyInput[] = [];
  const notify = (
    role: Role,
    type: Prisma.NotificationCreateManyInput["type"],
    title: string,
    link: string,
    read: boolean
  ) =>
    notifications.push({
      userId: userByRole[role].id,
      type,
      title,
      link,
      readAt: read ? hoursAgo(1) : null,
      createdAt: hoursAgo(random.int(1, 48)),
    });
  for (const [index, sku] of lowStockSkus.entries()) {
    notify(
      "MANAGER",
      "LOW_STOCK",
      `Low stock: ${sku}`,
      "/inventory?lowStock=true",
      index > 1
    );
    notify(
      "WAREHOUSE",
      "LOW_STOCK",
      `Low stock: ${sku}`,
      "/inventory?lowStock=true",
      index > 2
    );
  }
  notify(
    "MANAGER",
    "SYNC_FAILED",
    "Amazon sync failed for 3 listings",
    "/marketplaces",
    false
  );
  notify(
    "ADMIN",
    "SYNC_FAILED",
    "Amazon sync failed for 3 listings",
    "/marketplaces",
    false
  );
  notify(
    "SUPPORT",
    "SLA_BREACH",
    "SLA breached on 2 tickets",
    "/support?breached=true",
    false
  );
  notify(
    "MANAGER",
    "SLA_BREACH",
    "SLA breached on 2 tickets",
    "/support?breached=true",
    true
  );
  notify(
    "SUPPORT",
    "TICKET_ASSIGNED",
    "New ticket assigned to you",
    "/support",
    false
  );
  notify(
    "VIEWER",
    "ORDER_UPDATE",
    "Daily order summary is ready",
    "/dashboard",
    false
  );
  await prisma.notification.createMany({ data: notifications });

  console.log(
    "\nSeed complete. Log in with any of these (password: " +
      DEMO_PASSWORD +
      "):"
  );
  for (const user of users)
    console.log(`  ${user.role.padEnd(9)} ${user.email}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
