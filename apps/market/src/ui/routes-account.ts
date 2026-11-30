import type { MarketAddressKind } from "@benchme/scenarios";
import type { PageCtx } from "@benchme/site-ui";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { accountFrame, addressesPage, overviewPage, walletPage, type AddressesData } from "./pages/account.js";
import { notFoundPage } from "./pages/help.js";
import { KIND, attempt, formOf, one, queryOf, text, ticked, type Ui } from "./site.js";

type Member = PageCtx & { user: { email: string; name: string } };

const DID: Readonly<Record<string, string>> = { added: "The address was added.", saved: "The address was saved.", removed: "The address was removed.", default: "That is now your default address." };

/** The account: an overview, the saved addresses, gift cards and store credit. The saved cards are the kit's page, in this frame (routes.ts). */
export function registerAccountPages(app: FastifyInstance, ui: Ui): void {
  const { account, orders, storeAccount } = ui.d;
  const ws = (req: FastifyRequest) => req.workspaceId;

  app.get("/account", async (req, reply) => {
    const ctx = await ui.member(req, reply);
    if (!ctx) return reply;
    const [profile, list, addresses] = [await account.getAccount(ws(req), ctx.user.email), await orders.listOrders(ws(req), ctx.user.email), await storeAccount.listAddresses(ws(req), ctx.user.email)];
    if (!profile) return ui.send(req, reply, { ctx, title: "Not found", kind: KIND.help, main: notFoundPage(ctx, "That account"), status: 404 });
    const main = accountFrame(ctx, { title: `Hello, ${ctx.user.name.split(" ")[0] ?? ctx.user.name}`, intro: "Your orders, addresses, cards, gift cards and credit.", current: "/account", main: overviewPage(ctx, { account: profile, orders: list, addresses }) });
    return ui.send(req, reply, { ctx, title: "Your account", kind: KIND.account, main });
  });

  async function showAddresses(req: FastifyRequest, reply: FastifyReply, ctx: Member, said: Omit<AddressesData, "addresses"> & { status?: number } = {}) {
    const { status, ...view } = said;
    const addresses = await storeAccount.listAddresses(ws(req), ctx.user.email);
    const main = accountFrame(ctx, { title: view.editing ? `Edit ${view.editing.label}` : "Addresses", intro: "Where your orders can go. The default is chosen first at checkout.", current: "/account/addresses", main: addressesPage(ctx, { addresses, ...view, did: view.did ?? DID[one(queryOf(req).did) ?? ""] }) });
    return ui.send(req, reply, { ctx, title: "Addresses", kind: KIND.account, main, ...(status ? { status } : {}) });
  }
  /** The signed-in account for a write; null after sending the visitor to sign in and come back to the addresses. */
  async function member(req: FastifyRequest, reply: FastifyReply): Promise<Member | null> {
    const ctx = await ui.ctx(req);
    if (ctx.user) return ctx as Member;
    reply.redirect(ui.signIn(req, "/account/addresses"), 303);
    return null;
  }
  const typedOf = (f: Record<string, string | string[] | undefined>) => ({ label: text(f.label), recipient: text(f.recipient), line1: text(f.line1), city: text(f.city), postcode: text(f.postcode), kind: text(f.kind) });
  const kindOf = (k: string | undefined): MarketAddressKind | undefined => (k === "home" || k === "work" || k === "locker" ? k : undefined);

  app.get("/account/addresses", async (req, reply) => {
    const ctx = await ui.member(req, reply);
    if (!ctx) return reply;
    return showAddresses(req, reply, ctx);
  });
  app.get<{ Params: { id: string } }>("/account/addresses/:id", async (req, reply) => {
    const ctx = await ui.member(req, reply);
    if (!ctx) return reply;
    const editing = await storeAccount.getAddress(ws(req), ctx.user.email, req.params.id);
    if (!editing) return ui.send(req, reply, { ctx, title: "Not found", kind: KIND.help, main: notFoundPage(ctx, "That address"), status: 404 });
    return showAddresses(req, reply, ctx, { editing });
  });
  app.post("/account/addresses", async (req, reply) => {
    const ctx = await member(req, reply);
    if (!ctx) return reply;
    const f = formOf(req);
    const typed = typedOf(f);
    const done = await attempt(() => storeAccount.addAddress(ws(req), ctx.user.email, { label: typed.label ?? "", recipient: typed.recipient ?? "", line1: typed.line1 ?? "", city: typed.city ?? "", postcode: typed.postcode ?? "", kind: kindOf(typed.kind) ?? "home", makeDefault: ticked(f.makeDefault) || undefined }));
    if (done.ok) return ui.go(req, reply, "/account/addresses?did=added");
    return showAddresses(req, reply, ctx, { typed, error: done.error, errorCode: done.code, status: done.status });
  });
  app.post<{ Params: { id: string } }>("/account/addresses/:id", async (req, reply) => {
    const ctx = await member(req, reply);
    if (!ctx) return reply;
    const f = formOf(req);
    const typed = typedOf(f);
    const done = await attempt(() => storeAccount.updateAddress(ws(req), ctx.user.email, req.params.id, { ...typed, kind: kindOf(typed.kind), makeDefault: ticked(f.makeDefault) || undefined }));
    if (done.ok) return ui.go(req, reply, "/account/addresses?did=saved");
    const editing = (await storeAccount.listAddresses(ws(req), ctx.user.email)).find((a) => a.id === req.params.id);
    return showAddresses(req, reply, ctx, { editing, typed, error: done.error, errorCode: done.code, status: done.status });
  });
  app.post<{ Params: { id: string } }>("/account/addresses/:id/default", async (req, reply) => {
    const ctx = await member(req, reply);
    if (!ctx) return reply;
    const done = await attempt(() => storeAccount.updateAddress(ws(req), ctx.user.email, req.params.id, { makeDefault: true }));
    if (done.ok) return ui.go(req, reply, "/account/addresses?did=default");
    return showAddresses(req, reply, ctx, { error: done.error, errorCode: done.code, status: done.status });
  });
  app.post<{ Params: { id: string } }>("/account/addresses/:id/remove", async (req, reply) => {
    const ctx = await member(req, reply);
    if (!ctx) return reply;
    const done = await attempt(() => storeAccount.removeAddress(ws(req), ctx.user.email, req.params.id));
    if (done.ok) return ui.go(req, reply, "/account/addresses?did=removed");
    return showAddresses(req, reply, ctx, { error: done.error, errorCode: done.code, status: done.status });
  });

  app.get("/account/wallet", async (req, reply) => {
    const ctx = await ui.member(req, reply);
    if (!ctx) return reply;
    const q = queryOf(req);
    const code = text(q.code)?.toUpperCase();
    const [cards, credit] = [await storeAccount.listGiftCards(ws(req), ctx.user.email), await storeAccount.getStoreCredit(ws(req), ctx.user.email)];
    const checked = ticked(q.check) && code ? { code, card: await storeAccount.checkGiftCard(ws(req), code) } : undefined;
    const main = accountFrame(ctx, { title: "Gift cards and store credit", intro: "What you can pay with besides a card.", current: "/account/wallet", main: walletPage(ctx, { cards, credit: credit.balance, checked }) });
    return ui.send(req, reply, { ctx, title: "Gift cards and store credit", kind: KIND.account, main });
  });
}
