import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { reserveStock } from "../../src/modules/inventory/stock.js";
import {
  buildTestApp,
  createUser,
  login,
  resetDatabase,
  testPrisma,
} from "../helpers/testApp.js";

const app = buildTestApp();
let token: { warehouse: string; viewer: string; support: string };
let variantId: string;
let dal: string;
let nj: string;

/** One product with one variant, two warehouses, no stock yet. */
beforeEach(async () => {
  await resetDatabase();
  const db = testPrisma();
  await createUser("WAREHOUSE", { email: "diego@test.dev" });
  await createUser("MANAGER", { email: "priya@test.dev" });
  await createUser("VIEWER", { email: "kenji@test.dev" });
  await createUser("SUPPORT", { email: "emma@test.dev" });
  token = {
    warehouse: (await login(app, "diego@test.dev")).accessToken,
    viewer: (await login(app, "kenji@test.dev")).accessToken,
    support: (await login(app, "emma@test.dev")).accessToken,
  };
  const product = await db.product.create({
    data: {
      name: "Drivelens R2",
      slug: "dl-r2",
      variants: {
        create: { sku: "DL-R2-CAM", name: "Camera", priceCents: 11999 },
      },
    },
    include: { variants: true },
  });
  variantId = product.variants[0]!.id;
  dal = (await db.warehouse.create({ data: { code: "DAL", name: "Dallas" } }))
    .id;
  nj = (await db.warehouse.create({ data: { code: "NJ", name: "Newark" } })).id;
});

const as = (bearer: string) => ({
  get: (url: string) =>
    request(app).get(url).set("Authorization", `Bearer ${bearer}`),
  post: (url: string) =>
    request(app).post(url).set("Authorization", `Bearer ${bearer}`),
  put: (url: string) =>
    request(app).put(url).set("Authorization", `Bearer ${bearer}`),
});

const adjust = (quantity: number, warehouseId = dal, reason = "RECEIVED") =>
  as(token.warehouse)
    .post("/api/v1/inventory/adjustments")
    .send({ variantId, warehouseId, quantity, reason });

const level = (warehouseId: string) =>
  testPrisma().inventoryLevel.findUnique({
    where: { variantId_warehouseId: { variantId, warehouseId } },
  });

/** Reserve through the engine, as an order confirmation will, in its own transaction. */
const reserve = (quantity: number) =>
  testPrisma().$transaction((tx) =>
    reserveStock(tx, {
      variantId,
      warehouseId: dal,
      quantity,
      actorId: null,
      refType: "TEST",
    })
  );

describe("adjustments", () => {
  it("receiving stock creates the stock row and a ledger entry", async () => {
    const res = await adjust(20);
    expect(res.status).toBe(200);
    expect(await level(dal)).toMatchObject({ onHand: 20, reserved: 0 });

    const ledger = await testPrisma().inventoryMovement.findMany({
      where: { variantId },
    });
    expect(ledger).toMatchObject([
      { type: "ADJUSTMENT", quantity: 20, reason: "RECEIVED" },
    ]);
  });

  it("can't remove more than is available, and never units reserved for orders", async () => {
    await adjust(10);
    await reserve(4); // 10 on hand, 4 reserved → 6 available

    const tooMuch = await adjust(-7, dal, "DAMAGED");
    expect(tooMuch.status).toBe(409);
    expect(tooMuch.body.error).toMatchObject({
      code: "INSUFFICIENT_STOCK",
      details: { available: 6, requested: 7 },
    });
    expect(await level(dal)).toMatchObject({ onHand: 10, reserved: 4 }); // unchanged

    expect((await adjust(-6, dal, "DAMAGED")).status).toBe(200);
    expect(await level(dal)).toMatchObject({ onHand: 4, reserved: 4 });
  });

  it("removing stock from a warehouse that never had it is refused", async () => {
    const res = await adjust(-1, nj, "LOST");
    expect(res.status).toBe(409);
  });
});

describe("race safety (the reason every change is one conditional UPDATE)", () => {
  it("10 orders racing for the last 3 units: exactly 3 win, nothing oversold", async () => {
    await adjust(3);
    const results = await Promise.allSettled(
      Array.from({ length: 10 }, () => reserve(1))
    );

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(3);
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(7);
    expect(await level(dal)).toMatchObject({ onHand: 3, reserved: 3 });
    // The ledger agrees: exactly 3 reservations were recorded.
    expect(
      await testPrisma().inventoryMovement.count({ where: { type: "RESERVE" } })
    ).toBe(3);
  });

  it("concurrent removals can't take stock below zero", async () => {
    await adjust(5);
    const responses = await Promise.all(
      Array.from({ length: 8 }, () => adjust(-1, dal, "DAMAGED"))
    );
    // Every request gets a clean answer: 5 succeed, 3 are told "not enough stock". No 500s.
    const statuses = responses.map((r) => r.status).sort();
    expect(statuses).toEqual([200, 200, 200, 200, 200, 409, 409, 409]);
    expect((await level(dal))?.onHand).toBe(0);
  });
});

describe("transfers", () => {
  it("moves available units between warehouses with linked ledger rows", async () => {
    await adjust(10);
    const res = await as(token.warehouse)
      .post("/api/v1/inventory/transfers")
      .send({
        variantId,
        fromWarehouseId: dal,
        toWarehouseId: nj,
        quantity: 4,
      });
    expect(res.status).toBe(200);
    expect(await level(dal)).toMatchObject({ onHand: 6 });
    expect(await level(nj)).toMatchObject({ onHand: 4 });

    const moves = await testPrisma().inventoryMovement.findMany({
      where: { refType: "TRANSFER" },
      orderBy: { quantity: "asc" },
    });
    expect(moves.map((m) => [m.type, m.quantity])).toEqual([
      ["TRANSFER_OUT", -4],
      ["TRANSFER_IN", 4],
    ]);
    expect(moves[0]!.refId).toBe(moves[1]!.refId); // same transfer
  });

  it("refuses to move more than is available (and changes nothing)", async () => {
    await adjust(2);
    const res = await as(token.warehouse)
      .post("/api/v1/inventory/transfers")
      .send({
        variantId,
        fromWarehouseId: dal,
        toWarehouseId: nj,
        quantity: 3,
      });
    expect(res.status).toBe(409);
    expect(await level(dal)).toMatchObject({ onHand: 2 });
    expect(await level(nj)).toBeNull();
  });

  it("rejects the same warehouse on both sides", async () => {
    const res = await as(token.warehouse)
      .post("/api/v1/inventory/transfers")
      .send({
        variantId,
        fromWarehouseId: dal,
        toWarehouseId: dal,
        quantity: 1,
      });
    expect(res.status).toBe(400);
  });
});

describe("side effects of a stock change", () => {
  it("alerts managers and warehouse staff once, when stock crosses below the threshold", async () => {
    await adjust(12); // threshold defaults to 10
    const alerts = () =>
      testPrisma().notification.count({ where: { type: "LOW_STOCK" } });

    await adjust(-2, dal, "DAMAGED"); // 12 → 10: not below yet
    expect(await alerts()).toBe(0);

    await adjust(-1, dal, "DAMAGED"); // 10 → 9: crossed → 1 manager + 1 warehouse user
    expect(await alerts()).toBe(2);

    await adjust(-1, dal, "DAMAGED"); // 9 → 8: already low, no repeat
    expect(await alerts()).toBe(2);
  });

  it("marks marketplace listings for resync, except ones with a fixed stock override", async () => {
    const db = testPrisma();
    const amazon = await db.marketplace.create({
      data: { code: "AMAZON", name: "Amazon" },
    });
    const ebay = await db.marketplace.create({
      data: { code: "EBAY", name: "eBay" },
    });
    const live = await db.listing.create({
      data: { variantId, marketplaceId: amazon.id, syncStatus: "SYNCED" },
    });
    const paused = await db.listing.create({
      data: {
        variantId,
        marketplaceId: ebay.id,
        syncStatus: "SYNCED",
        stockOverride: 0,
      },
    });

    await adjust(5);
    expect(
      (await db.listing.findUnique({ where: { id: live.id } }))?.syncStatus
    ).toBe("PENDING");
    expect(
      (await db.listing.findUnique({ where: { id: paused.id } }))?.syncStatus
    ).toBe("SYNCED");
  });

  it("writes an audit entry that shows up in the product's history", async () => {
    await adjust(7);
    const audit = await testPrisma().auditLog.findFirst({
      where: { action: "inventory.adjusted" },
    });
    expect(audit?.summary).toBe("Adjusted DL-R2-CAM at DAL by +7 (RECEIVED)");
  });
});

describe("reading stock", () => {
  beforeEach(async () => {
    await adjust(50);
    await adjust(3, nj);
  });

  it("lists stock with available and low-stock filter (most urgent first)", async () => {
    const all = await as(token.viewer).get("/api/v1/inventory");
    expect(all.status).toBe(200);
    expect(all.body.meta.total).toBe(2);

    const low = await as(token.viewer).get("/api/v1/inventory?lowStock=true");
    expect(low.body.data).toHaveLength(1);
    expect(low.body.data[0]).toMatchObject({
      warehouseCode: "NJ",
      available: 3,
      sku: "DL-R2-CAM",
    });

    const search = await as(token.viewer).get("/api/v1/inventory?search=r2-c");
    expect(search.body.meta.total).toBe(2);
  });

  it("summarises totals", async () => {
    const res = await as(token.viewer).get("/api/v1/inventory/summary");
    expect(res.body.data).toEqual({
      rows: 2,
      unitsOnHand: 53,
      unitsReserved: 0,
      lowStock: 1,
      outOfStock: 0,
    });
  });

  it("shows one variant across every warehouse, and pages the ledger with a cursor", async () => {
    const detail = await as(token.viewer).get(
      `/api/v1/inventory/variants/${variantId}`
    );
    expect(
      detail.body.data.levels.map(
        (l: { warehouseCode: string; onHand: number }) => [
          l.warehouseCode,
          l.onHand,
        ]
      )
    ).toEqual([
      ["DAL", 50],
      ["NJ", 3],
    ]);

    const first = await as(token.viewer).get(
      `/api/v1/inventory/movements?variantId=${variantId}&limit=1`
    );
    expect(first.body.data).toHaveLength(1);
    expect(first.body.nextCursor).toBeTruthy();
    const second = await as(token.viewer).get(
      `/api/v1/inventory/movements?variantId=${variantId}&limit=1&cursor=${first.body.nextCursor}`
    );
    expect(second.body.data[0].id).not.toBe(first.body.data[0].id);
    expect(second.body.nextCursor).toBeNull();
  });

  it("sets a per-warehouse low-stock threshold", async () => {
    const res = await as(token.warehouse)
      .put("/api/v1/inventory/thresholds")
      .send({ variantId, warehouseId: dal, lowStockThreshold: 60 });
    expect(res.status).toBe(200);
    const low = await as(token.viewer).get("/api/v1/inventory?lowStock=true");
    expect(low.body.data).toHaveLength(2);
  });
});

describe("permissions", () => {
  it("VIEWER reads but can't adjust; SUPPORT can't see stock at all", async () => {
    expect((await as(token.viewer).get("/api/v1/inventory")).status).toBe(200);
    const viewerAdjust = await as(token.viewer)
      .post("/api/v1/inventory/adjustments")
      .send({ variantId, warehouseId: dal, quantity: 5, reason: "RECEIVED" });
    expect(viewerAdjust.status).toBe(403);
    expect((await as(token.support).get("/api/v1/inventory")).status).toBe(403);
  });

  it("validates input", async () => {
    const zero = await adjust(0);
    expect(zero.status).toBe(400);
    const badReason = await adjust(5, dal, "BECAUSE");
    expect(badReason.status).toBe(400);
  });
});
