import { expect, request, type Page } from "@playwright/test";
import { E2E } from "../e2e-env.js";

export type Role = "admin" | "manager" | "warehouse" | "support" | "viewer";

/** Logs in through the real login form as one of the seeded demo users. */
export async function loginAs(page: Page, role: Role) {
  await page.goto("/login");
  await fillLogin(page, `${role}@demo.rove.dev`, E2E.password);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

/**
 * Fills the login form, retrying until the button enables: text typed before React has
 * loaded doesn't reach its state, so the button would stay disabled.
 */
export async function fillLogin(page: Page, email: string, password: string) {
  await expect(async () => {
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await expect(page.getByRole("button", { name: "Log in" })).toBeEnabled({
      timeout: 1_000,
    });
  }).toPass();
}

/**
 * Talks to the API directly, for test SETUP only (making an order to work on, reading a number
 * to compare with). What a test checks always happens through the browser.
 */
export async function apiAs(role: Role) {
  const ctx = await request.newContext({ baseURL: `${E2E.apiUrl}/api/v1/` });
  const login = await ctx.post("auth/login", {
    data: { email: `${role}@demo.rove.dev`, password: E2E.password },
  });
  expect(login.ok(), `login as ${role} → ${login.status()}`).toBeTruthy();
  const token = (await login.json()).data.accessToken as string;
  const headers = { Authorization: `Bearer ${token}` };
  return {
    async get<T>(url: string): Promise<T> {
      const res = await ctx.get(url, { headers });
      expect(res.ok(), `GET ${url} → ${res.status()}`).toBeTruthy();
      return (await res.json()) as T;
    },
    async post<T>(url: string, data: unknown): Promise<T> {
      const res = await ctx.post(url, { headers, data });
      expect(res.ok(), `POST ${url} → ${res.status()}`).toBeTruthy();
      return (await res.json()) as T;
    },
    dispose: () => ctx.dispose(),
  };
}
