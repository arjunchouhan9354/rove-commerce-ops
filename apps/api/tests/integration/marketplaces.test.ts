import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { adjustStock } from "../../src/modules/inventory/stock.js";
import {
  buildTestApp,
  createUser,
  login,
  resetDatabase,
  runJobs,
  testAdapters,
  testPrisma,
  testQueue,
} from "../helpers/testApp.js";

const app = buildTestApp();
let token: { manager: string; viewer: string; warehouse: string };
let ids: { amazon: string; bestbuy: string; variant: string; dal: string };

/** One variant ($119.99, 20 in stock at DAL), Amazon and Best Buy, no listings yet. */
beforeEach(async () => {
  await resetDatabase();
  testAdapters.reset();
  const db = testPrisma();
  await createUser("MANAGER", { email: "priya@test.dev" });
  await createUser("VIEWER", { email: "kenji@test.dev" });
  await createUser("WAREHOUSE", { email: "diego@test.dev" });
  token = {
    manager: (await login(app, "priya@test.dev")).accessToken,
    viewer: (await login(app, "kenji@test.dev")).accessToken,
    warehouse: (await login(app, "diego@test.dev")).accessToken,
  };
  const amazon = await db.marketplace.create({
    data: { code: "AMAZON", name: "Amazon" },
  });
  const bestbuy = await db.marketplace.create({
    data: { code: "BESTBUY", name: "Best Buy" },
  });
  const dal = await db.warehouse.create({
    data: { code: "DAL", name: "Dallas" },
  });
  const product = await db.product.create({
    data: {
      name: "Drivelens R2",
      slug: "dl-r2",
      status: "ACTIVE",
      variants: {
        create: { sku: "DL-R2-CAM", name: "Camera", priceCents: 11999 },
      },
    },
    include: { variants: true },
  });
  const variant = product.variants[0]!;
  await db.inventoryLevel.create({
    data: { variantId: variant.id, warehouseId: dal.id, onHand: 20 },
  });
  ids = {
    amazon: amazon.id,
    bestbuy: bestbuy.id,
    variant: variant.id,
    dal: dal.id,
  };
});

const as = (bearer: string) => ({
  get: (url: string) =>
    request(app).get(url).set("Authorization", `Bearer ${bearer}`),
  post: (url: string) =>
    request(app).post(url).set("Authorization", `Bearer ${bearer}`),
  patch: (url: string) =>
    request(app).patch(url).set("Authorization", `Bearer ${bearer}`),
});

async function list(body: Record<string, unknown> = {}) {
  const res = await as(token.manager)
    .post("/api/v1/marketplaces/listings")
    .send({ variantId: ids.variant, marketplaceId: ids.amazon, ...body });
  expect(res.status).toBe(201);
  return res.body.data as { id: string };
}
const listing = (id: string) =>
  testPrisma().listing.findUniqueOrThrow({ where: { id } });

describe("listing sync", () => {
  it("a new listing starts PENDING, then the job pushes price and quantity and marks it SYNCED", async () => {
    const created = await list({ stockBuffer: 5, priceOverrideCents: 10999 });
    expect((await listing(created.id)).syncStatus).toBe("PENDING");

    await runJobs();

    expect(await listing(created.id)).toMatchObject({
      syncStatus: "SYNCED",
      externalId: "AMAZON-EXT-DL-R2-CAM",
      lastError: null,
    });
    // It pushed the override price and stock minus the buffer (20 - 5).
    expect(testAdapters.script.AMAZON.pushes).toEqual([
      { externalId: null, sku: "DL-R2-CAM", priceCents: 10999, quantity: 15 },
    ]);
  });

  it("retries temporary failures and succeeds", async () => {
    testAdapters.script.AMAZON.failures = ["temporary", "temporary"];
    const created = await list();
    await runJobs();
    expect(testAdapters.script.AMAZON.pushes).toHaveLength(3); // 2 failures + 1 success
    expect((await listing(created.id)).syncStatus).toBe("SYNCED");
  });

  it("gives up after 5 temporary failures: FAILED with the reason, and managers are told", async () => {
    testAdapters.script.AMAZON.failures = Array(5).fill("temporary");
    const created = await list();
    await runJobs();
    expect(testAdapters.script.AMAZON.pushes).toHaveLength(5);
    expect(await listing(created.id)).toMatchObject({
      syncStatus: "FAILED",
      lastError: "AMAZON: throttled (test)",
    });
    const alert = await testPrisma().notification.findFirst({
      where: { type: "SYNC_FAILED" },
    });
    expect(alert?.title).toBe("Amazon sync failed: DL-R2-CAM");
  });

  it("does not retry a permanent rejection", async () => {
    testAdapters.script.AMAZON.failures = ["permanent"];
    const created = await list();
    await runJobs();
    expect(testAdapters.script.AMAZON.pushes).toHaveLength(1);
    expect((await listing(created.id)).syncStatus).toBe("FAILED");
  });

  it("a stock change DURING a sync isn't lost: the listing stays PENDING for another sync", async () => {
    const created = await list();
    // While the push is "in flight", the warehouse receives stock.
    testAdapters.script.AMAZON.beforePushResolves = async () => {
      testAdapters.script.AMAZON.beforePushResolves = null;
      await testPrisma().$transaction((tx) =>
        adjustStock(tx, {
          variantId: ids.variant,
          warehouseId: ids.dal,
          delta: 10,
          actorId: null,
          refType: "ADJUSTMENT",
        })
      );
    };
    await runJobs();
    // The push carried the old quantity (20), so the listing must NOT be marked SYNCED.
    expect(testAdapters.script.AMAZON.pushes[0]?.quantity).toBe(20);
    expect((await listing(created.id)).syncStatus).toBe("PENDING");

    // The sweeper (the outbox relay) picks it up and pushes the new quantity.
    await testQueueSweep();
    expect(testAdapters.script.AMAZON.pushes.at(-1)?.quantity).toBe(30);
    expect((await listing(created.id)).syncStatus).toBe("SYNCED");
  });
});

/** Runs the sweeper job, then whatever it queued. */
async function testQueueSweep() {
  await testQueue.add("sweep-pending-listings", {});
  await runJobs();
}

describe("outbox: changes made elsewhere reach the marketplace", () => {
  it("a stock adjustment marks the listing PENDING and the sweeper syncs it", async () => {
    const created = await list();
    await runJobs();
    expect((await listing(created.id)).syncStatus).toBe("SYNCED");

    const adjust = await as(token.warehouse)
      .post("/api/v1/inventory/adjustments")
      .send({
        variantId: ids.variant,
        warehouseId: ids.dal,
        quantity: -4,
        reason: "DAMAGED",
      });
    expect(adjust.status).toBe(200);
    expect((await listing(created.id)).syncStatus).toBe("PENDING");

    await testQueueSweep();
    expect((await listing(created.id)).syncStatus).toBe("SYNCED");
    expect(testAdapters.script.AMAZON.pushes.at(-1)?.quantity).toBe(16);
  });
});

describe("sync all and runs", () => {
  it("counts successes and failures in one run", async () => {
    const amazonListing = await list();
    const bestbuyListing = await list({ marketplaceId: ids.bestbuy });
    await runJobs();
    expect((await listing(bestbuyListing.id)).syncStatus).toBe("SYNCED");

    testAdapters.script.AMAZON.failures = ["permanent"];
    const res = await as(token.manager).post(
      `/api/v1/marketplaces/${ids.amazon}/sync`
    );
    expect(res.status).toBe(202);
    await runJobs();

    const run = await testPrisma().syncRun.findUniqueOrThrow({
      where: { id: res.body.data.id },
    });
    expect(run).toMatchObject({
      status: "FAILED",
      itemsTotal: 1,
      itemsSucceeded: 0,
      itemsFailed: 1,
    });
    expect(run.finishedAt).not.toBeNull();
    expect((await listing(amazonListing.id)).syncStatus).toBe("FAILED");

    const overview = await as(token.viewer).get("/api/v1/marketplaces");
    const amazon = overview.body.data.find(
      (m: { code: string }) => m.code === "AMAZON"
    );
    expect(amazon.listings).toMatchObject({ FAILED: 1, SYNCED: 0 });
  });

  it("lists listings with the price and quantity the marketplace sees", async () => {
    await list({ stockBuffer: 2 });
    const res = await as(token.viewer).get(
      `/api/v1/marketplaces/listings?marketplaceId=${ids.amazon}`
    );
    expect(res.body.data[0]).toMatchObject({
      effectivePriceCents: 11999,
      effectiveQuantity: 18,
    });
  });

  it("refuses to list the same variant twice on one marketplace", async () => {
    await list();
    const again = await as(token.manager)
      .post("/api/v1/marketplaces/listings")
      .send({ variantId: ids.variant, marketplaceId: ids.amazon });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("ALREADY_LISTED");
  });
});

describe("order import", () => {
  const externalOrder = {
    externalOrderId: "AMZ-111",
    placedAt: new Date(),
    customer: { name: "Olivia Bennett", email: "olivia@example.com" },
    items: [{ sku: "DL-R2-CAM", quantity: 2, unitPriceCents: 10999 }],
    shippingCents: 0,
  };

  it("creates the order once, even when the marketplace sends it again", async () => {
    testAdapters.script.AMAZON.orders = [externalOrder];

    await as(token.manager).post(
      `/api/v1/marketplaces/${ids.amazon}/import-orders`
    );
    await runJobs();
    await as(token.manager).post(
      `/api/v1/marketplaces/${ids.amazon}/import-orders`
    );
    await runJobs();

    const orders = await testPrisma().order.findMany({
      include: { items: true, customer: true },
    });
    expect(orders).toHaveLength(1);
    expect(orders[0]).toMatchObject({
      externalOrderId: "AMZ-111",
      status: "PENDING",
      totalCents: 21998, // the marketplace's price, not ours
      customer: { email: "olivia@example.com" },
    });
    const runs = await testPrisma().syncRun.findMany({
      where: { type: "ORDER_IMPORT" },
      orderBy: { startedAt: "asc" },
    });
    expect(runs.map((r) => [r.status, r.itemsTotal, r.itemsSucceeded])).toEqual(
      [
        ["SUCCEEDED", 1, 1],
        ["SUCCEEDED", 1, 0], // seen again, skipped
      ]
    );
  });

  it("retries when the marketplace times out", async () => {
    testAdapters.script.AMAZON.orders = [externalOrder];
    testAdapters.script.AMAZON.failures = ["temporary"];
    await as(token.manager).post(
      `/api/v1/marketplaces/${ids.amazon}/import-orders`
    );
    await runJobs();
    expect(await testPrisma().order.count()).toBe(1);
  });
});

describe("permissions", () => {
  it("VIEWER reads, can't change; WAREHOUSE can't see marketplaces", async () => {
    expect((await as(token.viewer).get("/api/v1/marketplaces")).status).toBe(
      200
    );
    expect(
      (await as(token.viewer).post(`/api/v1/marketplaces/${ids.amazon}/sync`))
        .status
    ).toBe(403);
    expect((await as(token.warehouse).get("/api/v1/marketplaces")).status).toBe(
      403
    );
  });
});
