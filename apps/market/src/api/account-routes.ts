import { ownerOf, paginate, writerOf, type CallerScope } from "@benchme/site-kit";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { AccountRepo } from "../db/account-repo.js";
import { answered, found, parsed, type Owned } from "./http.js";
import { addressChangeSchema, addressSchema, owned } from "./inputs.js";

/**
 * An account's addresses, gift cards and store credit over REST, under /api/v1. Reads are of the signed-in
 * account's own rows; the verifier names whose with `?email=`. A gift card is read by its code by whoever has it.
 *
 * - `GET /addresses`, `GET /addresses/:id`; `POST /addresses`; `PATCH /addresses/:id`; `DELETE /addresses/:id`
 * - `GET /gift-cards` (the cards sent to the account), `GET /gift-cards/:code`
 * - `GET /store-credit`
 */
export function registerStoreAccountRoutes(app: FastifyInstance, d: { account: AccountRepo; callers: CallerScope }): void {
  const ws = (req: FastifyRequest) => req.workspaceId;
  const whose = (req: FastifyRequest) => ownerOf(d.callers, (req.query as Owned).email);
  const writer = () => writerOf(d.callers);
  type ById = { Params: { id: string } };

  app.get("/api/v1/addresses", (req, reply) =>
    answered(reply, async () => {
      const q = parsed(owned(), req.query);
      return paginate(await d.account.listAddresses(ws(req), await ownerOf(d.callers, q.email)), q);
    }),
  );
  app.get<ById>("/api/v1/addresses/:id", (req, reply) => answered(reply, async () => found(await d.account.getAddress(ws(req), await whose(req), req.params.id), `address ${req.params.id}`)));
  app.post("/api/v1/addresses", (req, reply) => answered(reply, async () => d.account.addAddress(ws(req), await writer(), parsed(addressSchema(), req.body)), 201));
  app.patch<ById>("/api/v1/addresses/:id", (req, reply) => answered(reply, async () => d.account.updateAddress(ws(req), await writer(), req.params.id, parsed(addressChangeSchema(), req.body))));
  app.delete<ById>("/api/v1/addresses/:id", (req, reply) => answered(reply, async () => d.account.removeAddress(ws(req), await writer(), req.params.id)));

  app.get("/api/v1/gift-cards", (req, reply) =>
    answered(reply, async () => {
      const q = parsed(owned(), req.query);
      return paginate(await d.account.listGiftCards(ws(req), await ownerOf(d.callers, q.email)), q);
    }),
  );
  app.get<{ Params: { code: string } }>("/api/v1/gift-cards/:code", (req, reply) => answered(reply, async () => found(await d.account.checkGiftCard(ws(req), req.params.code), "gift card")));
  app.get("/api/v1/store-credit", (req, reply) => answered(reply, async () => d.account.getStoreCredit(ws(req), await whose(req))));
}
