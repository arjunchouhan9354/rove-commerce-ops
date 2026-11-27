import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import {
  buildTestApp,
  createUser,
  login,
  resetDatabase,
  testPrisma,
} from "../helpers/testApp.js";

const app = buildTestApp();
let token: { manager: string; warehouse: string; viewer: string };
let ids: { customer: string; dal: string; camera: string; card: string };

/** A customer, a warehouse with stock, and two sellable variants: camera $100 (5 in stock), card $10 (1 in stock). */
beforeEach(async () => {
  await resetDatabase();
  const db = testPrisma();
  await createUser("MANAGER", { email: "priya@test.dev" });
  await createUser("WAREHOUSE", { email: "diego@test.dev" });
  await createUser("VIEWER", { email: "kenji@test.dev" });
  token = {
    manager: (await login(app, "priya@test.dev")).accessToken,
    warehouse: (await login(app, "diego@test.dev")).accessToken,
    viewer: (await login(app, "kenji@test.dev")).accessToken,
  };
  const customer = await db.customer.create({
    data: { name: "Ann Lee", email: "ann@test.dev" },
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
        create: [
          { sku: "CAM", name: "Camera", priceCents: 10000 },
          { sku: "CARD", name: "64GB card", priceCents: 1000 },
        ],
      },
    },
    include: { variants: true },
  });
  const camera = product.variants.find((v) => v.sku === "CAM")!;
  const card = product.variants.find((v) => v.sku === "CARD")!;
  await db.inventoryLevel.createMany({
    data: [
      { variantId: camera.id, warehouseId: dal.id, onHand: 5 },
      { variantId: card.id, warehouseId: dal.id, onHand: 1 },
    ],
  });
  ids = {
    customer: customer.id,
    dal: dal.id,
    camera: camera.id,
    card: card.id,
  };
});

const as = (bearer: string) => ({
  get: (url: string) =>
    request(app).get(url).set("Authorization", `Bearer ${bearer}`),
  post: (url: string) =>
    request(app).post(url).set("Authorization", `Bearer ${bearer}`),
});

async function createOrder(items: { variantId: string; quantity: number }[]) {
  const res = await as(token.manager)
    .post("/api/v1/orders")
    .send({
      customerId: ids.customer,
      warehouseId: ids.dal,
      items,
      shippingCents: 599,
    });
  expect(res.status).toBe(201);
  return res.body.data;
}

function move(
  bearer: string,
  order: { id: string; version: number },
  status: string,
  extra = {}
) {
  return as(bearer)
    .post(`/api/v1/orders/${order.id}/status`)
    .send({ status, version: order.version, ...extra });
}

const stock = async (variantId: string) =>
  testPrisma().inventoryLevel.findUniqueOrThrow({
    where: { variantId_warehouseId: { variantId, warehouseId: ids.dal } },
  });

describe("create a manual order", () => {
  it("prices it on the server, numbers it from the sequence, starts PENDING", async () => {
    const order = await createOrder([
      { variantId: ids.camera, quantity: 2 },
      { variantId: ids.card, quantity: 1 },
    ]);
    expect(order.orderNumber).toMatch(/^RO-\d+$/);
    expect(order.status).toBe("PENDING");
    expect(order.subtotalCents).toBe(2 * 10000 + 1000);
    expect(order.totalCents).toBe(21000 + 599);
    expect(order.statusHistory).toHaveLength(1);
    expect(order.nextActions).toEqual(["CONFIRMED", "CANCELLED"]); // manager's buttons

    // A second order gets the next number.
    const next = await createOrder([{ variantId: ids.card, quantity: 1 }]);
    expect(Number(next.orderNumber.slice(3))).toBe(
      Number(order.orderNumber.slice(3)) + 1
    );
  });

  it("ignores any price the client tries to send", async () => {
    const res = await as(token.manager)
      .post("/api/v1/orders")
      .send({
        customerId: ids.customer,
        warehouseId: ids.dal,
        items: [{ variantId: ids.camera, quantity: 1, unitPriceCents: 1 }],
      });
    expect(res.status).toBe(400); // unknown field rejected, not silently trusted
  });

  it("refuses products that aren't active", async () => {
    await testPrisma().product.updateMany({ data: { status: "DRAFT" } });
    const res = await as(token.manager)
      .post("/api/v1/orders")
      .send({
        customerId: ids.customer,
        warehouseId: ids.dal,
        items: [{ variantId: ids.camera, quantity: 1 }],
      });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("PRODUCT_NOT_ACTIVE");
  });
});

describe("workflow with stock", () => {
  it("confirm reserves, ship takes stock out, deliver finishes", async () => {
    let order = await createOrder([{ variantId: ids.camera, quantity: 2 }]);

    order = (await move(token.manager, order, "CONFIRMED")).body.data;
    expect(order.status).toBe("CONFIRMED");
    expect(await stock(ids.camera)).toMatchObject({ onHand: 5, reserved: 2 });

    order = (await move(token.warehouse, order, "PACKED")).body.data;
    order = (
      await move(token.warehouse, order, "SHIPPED", { trackingNumber: "1Z999" })
    ).body.data;
    expect(order.trackingNumber).toBe("1Z999");
    expect(await stock(ids.camera)).toMatchObject({ onHand: 3, reserved: 0 });

    order = (await move(token.warehouse, order, "DELIVERED")).body.data;
    expect(order.status).toBe("DELIVERED");
    expect(
      order.statusHistory.map((h: { toStatus: string }) => h.toStatus)
    ).toEqual(["DELIVERED", "SHIPPED", "PACKED", "CONFIRMED", "PENDING"]);
  });

  it("confirm is all-or-nothing: if one line is short, nothing is reserved and the order stays PENDING", async () => {
    const order = await createOrder([
      { variantId: ids.camera, quantity: 2 },
      { variantId: ids.card, quantity: 2 }, // only 1 card in stock
    ]);
    const res = await move(token.manager, order, "CONFIRMED");
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("INSUFFICIENT_STOCK");

    expect(await stock(ids.camera)).toMatchObject({ reserved: 0 }); // rolled back
    const fresh = await as(token.manager).get(`/api/v1/orders/${order.id}`);
    expect(fresh.body.data).toMatchObject({ status: "PENDING", version: 1 });
  });

  it("cancelling a confirmed order gives the stock back, and needs a reason", async () => {
    let order = await createOrder([{ variantId: ids.camera, quantity: 3 }]);
    order = (await move(token.manager, order, "CONFIRMED")).body.data;

    const noReason = await move(token.manager, order, "CANCELLED");
    expect(noReason.status).toBe(400);

    order = (
      await move(token.manager, order, "CANCELLED", {
        cancelReason: "Customer changed mind",
      })
    ).body.data;
    expect(order).toMatchObject({
      status: "CANCELLED",
      cancelReason: "Customer changed mind",
    });
    expect(await stock(ids.camera)).toMatchObject({ onHand: 5, reserved: 0 });
  });

  it("two orders racing for the last card: only one can be confirmed", async () => {
    const a = await createOrder([{ variantId: ids.card, quantity: 1 }]);
    const b = await createOrder([{ variantId: ids.card, quantity: 1 }]);
    const results = await Promise.all([
      move(token.manager, a, "CONFIRMED"),
      move(token.manager, b, "CONFIRMED"),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await stock(ids.card)).toMatchObject({ onHand: 1, reserved: 1 });
  });
});

describe("rules", () => {
  it("rejects skipping steps", async () => {
    const order = await createOrder([{ variantId: ids.camera, quantity: 1 }]);
    const res = await move(token.manager, order, "SHIPPED");
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("INVALID_TRANSITION");
  });

  it("optimistic lock: a change based on an old version is refused, not applied", async () => {
    const order = await createOrder([{ variantId: ids.camera, quantity: 1 }]);
    const first = await move(token.manager, order, "CONFIRMED"); // version 1 → 2
    expect(first.status).toBe(200);

    // A second user still looking at version 1 tries to cancel.
    const stale = await move(token.manager, order, "CANCELLED", {
      cancelReason: "oops",
    });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe("ORDER_CHANGED");
    expect(await stock(ids.camera)).toMatchObject({ reserved: 1 }); // still reserved
  });

  it("WAREHOUSE fulfils but can't confirm or cancel; VIEWER can only read", async () => {
    let order = await createOrder([{ variantId: ids.camera, quantity: 1 }]);
    expect((await move(token.warehouse, order, "CONFIRMED")).status).toBe(403);
    expect(
      (await move(token.viewer, order, "CANCELLED", { cancelReason: "x" }))
        .status
    ).toBe(403);

    order = (await move(token.manager, order, "CONFIRMED")).body.data;
    expect((await move(token.warehouse, order, "PACKED")).status).toBe(200);

    const asViewer = await as(token.viewer).get(`/api/v1/orders/${order.id}`);
    expect(asViewer.status).toBe(200);
    expect(asViewer.body.data.nextActions).toEqual([]);
    expect(
      (await as(token.viewer).post("/api/v1/orders").send({})).status
    ).toBe(403);
  });
});

describe("list orders", () => {
  it("searches by order number and customer, filters by status and channel", async () => {
    const order = await createOrder([{ variantId: ids.camera, quantity: 1 }]);
    await createOrder([{ variantId: ids.card, quantity: 1 }]);

    const byNumber = await as(token.viewer).get(
      `/api/v1/orders?search=${order.orderNumber}`
    );
    expect(byNumber.body.data.map((o: { id: string }) => o.id)).toEqual([
      order.id,
    ]);

    const byCustomer = await as(token.viewer).get("/api/v1/orders?search=ann");
    expect(byCustomer.body.meta.total).toBe(2);
    expect(byCustomer.body.data[0]).toMatchObject({
      customer: { name: "Ann Lee" },
      itemCount: 1,
    });

    const manual = await as(token.viewer).get(
      "/api/v1/orders?marketplaceId=manual&status=PENDING"
    );
    expect(manual.body.meta.total).toBe(2);

    const today = new Date().toISOString().slice(0, 10);
    const inRange = await as(token.viewer).get(
      `/api/v1/orders?from=${today}&to=${today}`
    );
    expect(inRange.body.meta.total).toBe(2);
  });
});
