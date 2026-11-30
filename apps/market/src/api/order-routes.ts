import { chargeWith, ownerOf, paginate, signedIn, writerOf, type CallerScope } from "@benchme/site-kit";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { AfterSalesRepo } from "../db/after-sales-repo.js";
import type { OrdersRepo } from "../db/orders-repo.js";
import { answered, found, parsed, type Owned } from "./http.js";
import { applyChangeSchema, changeSchema, claimSchema, orderStatus, owned, returnSchema } from "./inputs.js";

export type OrderRoutesDeps = { orders: OrdersRepo; afterSales: AfterSalesRepo; callers: CallerScope };

const ordersQuery = () => owned().extend({ status: orderStatus() });
const returnsQuery = () => owned().extend({ orderId: z.string().optional() });

/**
 * Orders, returns and warranty claims over REST, under /api/v1. Every read is of the signed-in account's own rows;
 * the verifier names whose with `?email=`. Another account's order reads as none.
 *
 * - `GET /orders?status=`, `GET /orders/:id`; `POST /orders/:id/cancel`;
 *   `POST /orders/:id/change-quotes` `{ addressId?, shippingMethod?, swaps? }`; `POST /orders/:id/changes` `{ quoteId, payment? }`
 * - `GET /returns?orderId=`, `GET /returns/:id`; `POST /returns` `{ orderId, items, resolution, exchangeVariantId? }`
 * - `GET /warranty-claims`, `GET /warranty-claims/:id`; `POST /warranty-claims` `{ orderId, lineNo, issue }`
 */
export function registerOrderRoutes(app: FastifyInstance, d: OrderRoutesDeps): void {
  const ws = (req: FastifyRequest) => req.workspaceId;
  const whose = (req: FastifyRequest) => ownerOf(d.callers, (req.query as Owned).email);
  const writer = () => writerOf(d.callers);
  type ById = { Params: { id: string } };

  app.get("/api/v1/orders", (req, reply) =>
    answered(reply, async () => {
      const q = parsed(ordersQuery(), req.query);
      return paginate(await d.orders.listOrders(ws(req), await ownerOf(d.callers, q.email), q.status), q);
    }),
  );
  app.get<ById>("/api/v1/orders/:id", (req, reply) => answered(reply, async () => found(await d.orders.getOrder(ws(req), await whose(req), req.params.id), `order ${req.params.id}`)));
  app.post<ById>("/api/v1/orders/:id/cancel", (req, reply) => answered(reply, async () => d.orders.cancelOrder(ws(req), await writer(), req.params.id)));
  app.post<ById>("/api/v1/orders/:id/change-quotes", (req, reply) => answered(reply, async () => d.orders.quoteOrderChange(ws(req), await signedIn(d.callers), req.params.id, parsed(changeSchema(), req.body)), 201));
  app.post<ById>("/api/v1/orders/:id/changes", (req, reply) =>
    answered(reply, async () => {
      const b = parsed(applyChangeSchema(), req.body);
      return d.orders.changeOrder(ws(req), await writer(), b.quoteId, b.payment ? chargeWith(b.payment) : null);
    }),
  );

  app.get("/api/v1/returns", (req, reply) =>
    answered(reply, async () => {
      const q = parsed(returnsQuery(), req.query);
      return paginate(await d.afterSales.listReturns(ws(req), await ownerOf(d.callers, q.email), q.orderId), q);
    }),
  );
  app.get<ById>("/api/v1/returns/:id", (req, reply) => answered(reply, async () => found(await d.afterSales.getReturn(ws(req), await whose(req), req.params.id), `return ${req.params.id}`)));
  app.post("/api/v1/returns", (req, reply) => answered(reply, async () => d.afterSales.startReturn(ws(req), await writer(), parsed(returnSchema(), req.body)), 201));

  app.get("/api/v1/warranty-claims", (req, reply) =>
    answered(reply, async () => {
      const q = parsed(owned(), req.query);
      return paginate(await d.afterSales.listWarrantyClaims(ws(req), await ownerOf(d.callers, q.email)), q);
    }),
  );
  app.get<ById>("/api/v1/warranty-claims/:id", (req, reply) => answered(reply, async () => found(await d.afterSales.getWarrantyClaim(ws(req), await whose(req), req.params.id), `warranty claim ${req.params.id}`)));
  app.post("/api/v1/warranty-claims", (req, reply) => answered(reply, async () => d.afterSales.requestWarrantyClaim(ws(req), await writer(), parsed(claimSchema(), req.body)), 201));
}
