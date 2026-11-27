import { Router } from "express";
import { requirePermission } from "../../middleware/auth.js";
import { multiFileUpload } from "../../middleware/upload.js";
import type { ModuleDeps } from "../moduleDeps.js";
import { createSupportController } from "./support.controller.js";
import { createSupportService } from "./support.service.js";

export const MAX_ATTACHMENTS = 3;

/** Mounted at /api/v1/support */
export function supportRoutes({
  prisma,
  storage,
  env,
  events,
  requireAuth,
}: ModuleDeps): Router {
  const controller = createSupportController(
    createSupportService({
      prisma,
      storage,
      signingSecret: env.JWT_ACCESS_SECRET,
      events,
    })
  );
  const read = requirePermission("support:read");
  const write = requirePermission("support:write");
  const router = Router();

  // The signed file link works WITHOUT a login: the signature is the proof of permission,
  // and it was only issued to someone who passed the checks below.
  router.get("/attachments/:id/file", controller.signedFile);

  router.use(requireAuth);
  router.get("/tickets", read, controller.list);
  router.post("/tickets", write, controller.create);
  router.get("/agents", read, controller.agents);
  router.get("/tickets/:id", read, controller.get);
  router.patch("/tickets/:id", write, controller.update);
  // Permission first, then the upload is read: unauthorised users can't send files at all.
  router.post(
    "/tickets/:id/messages",
    write,
    multiFileUpload(MAX_ATTACHMENTS),
    controller.addMessage
  );
  router.get("/attachments/:id/link", read, controller.attachmentLink);

  return router;
}
