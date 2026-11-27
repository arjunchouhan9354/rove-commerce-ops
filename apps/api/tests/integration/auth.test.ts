import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import {
  buildTestApp,
  createUser,
  login,
  readRefreshCookie,
  resetDatabase,
  testPrisma,
} from "../helpers/testApp.js";

const app = buildTestApp();

beforeEach(async () => {
  await resetDatabase();
});

const refresh = (cookie: string) =>
  request(app).post("/api/v1/auth/refresh").set("Cookie", cookie);

describe("login", () => {
  it("returns an access token, the permissions and an httpOnly refresh cookie", async () => {
    await createUser("MANAGER", { email: "priya@test.dev" });
    const { res, accessToken } = await login(app, "PRIYA@test.dev"); // email is case-insensitive

    expect(res.status).toBe(200);
    expect(accessToken).toBeTruthy();
    expect(res.body.data.user).toMatchObject({
      email: "priya@test.dev",
      role: "MANAGER",
    });
    expect(res.body.data.user.passwordHash).toBeUndefined();
    expect(res.body.data.permissions).toContain("orders:manage");
    expect(res.body.data.refreshToken).toBeUndefined(); // only in the cookie

    const cookie = String(res.headers["set-cookie"]);
    expect(cookie).toMatch(/rove_rt=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Path=\/api\/v1\/auth/);
    expect(cookie).toMatch(/SameSite=Lax/i);
  });

  it("gives the same answer for a wrong password and an unknown email", async () => {
    await createUser("MANAGER", { email: "priya@test.dev" });
    const wrongPassword = await login(app, "priya@test.dev", "Nope@12345");
    const unknownEmail = await login(app, "nobody@test.dev");

    expect(wrongPassword.res.status).toBe(401);
    expect(unknownEmail.res.status).toBe(401);
    expect(wrongPassword.res.body).toEqual(unknownEmail.res.body);
  });

  it("blocks deactivated users", async () => {
    await createUser("SUPPORT", { email: "old@test.dev", isActive: false });
    const { res } = await login(app, "old@test.dev");
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("ACCOUNT_DISABLED");
  });

  it("validates the body", async () => {
    const res = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: "not-an-email" });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    const fields = res.body.error.details.map(
      (d: { field: string }) => d.field
    );
    expect(fields).toEqual(expect.arrayContaining(["email", "password"]));
  });

  it("rate-limits failed attempts per IP + email, without counting successful logins", async () => {
    const limited = buildTestApp({ LOGIN_RATE_LIMIT: 3 });
    await createUser("VIEWER", { email: "kenji@test.dev" });

    for (let i = 0; i < 5; i++)
      expect((await login(limited, "kenji@test.dev")).res.status).toBe(200);
    for (let i = 0; i < 3; i++) {
      expect(
        (await login(limited, "kenji@test.dev", "Wrong@12345")).res.status
      ).toBe(401);
    }
    const blocked = await login(limited, "kenji@test.dev", "Wrong@12345");
    expect(blocked.res.status).toBe(429);
    expect(blocked.res.body.error.code).toBe("TOO_MANY_LOGIN_ATTEMPTS");
  });
});

describe("access token", () => {
  it("is required for /me, and /me returns the user", async () => {
    await createUser("WAREHOUSE", { email: "diego@test.dev" });
    const { accessToken } = await login(app, "diego@test.dev");

    expect((await request(app).get("/api/v1/auth/me")).status).toBe(401);
    expect(
      (
        await request(app)
          .get("/api/v1/auth/me")
          .set("Authorization", "Bearer garbage")
      ).status
    ).toBe(401);

    const me = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${accessToken}`);
    expect(me.status).toBe(200);
    expect(me.body.data.user.email).toBe("diego@test.dev");
    expect(me.body.data.permissions).toContain("orders:fulfil");
  });
});

describe("refresh token rotation", () => {
  it("gives a new access token and a NEW refresh cookie each time", async () => {
    await createUser("ADMIN", { email: "alex@test.dev" });
    const { refreshCookie } = await login(app, "alex@test.dev");

    const res = await refresh(refreshCookie);
    expect(res.status).toBe(200);
    expect(res.body.data.accessToken).toBeTruthy();
    const newCookie = readRefreshCookie(res.headers["set-cookie"]);
    expect(newCookie).toBeTruthy();
    expect(newCookie).not.toBe(refreshCookie);

    // The new one works.
    expect((await refresh(newCookie)).status).toBe(200);
  });

  it("ends the whole session when an old refresh token is reused (possible theft)", async () => {
    const user = await createUser("ADMIN", { email: "alex@test.dev" });
    const { refreshCookie: oldCookie } = await login(app, "alex@test.dev");
    const rotated = await refresh(oldCookie);
    const newCookie = readRefreshCookie(rotated.headers["set-cookie"]);

    // Move the rotation outside the 10-second "two tabs" grace window.
    await testPrisma().session.updateMany({
      data: { rotatedAt: new Date(Date.now() - 60_000) },
    });

    const replay = await refresh(oldCookie);
    expect(replay.status).toBe(401);
    expect(replay.body.error.code).toBe("REFRESH_TOKEN_REUSED");

    // Even the legitimate newest token is dead now: the attacker and the user are both logged out.
    expect((await refresh(newCookie)).status).toBe(401);

    const audit = await testPrisma().auditLog.findFirst({
      where: { action: "auth.refresh_token_reused", entityId: user.id },
    });
    expect(audit).not.toBeNull();
  });

  it("treats a just-replaced token as a two-tab race (409, retry), not as theft", async () => {
    await createUser("ADMIN", { email: "alex@test.dev" });
    const { refreshCookie: oldCookie } = await login(app, "alex@test.dev");
    const rotated = await refresh(oldCookie);
    const newCookie = readRefreshCookie(rotated.headers["set-cookie"]);

    const slowTab = await refresh(oldCookie);
    expect(slowTab.status).toBe(409);
    expect(slowTab.body.error.code).toBe("REFRESH_IN_PROGRESS");

    // The session is still alive.
    expect((await refresh(newCookie)).status).toBe(200);
  });

  it("rejects a missing or malformed cookie", async () => {
    expect((await request(app).post("/api/v1/auth/refresh")).status).toBe(401);
    expect((await refresh("rove_rt=nonsense")).status).toBe(401);
  });
});

describe("logout and sessions", () => {
  it("logout ends the session, so its refresh token stops working", async () => {
    await createUser("SUPPORT", { email: "emma@test.dev" });
    const { refreshCookie } = await login(app, "emma@test.dev");

    const res = await request(app)
      .post("/api/v1/auth/logout")
      .set("Cookie", refreshCookie);
    expect(res.status).toBe(204);
    expect(String(res.headers["set-cookie"])).toMatch(/rove_rt=;/); // cookie cleared
    expect((await refresh(refreshCookie)).status).toBe(401);
  });

  it("lists my sessions, marks the current one, and can end another device", async () => {
    await createUser("MANAGER", { email: "priya@test.dev" });
    const laptop = await login(app, "priya@test.dev");
    const phone = await login(app, "priya@test.dev");

    const list = await request(app)
      .get("/api/v1/auth/sessions")
      .set("Authorization", `Bearer ${laptop.accessToken}`);
    expect(list.status).toBe(200);
    expect(list.body.data).toHaveLength(2);
    const phoneSession = list.body.data.find(
      (s: { isCurrent: boolean }) => !s.isCurrent
    );

    const revoke = await request(app)
      .delete(`/api/v1/auth/sessions/${phoneSession.id}`)
      .set("Authorization", `Bearer ${laptop.accessToken}`);
    expect(revoke.status).toBe(204);
    expect((await refresh(phone.refreshCookie)).status).toBe(401);
    expect((await refresh(laptop.refreshCookie)).status).toBe(200);
  });

  it("can't end someone else's session", async () => {
    await createUser("MANAGER", { email: "priya@test.dev" });
    await createUser("SUPPORT", { email: "emma@test.dev" });
    const priya = await login(app, "priya@test.dev");
    await login(app, "emma@test.dev");
    const emmaSession = await testPrisma().session.findFirstOrThrow({
      where: { user: { email: "emma@test.dev" } },
    });

    const res = await request(app)
      .delete(`/api/v1/auth/sessions/${emmaSession.id}`)
      .set("Authorization", `Bearer ${priya.accessToken}`);
    expect(res.status).toBe(404);
  });

  it("logout-all ends every session of the user", async () => {
    await createUser("MANAGER", { email: "priya@test.dev" });
    const one = await login(app, "priya@test.dev");
    const two = await login(app, "priya@test.dev");

    const res = await request(app)
      .post("/api/v1/auth/logout-all")
      .set("Authorization", `Bearer ${one.accessToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data.revokedSessions).toBe(2);
    expect((await refresh(one.refreshCookie)).status).toBe(401);
    expect((await refresh(two.refreshCookie)).status).toBe(401);
  });
});
