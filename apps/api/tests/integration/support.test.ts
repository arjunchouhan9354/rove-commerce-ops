import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import {
  buildTestApp,
  createUser,
  login,
  resetDatabase,
  runJobs,
  testPrisma,
  testQueue,
} from "../helpers/testApp.js";

const app = buildTestApp();
let token: {
  support: string;
  manager: string;
  viewer: string;
  warehouse: string;
};
let ids: {
  support: string;
  manager: string;
  warehouse: string;
  customer: string;
};

beforeEach(async () => {
  await resetDatabase();
  const support = await createUser("SUPPORT", {
    email: "emma@test.dev",
    name: "Emma Wilson",
  });
  const manager = await createUser("MANAGER", { email: "priya@test.dev" });
  const warehouse = await createUser("WAREHOUSE", { email: "diego@test.dev" });
  await createUser("VIEWER", { email: "kenji@test.dev" });
  token = {
    support: (await login(app, "emma@test.dev")).accessToken,
    manager: (await login(app, "priya@test.dev")).accessToken,
    viewer: (await login(app, "kenji@test.dev")).accessToken,
    warehouse: (await login(app, "diego@test.dev")).accessToken,
  };
  const customer = await testPrisma().customer.create({
    data: { name: "Ann Lee", email: "ann@test.dev" },
  });
  ids = {
    support: support.id,
    manager: manager.id,
    warehouse: warehouse.id,
    customer: customer.id,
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

async function openTicket(priority = "HIGH") {
  const res = await as(token.support)
    .post("/api/v1/support/tickets")
    .send({
      customerId: ids.customer,
      subject: "Camera won't power on",
      priority,
      message: "It just stays dark.",
    });
  expect(res.status).toBe(201);
  return res.body.data;
}

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(32),
]);

describe("tickets", () => {
  it("opening a ticket sets the SLA deadline and records the customer's message", async () => {
    const before = Date.now();
    const ticket = await openTicket("URGENT");
    expect(ticket.number).toBeGreaterThan(0);
    expect(ticket.status).toBe("OPEN");
    const dueIn = new Date(ticket.slaDueAt).getTime() - before;
    expect(dueIn).toBeGreaterThan(3.9 * 3600_000); // 4 hours for URGENT
    expect(dueIn).toBeLessThan(4.1 * 3600_000);
    expect(ticket.messages).toMatchObject([
      { from: "customer", authorName: "Ann Lee", body: "It just stays dark." },
    ]);
  });

  it("the first visible staff reply sets the response time and moves the ticket to IN_PROGRESS; notes don't", async () => {
    const ticket = await openTicket();
    const note = await as(token.support)
      .post(`/api/v1/support/tickets/${ticket.id}/messages`)
      .field("body", "Checking the order first")
      .field("isInternal", "true");
    expect(note.status).toBe(201);
    expect(note.body.data).toMatchObject({
      status: "OPEN",
      firstResponseAt: null,
    });

    const reply = await as(token.support)
      .post(`/api/v1/support/tickets/${ticket.id}/messages`)
      .field("body", "Sorry about that! Can you try another cable?");
    expect(reply.body.data.status).toBe("IN_PROGRESS");
    expect(reply.body.data.firstResponseAt).not.toBeNull();
    expect(
      reply.body.data.messages.map(
        (m: { from: string; isInternal: boolean }) => [m.from, m.isInternal]
      )
    ).toEqual([
      ["customer", false],
      ["staff", true],
      ["staff", false],
    ]);
  });

  it("changing priority moves the deadline; resolving stamps the time; reopening clears it", async () => {
    const ticket = await openTicket("LOW");
    const urgent = await as(token.support)
      .patch(`/api/v1/support/tickets/${ticket.id}`)
      .send({ priority: "URGENT" });
    expect(new Date(urgent.body.data.slaDueAt).getTime()).toBe(
      new Date(ticket.createdAt).getTime() + 4 * 3600_000
    );

    const resolved = await as(token.support)
      .patch(`/api/v1/support/tickets/${ticket.id}`)
      .send({ status: "RESOLVED" });
    expect(resolved.body.data.resolvedAt).not.toBeNull();
    const reopened = await as(token.support)
      .patch(`/api/v1/support/tickets/${ticket.id}`)
      .send({ status: "OPEN" });
    expect(reopened.body.data.resolvedAt).toBeNull();
  });

  it("assigning notifies the assignee, and only support staff can be assigned", async () => {
    const ticket = await openTicket();
    const res = await as(token.manager)
      .patch(`/api/v1/support/tickets/${ticket.id}`)
      .send({ assigneeId: ids.support });
    expect(res.body.data.assignee.name).toBe("Emma Wilson");
    const note = await testPrisma().notification.findFirst({
      where: { userId: ids.support, type: "TICKET_ASSIGNED" },
    });
    expect(note?.title).toBe(`Ticket #${ticket.number} was assigned to you`);

    const toWarehouse = await as(token.manager)
      .patch(`/api/v1/support/tickets/${ticket.id}`)
      .send({ assigneeId: ids.warehouse });
    expect(toWarehouse.status).toBe(400);
    expect(toWarehouse.body.error.code).toBe("NOT_AN_AGENT");
  });

  it("lists with filters: open, mine, breached, search by number", async () => {
    const a = await openTicket();
    await openTicket();
    await as(token.support)
      .patch(`/api/v1/support/tickets/${a.id}`)
      .send({ assigneeId: ids.support });

    const mine = await as(token.support).get(
      "/api/v1/support/tickets?assignee=me"
    );
    expect(mine.body.data.map((t: { id: string }) => t.id)).toEqual([a.id]);
    const byNumber = await as(token.support).get(
      `/api/v1/support/tickets?search=%23${a.number}`
    );
    expect(byNumber.body.meta.total).toBe(1);

    // Make one overdue: it shows as breached even before the job flags it.
    await testPrisma().ticket.update({
      where: { id: a.id },
      data: { slaDueAt: new Date(Date.now() - 60_000) },
    });
    const breached = await as(token.support).get(
      "/api/v1/support/tickets?breached=true"
    );
    expect(
      breached.body.data.map((t: { id: string; slaBreached: boolean }) => [
        t.id,
        t.slaBreached,
      ])
    ).toEqual([[a.id, true]]);
  });
});

describe("SLA job", () => {
  it("flags overdue tickets once and notifies managers and the assignee", async () => {
    const ticket = await openTicket();
    await as(token.manager)
      .patch(`/api/v1/support/tickets/${ticket.id}`)
      .send({ assigneeId: ids.support });
    await testPrisma().ticket.update({
      where: { id: ticket.id },
      data: { slaDueAt: new Date(Date.now() - 60_000) },
    });

    await testQueue.add("sla-check", {});
    await runJobs();
    await testQueue.add("sla-check", {}); // running again must not notify again
    await runJobs();

    expect(
      (
        await testPrisma().ticket.findUniqueOrThrow({
          where: { id: ticket.id },
        })
      ).slaBreached
    ).toBe(true);
    const alerts = await testPrisma().notification.findMany({
      where: { type: "SLA_BREACH" },
    });
    expect(alerts.map((n) => n.userId).sort()).toEqual(
      [ids.manager, ids.support].sort()
    );
  });
});

describe("attachments", () => {
  it("stores files privately and hands out a short-lived link that works without a login", async () => {
    const ticket = await openTicket();
    const res = await as(token.support)
      .post(`/api/v1/support/tickets/${ticket.id}/messages`)
      .field("body", "Here is the photo")
      .attach("files", PNG, {
        filename: "../../photo.png",
        contentType: "image/png",
      })
      .attach("files", Buffer.from("serial: 12345"), {
        filename: "notes.txt",
        contentType: "text/plain",
      });
    expect(res.status).toBe(201);
    const files = res.body.data.messages.at(-1).attachments;
    expect(
      files.map((f: { fileName: string; mimeType: string }) => [
        f.fileName,
        f.mimeType,
      ])
    ).toEqual([
      ["photo.png", "image/png"], // path stripped from the name
      ["notes.txt", "text/plain"],
    ]);

    const link = await as(token.support).get(
      `/api/v1/support/attachments/${files[0].id}/link`
    );
    expect(link.body.data.expiresInSeconds).toBe(300);
    const download = await request(app).get(link.body.data.url); // no Authorization header
    expect(download.status).toBe(200);
    expect(download.headers["content-disposition"]).toBe(
      'attachment; filename="photo.png"'
    );
    expect(download.headers["content-security-policy"]).toBe("sandbox");

    // A tampered link is refused.
    const tampered = link.body.data.url.replace(
      /signature=[^&]+/,
      "signature=forged-signature-value"
    );
    expect((await request(app).get(tampered)).status).toBe(403);
  });

  it("rejects a disguised file and saves nothing from that message", async () => {
    const ticket = await openTicket();
    const exe = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00]);
    const res = await as(token.support)
      .post(`/api/v1/support/tickets/${ticket.id}/messages`)
      .field("body", "invoice")
      .attach("files", PNG, { filename: "ok.png", contentType: "image/png" })
      .attach("files", exe, {
        filename: "invoice.pdf",
        contentType: "application/pdf",
      });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("UNSUPPORTED_FILE_TYPE");
    expect(
      await testPrisma().ticketMessage.count({ where: { ticketId: ticket.id } })
    ).toBe(1); // only the original
    expect(await testPrisma().attachment.count()).toBe(0);
  });

  it("allows at most 3 files", async () => {
    const ticket = await openTicket();
    let req = as(token.support)
      .post(`/api/v1/support/tickets/${ticket.id}/messages`)
      .field("body", "many");
    for (let i = 0; i < 4; i++)
      req = req.attach("files", PNG, {
        filename: `${i}.png`,
        contentType: "image/png",
      });
    const res = await req;
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("TOO_MANY_FILES");
  });
});

describe("permissions", () => {
  it("VIEWER and WAREHOUSE can't see support; SUPPORT and MANAGER can", async () => {
    expect((await as(token.viewer).get("/api/v1/support/tickets")).status).toBe(
      403
    );
    expect(
      (await as(token.warehouse).get("/api/v1/support/tickets")).status
    ).toBe(403);
    expect(
      (await as(token.manager).get("/api/v1/support/tickets")).status
    ).toBe(200);
  });
});
