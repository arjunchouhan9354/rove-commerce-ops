import { currentUser } from "../../middleware/auth.js";
import { handle } from "../../middleware/validate.js";
import {
  categoryBody,
  categoryIdParams,
  updateCategoryBody,
} from "./categories.schemas.js";
import type { CategoriesService } from "./categories.service.js";

export function createCategoriesController(service: CategoriesService) {
  return {
    tree: handle({}, async (_input, _req, res) => {
      res.json({ data: await service.tree() });
    }),

    create: handle({ body: categoryBody }, async ({ body }, req, res) => {
      res
        .status(201)
        .json({ data: await service.create(currentUser(req), body) });
    }),

    update: handle(
      { params: categoryIdParams, body: updateCategoryBody },
      async ({ params, body }, req, res) => {
        res.json({
          data: await service.update(currentUser(req), params.id, body),
        });
      }
    ),
  };
}
