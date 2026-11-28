import { expect, test } from "@playwright/test";
import { fillLogin, loginAs } from "./helpers.js";

test("logging in lands on the dashboard with live numbers", async ({
  page,
}) => {
  await loginAs(page, "admin");
  await expect(
    page.getByRole("heading", { name: /Welcome, Alex/ })
  ).toBeVisible();
  // (The chart's screen-reader table has the same caption, so match the card title.)
  await expect(
    page.locator("[data-slot=card-title]", { hasText: "Revenue per day" })
  ).toBeVisible();
  await expect(
    page.getByRole("status").filter({ hasText: "Live" })
  ).toBeVisible();
});

test("a wrong password shows an error and stays on the login page", async ({
  page,
}) => {
  await page.goto("/login");
  await fillLogin(page, "admin@demo.rove.dev", "not-the-password");
  await page.getByRole("button", { name: "Log in" }).click();
  // (Next.js keeps its own empty role="alert" for route announcements, so match the text.)
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "Email or password is incorrect" })
  ).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});

test("logged-out visitors are sent to the login page", async ({ page }) => {
  await page.goto("/orders");
  await expect(page).toHaveURL(/\/login/);
});
