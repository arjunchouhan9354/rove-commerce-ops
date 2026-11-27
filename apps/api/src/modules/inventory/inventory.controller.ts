import { currentUser } from "../../middleware/auth.js";
import { handle } from "../../middleware/validate.js";
import {
  adjustBody,
  listStockQuery,
  movementsQuery,
  summaryQuery,
  thresholdBody,
  transferBody,
  variantIdParams,
} from "./inventory.schemas.js";
import type { InventoryService } from "./inventory.service.js";

export function createInventoryController(service: InventoryService) {
  return {
    warehouses: handle({}, async (_input, _req, res) => {
      res.json({ data: await service.warehouses() });
    }),

    list: handle({ query: listStockQuery }, async ({ query }, _req, res) => {
      res.json(await service.list(query));
    }),

    summary: handle({ query: summaryQuery }, async ({ query }, _req, res) => {
      res.json({ data: await service.summary(query.warehouseId) });
    }),

    variantStock: handle(
      { params: variantIdParams },
      async ({ params }, _req, res) => {
        res.json({ data: await service.variantStock(params.variantId) });
      }
    ),

    movements: handle(
      { query: movementsQuery },
      async ({ query }, _req, res) => {
        res.json(await service.movements(query));
      }
    ),

    adjust: handle({ body: adjustBody }, async ({ body }, req, res) => {
      res.json({ data: await service.adjust(currentUser(req), body) });
    }),

    transfer: handle({ body: transferBody }, async ({ body }, req, res) => {
      res.json({ data: await service.transfer(currentUser(req), body) });
    }),

    setThreshold: handle(
      { body: thresholdBody },
      async ({ body }, req, res) => {
        res.json({ data: await service.setThreshold(currentUser(req), body) });
      }
    ),
  };
}
