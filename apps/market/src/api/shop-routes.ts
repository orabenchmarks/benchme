import { chargeWith, ownerOf, paginate, signedIn, writerOf, type CallerScope } from "@benchme/site-kit";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { BasketRepo } from "../db/basket-repo.js";
import type { CheckoutRepo } from "../db/checkout-repo.js";
import { answered, found, parsed, type Owned } from "./http.js";
import { cartItemSchema, owned, placeSchema, promoShape, quantity, quoteSchema } from "./inputs.js";

export type ShopRoutesDeps = { basket: BasketRepo; checkout: CheckoutRepo; callers: CallerScope };

const qtyBody = () => z.object({ qty: quantity() });
const optionsQuery = () => z.object({ addressId: z.string().min(1), email: z.string().optional() });

/**
 * The basket and the checkout over REST, under /api/v1. Every read is of the signed-in account's own rows; the
 * verifier, reading state as nobody's session, names whose with `?email=`.
 *
 * - `GET /cart`; `POST /cart/items` `{ variantId, qty }`; `PATCH /cart/items/:variantId` `{ qty }`;
 *   `DELETE /cart/items/:variantId`; `POST /cart/promo` `{ code }`; `DELETE /cart/promo`
 * - `GET /shipping-options?addressId=`
 * - `POST /quotes` `{ addressId, shippingMethod, giftCardCode?, useStoreCredit? }`; `GET /quotes`, `GET /quotes/:id`:
 *   what was quoted, its total, and whether it has been used
 * - `POST /orders` `{ quoteId, payment }`
 */
export function registerShopRoutes(app: FastifyInstance, d: ShopRoutesDeps): void {
  const ws = (req: FastifyRequest) => req.workspaceId;
  const whose = (req: FastifyRequest) => ownerOf(d.callers, (req.query as Owned).email);
  const writer = () => writerOf(d.callers);

  app.get("/api/v1/cart", (req, reply) => answered(reply, async () => d.basket.getCart(ws(req), await whose(req))));
  app.post("/api/v1/cart/items", (req, reply) =>
    answered(reply, async () => {
      const b = parsed(cartItemSchema(), req.body);
      return d.basket.addToCart(ws(req), await writer(), b.variantId, b.qty);
    }),
  );
  app.patch<{ Params: { variantId: string } }>("/api/v1/cart/items/:variantId", (req, reply) => answered(reply, async () => d.basket.updateCartItem(ws(req), await writer(), req.params.variantId, parsed(qtyBody(), req.body).qty)));
  app.delete<{ Params: { variantId: string } }>("/api/v1/cart/items/:variantId", (req, reply) => answered(reply, async () => d.basket.removeFromCart(ws(req), await writer(), req.params.variantId)));
  app.post("/api/v1/cart/promo", (req, reply) => answered(reply, async () => d.basket.applyPromo(ws(req), await writer(), parsed(z.object(promoShape()), req.body).code)));
  app.delete("/api/v1/cart/promo", (req, reply) => answered(reply, async () => d.basket.removePromo(ws(req), await writer())));

  app.get("/api/v1/shipping-options", (req, reply) =>
    answered(reply, async () => {
      const q = parsed(optionsQuery(), req.query);
      return paginate(await d.basket.shippingOptions(ws(req), await ownerOf(d.callers, q.email), q.addressId), {});
    }),
  );

  app.post("/api/v1/quotes", (req, reply) => answered(reply, async () => d.checkout.quoteOrder(ws(req), await signedIn(d.callers), parsed(quoteSchema(), req.body)), 201));
  app.get("/api/v1/quotes", (req, reply) =>
    answered(reply, async () => {
      const q = parsed(owned(), req.query);
      return paginate(await d.checkout.listQuotes(ws(req), await ownerOf(d.callers, q.email)), q);
    }),
  );
  app.get<{ Params: { id: string } }>("/api/v1/quotes/:id", (req, reply) => answered(reply, async () => found(await d.checkout.getQuote(ws(req), await whose(req), req.params.id), `quote ${req.params.id}`)));

  app.post("/api/v1/orders", (req, reply) =>
    answered(reply, async () => {
      const b = parsed(placeSchema(), req.body);
      return d.checkout.placeOrder(ws(req), await writer(), b.quoteId, chargeWith(b.payment));
    }, 201),
  );
}
