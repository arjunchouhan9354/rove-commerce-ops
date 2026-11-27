import { currentUser } from "../../middleware/auth.js";
import { handle } from "../../middleware/validate.js";
import {
  createTicketBody,
  fileQuery,
  idParams,
  listTicketsQuery,
  messageBody,
  updateTicketBody,
} from "./support.schemas.js";
import type { SupportService } from "./support.service.js";

export function createSupportController(service: SupportService) {
  return {
    list: handle({ query: listTicketsQuery }, async ({ query }, req, res) => {
      res.json(await service.list(currentUser(req), query));
    }),

    get: handle({ params: idParams }, async ({ params }, _req, res) => {
      res.json({ data: await service.get(params.id) });
    }),

    agents: handle({}, async (_input, _req, res) => {
      res.json({ data: await service.agents() });
    }),

    create: handle({ body: createTicketBody }, async ({ body }, req, res) => {
      res
        .status(201)
        .json({ data: await service.create(currentUser(req), body) });
    }),

    update: handle(
      { params: idParams, body: updateTicketBody },
      async ({ params, body }, req, res) => {
        res.json({
          data: await service.update(currentUser(req), params.id, body),
        });
      }
    ),

    addMessage: handle(
      { params: idParams, body: messageBody },
      async ({ params, body }, req, res) => {
        const files = (req.files as Express.Multer.File[] | undefined) ?? [];
        const ticket = await service.addMessage(
          currentUser(req),
          params.id,
          body,
          files
        );
        res.status(201).json({ data: ticket });
      }
    ),

    attachmentLink: handle(
      { params: idParams },
      async ({ params }, _req, res) => {
        res.json({ data: await service.attachmentLink(params.id) });
      }
    ),

    /** Opened directly by the browser through a signed link, so there's no Authorization header. */
    signedFile: handle(
      { params: idParams, query: fileQuery },
      async ({ params, query }, _req, res) => {
        const { attachment, buffer } = await service.signedFile(
          params.id,
          query.expires,
          query.signature
        );
        const safeName = attachment.fileName.replace(/["\\]/g, "");
        res.setHeader("Content-Type", attachment.mimeType);
        // Always download, never render: an uploaded file must not run as a page on our domain.
        res.setHeader(
          "Content-Disposition",
          `attachment; filename="${safeName}"`
        );
        res.setHeader("Content-Security-Policy", "sandbox");
        res.setHeader("Cache-Control", "private, no-store");
        res.send(buffer);
      }
    ),
  };
}
