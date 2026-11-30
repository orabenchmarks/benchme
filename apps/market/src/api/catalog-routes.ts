import { listShape, paginate } from "@benchme/site-kit";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { CatalogRepo } from "../db/catalog-repo.js";
import { answered, found, parsed } from "./http.js";
import { searchSchema, toSearch } from "./inputs.js";

const page = () => z.object(listShape());
const variantsQuery = () => z.object({ productId: z.string().optional(), ...listShape() });

/**
 * The catalogue and the help pages over REST, under /api/v1: open to anyone in the workspace, signed in or not.
 *
 * - `GET /store`: the store's name, contact and collections
 * - `GET /products` (the search's filters, `limit`, `cursor`), `GET /products/:id` (an id or a slug)
 * - `GET /products/:id/reviews`
 * - `GET /variants?productId=`, `GET /variants/:id`: stock per variant
 * - `GET /policies`, `GET /policies/:topic`
 */
export function registerCatalogRoutes(app: FastifyInstance, d: { catalog: CatalogRepo }): void {
  app.get("/api/v1/store", (req, reply) => answered(reply, async () => found(await d.catalog.store(req.workspaceId), "store")));
  app.get("/api/v1/products", (req, reply) =>
    answered(reply, async () => {
      const q = parsed(searchSchema(), req.query);
      return paginate(await d.catalog.searchProducts(req.workspaceId, toSearch(q)), q);
    }),
  );
  app.get<{ Params: { id: string } }>("/api/v1/products/:id", (req, reply) => answered(reply, async () => found(await d.catalog.getProduct(req.workspaceId, req.params.id), `product ${req.params.id}`)));
  app.get<{ Params: { id: string } }>("/api/v1/products/:id/reviews", (req, reply) =>
    answered(reply, async () => {
      const { reviews, ...summary } = found(await d.catalog.listReviews(req.workspaceId, req.params.id), `product ${req.params.id}`);
      return { ...summary, ...paginate(reviews, parsed(page(), req.query)) };
    }),
  );
  app.get("/api/v1/variants", (req, reply) =>
    answered(reply, async () => {
      const q = parsed(variantsQuery(), req.query);
      return paginate(await d.catalog.listVariants(req.workspaceId, q.productId), q);
    }),
  );
  app.get<{ Params: { id: string } }>("/api/v1/variants/:id", (req, reply) => answered(reply, async () => found(await d.catalog.getVariant(req.workspaceId, req.params.id), `variant ${req.params.id}`)));
  app.get("/api/v1/policies", (req, reply) => answered(reply, async () => paginate(await d.catalog.listPolicies(req.workspaceId), parsed(page(), req.query))));
  app.get<{ Params: { topic: string } }>("/api/v1/policies/:topic", (req, reply) => answered(reply, async () => found(await d.catalog.getPolicy(req.workspaceId, req.params.topic), `help page ${req.params.topic}`)));
}
