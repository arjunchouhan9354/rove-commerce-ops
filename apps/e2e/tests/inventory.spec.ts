import { expect, test } from "@playwright/test";
import { apiAs, loginAs } from "./helpers.js";

interface VariantStock {
  data: { levels: { warehouseCode: string; onHand: number }[] };
}

test("a warehouse user receives stock and the count goes up", async ({
  page,
}) => {
  const api = await apiAs("admin");
  const stock = await api.get<{
    data: { variantId: string; warehouseCode: string }[];
  }>("inventory?pageSize=1");
  const { variantId, warehouseCode } = stock.data[0]!;
  const onHand = async () =>
    (
      await api.get<VariantStock>(`inventory/variants/${variantId}`)
    ).data.levels.find((l) => l.warehouseCode === warehouseCode)!.onHand;
  const before = await onHand();

  await loginAs(page, "warehouse");
  await page.goto(`/inventory/${variantId}`);
  await page
    .getByRole("button", { name: `Adjust at ${warehouseCode}` })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Reason").selectOption("RECEIVED");
  await dialog.getByLabel("Units to add").fill("5");
  await expect(
    dialog.getByText(`On hand will be ${before + 5}.`)
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Save adjustment" }).click();

  await expect(page.getByText(/Stock updated for .* at /)).toBeVisible();
  await expect(dialog).toBeHidden();
  expect(await onHand()).toBe(before + 5);
  await api.dispose();
});
