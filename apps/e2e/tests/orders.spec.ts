import { expect, test } from "@playwright/test";
import { apiAs, loginAs } from "./helpers.js";

interface StockRow {
  variantId: string;
  warehouseId: string;
  available: number;
}

test("a new order is confirmed, packed and shipped", async ({ page }) => {
  // Setup: a fresh PENDING order for one unit of something in stock.
  const api = await apiAs("admin");
  const stock = await api.get<{ data: StockRow[] }>("inventory?pageSize=50");
  const row = stock.data.find((r) => r.available >= 5)!;
  const customers = await api.get<{ data: { id: string }[] }>(
    "customers?pageSize=1"
  );
  const created = await api.post<{
    data: { id: string; orderNumber: string };
  }>("orders", {
    customerId: customers.data[0]!.id,
    warehouseId: row.warehouseId,
    items: [{ variantId: row.variantId, quantity: 1 }],
    shippingCents: 0,
  });
  await api.dispose();
  const { id, orderNumber } = created.data;

  await loginAs(page, "manager");
  await page.goto(`/orders/${id}`);
  await expect(page.getByRole("heading", { name: orderNumber })).toBeVisible();

  // Each step opens a confirm dialog; a toast then names the new status.
  async function step(action: string, status: string) {
    await page.getByRole("button", { name: action }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: action })
      .click();
    await expect(
      page.getByText(`${orderNumber} is now ${status}`)
    ).toBeVisible();
  }
  await step("Confirm order", "confirmed");
  await step("Mark packed", "packed");

  await page.getByRole("button", { name: "Mark shipped" }).click();
  await page
    .getByLabel("Tracking number (optional)")
    .fill("1Z999AA10123456784");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Mark shipped" })
    .click();
  await expect(page.getByText(`${orderNumber} is now shipped`)).toBeVisible();
  await expect(page.getByText("1Z999AA10123456784")).toBeVisible();
  // A shipped order can only be delivered now: cancelling is no longer offered.
  await expect(page.getByRole("button", { name: "Cancel order" })).toHaveCount(
    0
  );
});
