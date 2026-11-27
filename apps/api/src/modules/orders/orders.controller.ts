import { currentUser } from "../../middleware/auth.js";
import { handle } from "../../middleware/validate.js";
import {
  changeStatusBody,
  createOrderBody,
  listOrdersQuery,
  orderIdParams,
} from "./orders.schemas.js";
import type { OrdersService } from "./orders.service.js";

export function createOrdersController(service: OrdersService) {
  return {
    list: handle({ query: listOrdersQuery }, async ({ query }, _req, res) => {
      res.json(await service.list(query));
    }),

    get: handle({ params: orderIdParams }, async ({ params }, req, res) => {
      res.json({ data: await service.get(params.id, currentUser(req)) });
    }),

    create: handle({ body: createOrderBody }, async ({ body }, req, res) => {
      res
        .status(201)
        .json({ data: await service.create(currentUser(req), body) });
    }),

    changeStatus: handle(
      { params: orderIdParams, body: changeStatusBody },
      async ({ params, body }, req, res) => {
        res.json({
          data: await service.changeStatus(currentUser(req), params.id, body),
        });
      }
    ),
  };
}
