import { currentUser } from "../../middleware/auth.js";
import { handle } from "../../middleware/validate.js";
import {
  createListingBody,
  idParams,
  listListingsQuery,
  runsQuery,
  updateListingBody,
} from "./marketplaces.schemas.js";
import type { MarketplacesService } from "./marketplaces.service.js";

export function createMarketplacesController(service: MarketplacesService) {
  return {
    overview: handle({}, async (_input, _req, res) => {
      res.json({ data: await service.overview() });
    }),

    listListings: handle(
      { query: listListingsQuery },
      async ({ query }, _req, res) => {
        res.json(await service.listListings(query));
      }
    ),

    createListing: handle(
      { body: createListingBody },
      async ({ body }, req, res) => {
        res
          .status(201)
          .json({ data: await service.createListing(currentUser(req), body) });
      }
    ),

    updateListing: handle(
      { params: idParams, body: updateListingBody },
      async ({ params, body }, req, res) => {
        res.json({
          data: await service.updateListing(currentUser(req), params.id, body),
        });
      }
    ),

    // The work happens in the background, so these answer 202 Accepted straight away.
    syncListing: handle({ params: idParams }, async ({ params }, _req, res) => {
      await service.syncListing(params.id);
      res.status(202).json({ data: { queued: true } });
    }),

    syncMarketplace: handle(
      { params: idParams },
      async ({ params }, _req, res) => {
        res
          .status(202)
          .json({ data: await service.syncMarketplace(params.id) });
      }
    ),

    importOrders: handle(
      { params: idParams },
      async ({ params }, _req, res) => {
        await service.importOrders(params.id);
        res.status(202).json({ data: { queued: true } });
      }
    ),

    runs: handle({ query: runsQuery }, async ({ query }, _req, res) => {
      res.json({ data: await service.runs(query) });
    }),
  };
}
