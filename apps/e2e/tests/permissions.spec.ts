import { expect, test } from "@playwright/test";
import { apiAs, loginAs } from "./helpers.js";

test("a viewer can look but sees no edit buttons", async ({ page }) => {
  const api = await apiAs("admin");
  const product = (
    await api.get<{ data: { id: string }[] }>("products?pageSize=1")
  ).data[0]!;
  const order = (await api.get<{ data: { id: string }[] }>("orders?pageSize=1"))
    .data[0]!;
  await api.dispose();

  await loginAs(page, "viewer");

  await page.goto("/products");
  await expect(page.getByRole("heading", { name: "Products" })).toBeVisible();
  await expect(page.getByRole("link", { name: "New product" })).toHaveCount(0);

  await page.goto(`/products/${product.id}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit" })).toHaveCount(0);

  await page.goto(`/orders/${order.id}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  for (const action of [
    "Confirm order",
    "Mark packed",
    "Mark shipped",
    "Cancel order",
  ]) {
    await expect(page.getByRole("button", { name: action })).toHaveCount(0);
  }

  // A page the role can't use says so (and isn't in the menu) instead of failing.
  await page.goto("/settings/users");
  await expect(page.getByText("Not available for your role")).toBeVisible();
  await expect(page.getByRole("link", { name: "Users" })).toHaveCount(0);
});
