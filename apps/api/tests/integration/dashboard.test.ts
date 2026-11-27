import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import {
  buildTestApp,
  createUser,
  login,
  resetDatabase,
  testEvents,
  testPrisma,
} from "../helpers/testApp.js";

const app = buildTestApp();
const DAY = 24 * 60 * 60 * 1000;
let token: { manager: string; warehouse: string };

/**
 * One product, and orders placed at known times:
 *   this period (last 7 days): Amazon $120 (1 camera + 2 cards), Manual $100 (1 camera)
 *   this period, CANCELLED:     $999 (never revenue)
 *   previous period (8–14 days ago): Manual $100
 */
beforeEach(async () => {
  await resetDatabase();
  const db = testPrisma();
  await createUser("MANAGER", { email: "priya@test.dev" });
  await createUser("WAREHOUSE", { email: "diego@test.dev" });
  token = {
    manager: (await login(app, "priya@test.dev")).accessToken,
    warehouse: (await login(app, "diego@test.dev")).accessToken,
  };

  const customer = await db.customer.create({
    data: { name: "Ann Lee", email: "ann@camworld.dev" },
  });
  const warehouse = await db.warehouse.create({
    data: { code: "DAL", name: "Dallas" },
  });
  const amazon = await db.marketplace.create({
    data: { code: "AMAZON", name: "Amazon" },
  });
  const product = await db.product.create({
    data: {
      name: "Drivelens R2 Dashcam",
      slug: "dl-r2",
      status: "ACTIVE",
      variants: {
        create: [
          { sku: "DL-R2-CAM", name: "Camera", priceCents: 10000 },
          { sku: "DL-R2-CARD", name: "64GB card", priceCents: 1000 },
        ],
      },
    },
    include: { variants: true },
  });
  const [camera, card] = ["DL-R2-CAM", "DL-R2-CARD"].map((sku) =>
    product.variants.find((v) => v.sku === sku)!
  );
  await db.inventoryLevel.createMany({
    data: [
      { variantId: camera!.id, warehouseId: warehouse.id, onHand: 50 },
      { variantId: card!.id, warehouseId: warehouse.id, onHand: 0 }, // out of stock (and low)
    ],
  });

  let n = 1000;
  const order = (
    totalCents: number,
    daysAgo: number,
    items: { v: typeof camera; qty: number }[],
    extra = {}
  ) =>
    db.order.create({
      data: {
        orderNumber: `RO-${n++}`,
        customerId: customer.id,
        warehouseId: warehouse.id,
        subtotalCents: totalCents,
        totalCents,
        placedAt: new Date(Date.now() - daysAgo * DAY),
        ...extra,
        items: {
          create: items.map(({ v, qty }) => ({
            variantId: v!.id,
            sku: v!.sku,
            name: v!.name,
            quantity: qty,
            unitPriceCents: v!.priceCents,
          })),
        },
      },
    });
  await order(
    12000,
    0,
    [
      { v: camera, qty: 1 },
      { v: card, qty: 2 },
    ],
    {
      marketplaceId: amazon.id,
      externalOrderId: "AMZ-7781",
      status: "CONFIRMED",
    }
  );
  await order(10000, 1, [{ v: camera, qty: 1 }], { status: "SHIPPED" });
  await order(99900, 2, [{ v: camera, qty: 9 }], { status: "CANCELLED" });
  await order(10000, 10, [{ v: camera, qty: 1 }], { status: "DELIVERED" });
  // We wrote straight to the database, so announce it like a real change would (clears the cache).
  testEvents.publish({ type: "dashboard.refresh" });
  await new Promise((resolve) => setImmediate(resolve));
});

const get = (url: string, bearer = token.manager) =>
  request(app).get(url).set("Authorization", `Bearer ${bearer}`);

describe("GET /dashboard/summary", () => {
  it("computes KPIs for the period vs the previous one, without cancelled orders", async () => {
    const res = await get("/api/v1/dashboard/summary?days=7");
    expect(res.status).toBe(200);
    const {
      kpis,
      revenueByDay,
      revenueByChannel,
      ordersByStatus,
      topProducts,
    } = res.body.data;

    expect(kpis.revenueCents).toEqual({ value: 22000, change: 120 }); // 220 vs 100
    expect(kpis.orders).toEqual({ value: 2, change: 100 });
    expect(kpis.averageOrderCents.value).toBe(11000);
    expect(kpis.unitsSold.value).toBe(4);
    expect(kpis.openOrders).toBe(1); // only the CONFIRMED one
    expect(kpis.outOfStock).toBe(1);
    expect(kpis.lowStock).toBe(1);

    expect(revenueByDay).toHaveLength(7);
    expect(
      revenueByDay.reduce(
        (sum: number, d: { revenueCents: number }) => sum + d.revenueCents,
        0
      )
    ).toBe(22000);
    expect(revenueByChannel).toEqual([
      { channel: "Amazon", revenueCents: 12000, orders: 1 },
      { channel: "Manual", revenueCents: 10000, orders: 1 },
    ]);
    expect(ordersByStatus).toContainEqual({ status: "CANCELLED", orders: 1 });
    expect(topProducts).toEqual([
      expect.objectContaining({
        name: "Drivelens R2 Dashcam",
        unitsSold: 4,
        revenueCents: 22000,
      }),
    ]);
  });

  it("serves the cached copy until a change clears it", async () => {
    expect(
      (await get("/api/v1/dashboard/summary?days=7")).body.data.cached
    ).toBe(false);
    expect(
      (await get("/api/v1/dashboard/summary?days=7")).body.data.cached
    ).toBe(true);

    testEvents.publish({ type: "dashboard.refresh" });
    await new Promise((resolve) => setImmediate(resolve));
    expect(
      (await get("/api/v1/dashboard/summary?days=7")).body.data.cached
    ).toBe(false);
  });

  it("only accepts 7, 30 or 90 days", async () => {
    expect((await get("/api/v1/dashboard/summary?days=12")).status).toBe(400);
  });
});

describe("GET /search", () => {
  it("finds products by SKU, orders by external id and customers by email", async () => {
    const res = await get("/api/v1/search?q=r2-cam");
    expect(res.status).toBe(200);
    expect(res.body.data.products).toEqual([
      expect.objectContaining({ name: "Drivelens R2 Dashcam" }),
    ]);

    const byExternal = await get("/api/v1/search?q=amz-77");
    expect(byExternal.body.data.orders).toEqual([
      expect.objectContaining({
        orderNumber: "RO-1000",
        customerName: "Ann Lee",
      }),
    ]);

    const byEmail = await get("/api/v1/search?q=camworld");
    expect(byEmail.body.data.customers).toEqual([
      expect.objectContaining({ name: "Ann Lee", orderCount: 4 }),
    ]);
    expect(byEmail.body.data.orders).toHaveLength(4); // the customer's orders match too
  });

  it("treats % and _ as plain text", async () => {
    const res = await get("/api/v1/search?q=%25%25");
    expect(res.body.data.products).toEqual([]);
  });

  it("leaves out groups the caller can't read", async () => {
    const res = await get("/api/v1/search?q=ann", token.warehouse); // no customers:read
    expect(res.body.data.customers).toBeNull();
    expect(res.body.data.orders).not.toBeNull();
  });

  it("needs at least 2 characters", async () => {
    expect((await get("/api/v1/search?q=a")).status).toBe(400);
  });
});
