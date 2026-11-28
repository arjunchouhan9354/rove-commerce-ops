import { expect, test } from "@playwright/test";
import { loginAs } from "./helpers.js";

test("a manager creates a product with a variant", async ({ page }) => {
  const sku = `E2E-${Date.now()}`;
  await loginAs(page, "manager");
  await page.goto("/products");
  await page.getByRole("link", { name: "New product" }).click();

  await page.getByLabel("Name", { exact: true }).fill("E2E Test Dash Cam");
  await page.getByLabel("Brand").fill("Drivelens");
  await page.getByLabel("Variant name", { exact: true }).fill("Camera only");
  await page.getByLabel("SKU", { exact: true }).fill(sku);
  await page.getByLabel("Price ($)", { exact: true }).fill("129.99");
  await page.getByRole("button", { name: "Create product" }).click();

  // Lands on the new product's page, which lists the variant.
  await expect(page).toHaveURL(/\/products\/[0-9a-f-]{36}$/);
  await expect(
    page.getByRole("heading", { name: "E2E Test Dash Cam" })
  ).toBeVisible();
  await expect(page.getByText(sku)).toBeVisible();
  await expect(page.getByText("$129.99").first()).toBeVisible();
});
