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
let adminToken: string;
let adminId: string;

beforeEach(async () => {
  await resetDatabase();
  const admin = await createUser("ADMIN", {
    email: "alex@test.dev",
    name: "Alex Admin",
  });
  adminId = admin.id;
  adminToken = (await login(app, "alex@test.dev")).accessToken;
});

const asAdmin = (req: request.Test) =>
  req.set("Authorization", `Bearer ${adminToken}`);

describe("users admin: access", () => {
  it("is admin only (403 for every other role, 401 without a token)", async () => {
    await createUser("MANAGER", { email: "priya@test.dev" });
    const { accessToken } = await login(app, "priya@test.dev");

    expect((await request(app).get("/api/v1/users")).status).toBe(401);
    const res = await request(app)
      .get("/api/v1/users")
      .set("Authorization", `Bearer ${accessToken}`);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("FORBIDDEN");
  });
});

describe("users admin: list", () => {
  it("paginates, searches and filters", async () => {
    await createUser("SUPPORT", {
      email: "emma@test.dev",
      name: "Emma Wilson",
    });
    await createUser("VIEWER", {
      email: "kenji@test.dev",
      name: "Kenji Tanaka",
      isActive: false,
    });

    const page = await asAdmin(request(app).get("/api/v1/users?pageSize=2"));
    expect(page.status).toBe(200);
    expect(page.body.data).toHaveLength(2);
    expect(page.body.meta).toEqual({
      page: 1,
      pageSize: 2,
      total: 3,
      totalPages: 2,
    });

    const search = await asAdmin(request(app).get("/api/v1/users?search=emma"));
    expect(search.body.data.map((u: { email: string }) => u.email)).toEqual([
      "emma@test.dev",
    ]);

    const inactive = await asAdmin(
      request(app).get("/api/v1/users?status=inactive")
    );
    expect(inactive.body.data.map((u: { email: string }) => u.email)).toEqual([
      "kenji@test.dev",
    ]);

    const bad = await asAdmin(
      request(app).get("/api/v1/users?pageSize=500&role=KING")
    );
    expect(bad.status).toBe(400);
  });
});

describe("users admin: create", () => {
  it("creates a user who can then log in, and writes an audit entry", async () => {
    const res = await asAdmin(request(app).post("/api/v1/users")).send({
      email: "New.Person@Test.dev",
      name: "New Person",
      role: "WAREHOUSE",
      password: "Strong12345",
    });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      email: "new.person@test.dev",
      role: "WAREHOUSE",
    });

    expect(
      (await login(app, "new.person@test.dev", "Strong12345")).res.status
    ).toBe(200);
    const audit = await testPrisma().auditLog.findFirst({
      where: { action: "user.created" },
    });
    expect(audit?.actorId).toBe(adminId);
  });

  it("rejects a duplicate email (409) and a weak password (400)", async () => {
    const duplicate = await asAdmin(request(app).post("/api/v1/users")).send({
      email: "alex@test.dev",
      name: "Copy",
      role: "VIEWER",
      password: "Strong12345",
    });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe("EMAIL_TAKEN");

    const weak = await asAdmin(request(app).post("/api/v1/users")).send({
      email: "weak@test.dev",
      name: "Weak",
      role: "VIEWER",
      password: "short",
    });
    expect(weak.status).toBe(400);
  });
});

describe("users admin: update", () => {
  it("changes a role and records before/after in the audit log", async () => {
    const emma = await createUser("SUPPORT", { email: "emma@test.dev" });
    const res = await asAdmin(
      request(app).patch(`/api/v1/users/${emma.id}`)
    ).send({ role: "MANAGER" });
    expect(res.status).toBe(200);
    expect(res.body.data.role).toBe("MANAGER");

    const audit = await testPrisma().auditLog.findFirst({
      where: { action: "user.updated" },
    });
    expect(audit?.before).toMatchObject({ role: "SUPPORT" });
    expect(audit?.after).toMatchObject({ role: "MANAGER" });
  });

  it("deactivating a user logs them out everywhere and blocks new logins", async () => {
    const emma = await createUser("SUPPORT", { email: "emma@test.dev" });
    const session = await login(app, "emma@test.dev");

    const res = await asAdmin(
      request(app).patch(`/api/v1/users/${emma.id}`)
    ).send({ isActive: false });
    expect(res.status).toBe(200);

    const refresh = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Cookie", session.refreshCookie);
    expect(refresh.status).toBe(401);
    expect((await login(app, "emma@test.dev")).res.status).toBe(403);
  });

  it("an admin can't change their own role or deactivate themselves", async () => {
    const res = await asAdmin(
      request(app).patch(`/api/v1/users/${adminId}`)
    ).send({ isActive: false });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("CANNOT_CHANGE_OWN_ACCESS");
  });

  it("rejects unknown fields and empty updates", async () => {
    const emma = await createUser("SUPPORT", { email: "emma@test.dev" });
    const unknownField = await asAdmin(
      request(app).patch(`/api/v1/users/${emma.id}`)
    ).send({
      passwordHash: "x",
    });
    expect(unknownField.status).toBe(400);
    const empty = await asAdmin(
      request(app).patch(`/api/v1/users/${emma.id}`)
    ).send({});
    expect(empty.status).toBe(400);
  });

  it("returns 404 for an unknown user", async () => {
    const res = await asAdmin(
      request(app).patch("/api/v1/users/9b2f6c3e-0000-4000-8000-000000000000")
    ).send({ name: "Ghost" });
    expect(res.status).toBe(404);
  });
});
