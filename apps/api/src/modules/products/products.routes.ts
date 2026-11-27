import { Router } from "express";
import { requirePermission } from "../../middleware/auth.js";
import { singleFileUpload } from "../../middleware/upload.js";
import type { ModuleDeps } from "../moduleDeps.js";
import { createProductsController } from "./products.controller.js";
import { createProductsService } from "./products.service.js";

/** Mounted at /api/v1/products */
export function productsRoutes({
  prisma,
  storage,
  requireAuth,
}: ModuleDeps): Router {
  const controller = createProductsController(
    createProductsService({ prisma, storage })
  );
  const read = requirePermission("products:read");
  const write = requirePermission("products:write");
  const router = Router();

  router.use(requireAuth);

  router.get("/", read, controller.list);
  router.post("/", write, controller.create);
  // Before "/:id", otherwise Express would treat "variants" as a product id.
  router.get("/variants/search", read, controller.searchVariants);
  router.get("/:id", read, controller.get);
  router.patch("/:id", write, controller.update);

  router.post("/:id/variants", write, controller.addVariant);
  router.patch("/:id/variants/:variantId", write, controller.updateVariant);
  router.delete("/:id/variants/:variantId", write, controller.deleteVariant);

  // The permission check runs BEFORE the upload is read, so unauthorised users can't send files.
  router.post("/:id/media", write, singleFileUpload(), controller.addImage);
  router.put("/:id/media/order", write, controller.reorderImages);
  router.delete("/:id/media/:mediaId", write, controller.deleteImage);

  return router;
}
