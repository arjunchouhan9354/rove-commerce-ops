import { currentUser } from "../../middleware/auth.js";
import { handle } from "../../middleware/validate.js";
import {
  createProductBody,
  listProductsQuery,
  mediaParams,
  productIdParams,
  reorderMediaBody,
  searchVariantsQuery,
  updateProductBody,
  updateVariantBody,
  variantBody,
  variantParams,
} from "./products.schemas.js";
import type { ProductsService } from "./products.service.js";

export function createProductsController(service: ProductsService) {
  return {
    list: handle({ query: listProductsQuery }, async ({ query }, _req, res) => {
      res.json(await service.list(query));
    }),

    searchVariants: handle(
      { query: searchVariantsQuery },
      async ({ query }, _req, res) => {
        res.json({
          data: await service.searchVariants(query.q, query.activeOnly),
        });
      }
    ),

    get: handle({ params: productIdParams }, async ({ params }, _req, res) => {
      res.json({ data: await service.get(params.id) });
    }),

    create: handle({ body: createProductBody }, async ({ body }, req, res) => {
      res
        .status(201)
        .json({ data: await service.create(currentUser(req), body) });
    }),

    update: handle(
      { params: productIdParams, body: updateProductBody },
      async ({ params, body }, req, res) => {
        res.json({
          data: await service.update(currentUser(req), params.id, body),
        });
      }
    ),

    addVariant: handle(
      { params: productIdParams, body: variantBody },
      async ({ params, body }, req, res) => {
        const variant = await service.addVariant(
          currentUser(req),
          params.id,
          body
        );
        res.status(201).json({ data: variant });
      }
    ),

    updateVariant: handle(
      { params: variantParams, body: updateVariantBody },
      async ({ params, body }, req, res) => {
        const variant = await service.updateVariant(
          currentUser(req),
          params.id,
          params.variantId,
          body
        );
        res.json({ data: variant });
      }
    ),

    deleteVariant: handle(
      { params: variantParams },
      async ({ params }, req, res) => {
        await service.deleteVariant(
          currentUser(req),
          params.id,
          params.variantId
        );
        res.status(204).end();
      }
    ),

    addImage: handle(
      { params: productIdParams },
      async ({ params }, req, res) => {
        // singleFileUpload() (in the routes) has already checked that a file is there.
        const media = await service.addImage(
          currentUser(req),
          params.id,
          req.file!
        );
        res.status(201).json({ data: media });
      }
    ),

    deleteImage: handle(
      { params: mediaParams },
      async ({ params }, req, res) => {
        await service.deleteImage(currentUser(req), params.id, params.mediaId);
        res.status(204).end();
      }
    ),

    reorderImages: handle(
      { params: productIdParams, body: reorderMediaBody },
      async ({ params, body }, _req, res) => {
        await service.reorderImages(params.id, body.mediaIds);
        res.status(204).end();
      }
    ),
  };
}
