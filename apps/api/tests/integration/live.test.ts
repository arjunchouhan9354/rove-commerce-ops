import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { LiveEvent } from "../../src/lib/events.js";
import {
  buildTestApp,
  createUser,
  login,
  resetDatabase,
  testEvents,
  testPrisma,
} from "../helpers/testApp.js";

const app = buildTestApp();
let token: { manager: string; viewer: string; warehouse: string };
let ids: { manager: string; viewer: string };

beforeEach(async () => {
  await resetDatabase();
  const manager = await createUser("MANAGER", { email: "priya@test.dev" });
  const viewer = await createUser("VIEWER", { email: "kenji@test.dev" });
  await createUser("WAREHOUSE", { email: "diego@test.dev" });
  token = {
    manager: (await login(app, "priya@test.dev")).accessToken,
    viewer: (await login(app, "kenji@test.dev")).accessToken,
    warehouse: (await login(app, "diego@test.dev")).accessToken,
  };
  ids = { manager: manager.id, viewer: viewer.id };
});

const as = (bearer: string) => ({
  get: (url: string) =>
    request(app).get(url).set("Authorization", `Bearer ${bearer}`),
  post: (url: string) =>
    request(app).post(url).set("Authorization", `Bearer ${bearer}`),
});

describe("notifications", () => {
  beforeEach(async () => {
    const db = testPrisma();
    // 3 for the manager (one already read), 1 for the viewer.
    for (let i = 1; i <= 3; i++) {
      await db.notification.create({
        data: {
          userId: ids.manager,
          type: "LOW_STOCK",
          title: `Low stock ${i}`,
          readAt: i === 1 ? new Date() : null,
          createdAt: new Date(Date.now() - (10 - i) * 1000),
        },
      });
    }
    await db.notification.create({
      data: { userId: ids.viewer, type: "ORDER_UPDATE", title: "Viewer only" },
    });
  });

  it("each user sees only their own, newest first, with the unread count", async () => {
    const res = await as(token.manager).get("/api/v1/notifications");
    expect(res.body.data.map((n: { title: string }) => n.title)).toEqual([
      "Low stock 3",
      "Low stock 2",
      "Low stock 1",
    ]);
    expect(res.body.unreadCount).toBe(2);

    const unread = await as(token.manager).get(
      "/api/v1/notifications?unreadOnly=true"
    );
    expect(unread.body.data).toHaveLength(2);
  });

  it("pages with a cursor (load more)", async () => {
    const first = await as(token.manager).get("/api/v1/notifications?limit=2");
    expect(first.body.data).toHaveLength(2);
    const second = await as(token.manager).get(
      `/api/v1/notifications?limit=2&cursor=${first.body.nextCursor}`
    );
    expect(second.body.data.map((n: { title: string }) => n.title)).toEqual([
      "Low stock 1",
    ]);
    expect(second.body.nextCursor).toBeNull();
  });

  it("marks one or all as read, and can't touch someone else's", async () => {
    const viewers = await testPrisma().notification.findFirstOrThrow({
      where: { userId: ids.viewer },
    });
    expect(
      (await as(token.manager).post(`/api/v1/notifications/${viewers.id}/read`))
        .status
    ).toBe(404);

    const mine = await as(token.manager).get(
      "/api/v1/notifications?unreadOnly=true"
    );
    expect(
      (
        await as(token.manager).post(
          `/api/v1/notifications/${mine.body.data[0].id}/read`
        )
      ).status
    ).toBe(204);
    const all = await as(token.manager).post("/api/v1/notifications/read-all");
    expect(all.body.data.marked).toBe(1);
    expect(
      (await as(token.manager).get("/api/v1/notifications")).body.unreadCount
    ).toBe(0);
    // The viewer's is untouched.
    expect(
      (await as(token.viewer).get("/api/v1/notifications")).body.unreadCount
    ).toBe(1);
  });
});

describe("activity feed", () => {
  it("is for managers, newest first, filterable by item, with a cursor", async () => {
    const db = testPrisma();
    for (let i = 1; i <= 3; i++) {
      await db.auditLog.create({
        data: {
          actorId: ids.manager,
          action: "order.status_changed",
          entityType: "order",
          entityId: i === 3 ? "other-order" : "order-1",
          summary: `Change ${i}`,
          createdAt: new Date(Date.now() - (10 - i) * 1000),
        },
      });
    }
    expect((await as(token.viewer).get("/api/v1/activity")).status).toBe(403);

    const feed = await as(token.manager).get("/api/v1/activity?limit=2");
    expect(feed.body.data.map((e: { summary: string }) => e.summary)).toEqual([
      "Change 3",
      "Change 2",
    ]);
    expect(feed.body.data[0].actorName).toBe("Test MANAGER");

    const forOrder = await as(token.manager).get(
      "/api/v1/activity?entityType=order&entityId=order-1"
    );
    expect(forOrder.body.data).toHaveLength(2);
  });
});

describe("live updates (Server-Sent Events)", () => {
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    // A real HTTP server: supertest buffers whole responses and can't read a stream.
    server = app.listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise((resolve) => server.close(resolve)));

  /** Opens the stream and resolves with the first event of `type`. */
  async function waitForEvent(
    bearer: string,
    type: string,
    trigger: () => Promise<unknown>
  ) {
    const controller = new AbortController();
    const res = await fetch(`${baseUrl}/api/v1/events`, {
      headers: { Authorization: `Bearer ${bearer}` },
      signal: controller.signal,
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/event-stream");

    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let text = "";
    await trigger();
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) throw new Error("stream ended");
        text += decoder.decode(value, { stream: true });
        const match = text.match(
          new RegExp(`event: ${type.replace(".", "\\.")}\\ndata: (.*)\\n\\n`)
        );
        if (match) return JSON.parse(match[1]!) as LiveEvent;
      }
    } finally {
      controller.abort();
    }
  }

  it("needs a login", async () => {
    const res = await fetch(`${baseUrl}/api/v1/events`);
    expect(res.status).toBe(401);
  });

  it("pushes an event to the browser when stock changes, with an id but no data", async () => {
    const db = testPrisma();
    const warehouse = await db.warehouse.create({
      data: { code: "DAL", name: "Dallas" },
    });
    const product = await db.product.create({
      data: {
        name: "Cam",
        slug: "cam",
        variants: { create: { sku: "CAM-1", name: "Cam", priceCents: 100 } },
      },
      include: { variants: true },
    });
    const variantId = product.variants[0]!.id;

    const event = await waitForEvent(token.viewer, "inventory.updated", () =>
      as(token.warehouse)
        .post("/api/v1/inventory/adjustments")
        .send({
          variantId,
          warehouseId: warehouse.id,
          quantity: 5,
          reason: "RECEIVED",
        })
        .expect(200)
    );
    expect(event).toEqual({ type: "inventory.updated", variantId });
  });

  it("announces only after the change commits (a failed change announces nothing)", async () => {
    const seen: LiveEvent[] = [];
    const stop = testEvents.subscribe((e) => seen.push(e));
    const db = testPrisma();
    const warehouse = await db.warehouse.create({
      data: { code: "DAL", name: "Dallas" },
    });
    const product = await db.product.create({
      data: {
        name: "Cam",
        slug: "cam",
        variants: { create: { sku: "CAM-1", name: "Cam", priceCents: 100 } },
      },
      include: { variants: true },
    });
    const res = await as(token.warehouse)
      .post("/api/v1/inventory/adjustments")
      .send({
        variantId: product.variants[0]!.id,
        warehouseId: warehouse.id,
        quantity: -5,
        reason: "DAMAGED",
      });
    stop();
    expect(res.status).toBe(409); // nothing in stock
    expect(seen).toEqual([]);
  });
});
