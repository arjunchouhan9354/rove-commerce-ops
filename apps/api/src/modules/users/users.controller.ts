import { currentUser } from "../../middleware/auth.js";
import { handle } from "../../middleware/validate.js";
import {
  createUserBody,
  listUsersQuery,
  updateUserBody,
  userIdParams,
} from "./users.schemas.js";
import type { UsersService } from "./users.service.js";

export function createUsersController(service: UsersService) {
  return {
    list: handle({ query: listUsersQuery }, async ({ query }, _req, res) => {
      res.json(await service.list(query));
    }),

    create: handle({ body: createUserBody }, async ({ body }, req, res) => {
      const user = await service.create(currentUser(req), body);
      res.status(201).json({ data: user });
    }),

    update: handle(
      { params: userIdParams, body: updateUserBody },
      async ({ params, body }, req, res) => {
        res.json({
          data: await service.update(currentUser(req), params.id, body),
        });
      }
    ),
  };
}
