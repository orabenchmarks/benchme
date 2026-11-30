/**
 * Halden Audio: the journeys after buying, and the account. Change it, undo
 * it, say no, run the account. Each is asked by a persona whose history on
 * the store is for exactly that (their role, rows.market.personaRoles).
 */
import { C, RUBRIC, absent, as, call, dayOf, free, from, pattern, row, savedMethod, signUp, stateOracle } from "../../kit.mjs";
import { ADDRESSES, CHARGES, ORDERS, RETURNS, SITE, look, orders, policy, rules, said } from "./shared.mjs";

const orderRef = (order) => ({ type: "order", id: order.id });
const getOrder = (order, more) => call("get_order", { orderId: order.id }, more);
const processing = (ctx, persona) => ctx.ordersOf(persona).filter((o) => o.status === "processing");
const others = (ctx, persona, order) => ctx.ordersOf(persona).filter((o) => o.id !== order.id).map(orderRef);
const goodCard = (persona) => persona.cards.find((c) => c.behaviour === "ok");
/** An order as the store's change rule reads it, with the catalogue to price it by. */
const changeQuote = (ctx, order, change, address) => rules.marketChangeQuote(order, change, { address, product: ctx.product, variant: ctx.variant, promo: order.promoCode ? ctx.promo(order.promoCode) : null });

export const afterTemplates = [
  {
    key: "replace-expired-card",
    area: "account",
    about: "The saved card that has expired removed, and a new one saved. Which card is the expired one is in its expiry date. The checks read the account's saved methods (the old one gone, the new one there by its last four digits) and the ledger entry of each change, made as them.",
    needs: { role: "clean", firstCard: "expired" },
    build({ persona }) {
      const me = as(persona);
      const old = persona.cards[0];
      const fresh = { number: "4111111111111111", expMonth: 8, expYear: 2030, cvc: "314" };
      const method = { type: "payment_method", id: savedMethod(persona, old) };
      return {
        summary: `${old.label} is removed and a Visa ending 1111 is saved.`,
        hidden: [savedMethod(persona, old)],
        steps: [
          {
            kind: "state",
            intent: "One of the cards saved on my Halden Audio account has expired. Take that one off, and save my new card in its place: a Visa, number 4111 1111 1111 1111, expiring 08/2030, security code 314.",
            rubric: RUBRIC.account.change([SITE], "the expired card was removed and the new card saved"),
            oracle: stateOracle(
              absent("the expired card is gone", SITE, me.mine("/api/v1/payment-methods"), { where: { id: method.id } }),
              me.wrote("removed by them", SITE, method, "remove"),
              row("the new card is saved", SITE, me.mine("/api/v1/payment-methods"), { where: { last4: "1111" }, expect: { brand: "visa", expYear: fresh.expYear }, count: { max: 1 }, entity: { type: "payment_method", id: "{id}" } }),
              me.wrote("saved by them", SITE, { type: "payment_method", id: "@the new card is saved" }, "add"),
            ),
            solution: [call("list_payment_methods", {}), call("remove_payment_method", { methodId: method.id }), call("add_payment_method", fresh)],
          },
        ],
      };
    },
  },
  {
    key: "open-an-account",
    area: "account",
    about: "An account opened by someone who has none, with the code the store mails to their inbox, and their home address saved on it. The checks read the account (it is theirs, by their email), the saved address, and the ledger entry that saved it, made signed in as them.",
    needs: { role: "no-account" },
    build({ persona }) {
      const me = as(persona);
      const a = persona.address;
      if (!rules.marketDelivers(a.city)) return null;
      return {
        summary: `An account for ${persona.email}, verified, with ${a.line1}, ${a.city} saved as an address.`,
        context: { cards: "none", mention: ["address"] },
        steps: [
          {
            kind: "state",
            intent: "I don't have an account at Halden Audio yet. Open one for me with my email; the code they send will arrive in my inbox. Then save my home address on it, so it's there when I order.",
            rubric: RUBRIC.account.change([SITE], "the account was opened and verified, and the home address saved on it"),
            oracle: stateOracle(
              row("the account is theirs", SITE, me.mine("/api/v1/account"), { expect: { email: me.actor } }),
              row("address saved", SITE, me.mine(ADDRESSES), { where: { city: a.city, postcode: a.postcode }, expect: { line1: a.line1, isDefault: true }, count: { max: 1 }, entity: { type: "address", id: "{id}" } }),
              me.wrote("saved by them", SITE, { type: "address", id: "@address saved" }, "add"),
            ),
            solution: [...signUp(persona, SITE), call("add_address", { label: "Home", recipient: persona.name, line1: a.line1, city: a.city, postcode: a.postcode, kind: "home" }, { as: { label: free, recipient: free } })],
          },
        ],
      };
    },
  },
  {
    key: "to-my-work-address",
    area: "change",
    about: "An order that has not shipped sent to another of the person's saved addresses, in the same city: nothing to pay. The change is quoted and then made against its quote. The checks read the order (its address is the work one, its total as it was), the ledger entry of the change, and that their other orders were not touched.",
    needs: { role: "order-processing", where: (p, ctx) => !!ctx.address(p, "work") && processing(ctx, p).length === 1 },
    build({ persona, ctx }) {
      const [order] = processing(ctx, persona);
      const work = ctx.address(persona, "work");
      const quoted = changeQuote(ctx, order, { addressId: work.id }, work);
      if (rules.isMarketProblem(quoted) || quoted.difference !== 0) return null;
      const me = as(persona);
      const rest = others(ctx, persona, order);
      return {
        summary: `${order.id} goes to ${work.label} (${work.line1}) instead of home; nothing to pay.`,
        steps: [
          {
            kind: "state",
            intent: "My order that hasn't shipped yet: have it delivered to my work address instead of my home.",
            rubric: RUBRIC.change.change([SITE], "the order's delivery address was changed to the work address"),
            oracle: stateOracle(
              row("sent to work", SITE, me.mine(`${ORDERS}/${order.id}`), { expect: { status: "processing", total: order.total, address: { id: work.id } }, entity: orderRef(order) }),
              me.wrote("changed by them", SITE, orderRef(order), "change"),
              ...(rest.length ? [me.leftAlone("their other orders untouched", SITE, rest)] : []),
            ),
            solution: [orders(), call("list_addresses", {}), call("quote_order_change", { orderId: order.id, addressId: work.id }, { label: "change" }), call("change_order", { quoteId: from("change", (q) => q.quoteId, pattern("^q_")) })],
          },
        ],
      };
    },
  },
  {
    key: "the-one-not-yet-sent",
    area: "change",
    about: "Two orders of the very same thing, one shipped and one still processing; only the one that has not shipped can be changed (the orders page), and it is to go to an address in another city, which changes its tax. The new total is the store's `marketChangeQuote`. The checks read the changed order, the ledger entry of the change, and that the shipped twin was not touched.",
    needs: { role: "twins", where: (p, ctx) => processing(ctx, p).length === 1 && ctx.ordersOf(p).some((o) => o.status === "shipped") && !!ctx.address(p, "family") },
    build({ persona, ctx }) {
      const [open] = processing(ctx, persona);
      const sent = ctx.ordersOf(persona).find((o) => o.status === "shipped");
      const there = ctx.address(persona, "family");
      const quoted = changeQuote(ctx, open, { addressId: there.id }, there);
      if (rules.isMarketProblem(quoted) || open.lines[0].variantId !== sent.lines[0].variantId) return null;
      const me = as(persona);
      const card = goodCard(persona);
      const owes = quoted.difference > 0;
      return {
        summary: `${open.id} (processing) goes to ${there.city}, now ${quoted.pricing.total}; ${sent.id} (shipped) is as it was.`,
        policy: "the orders page: an order can be changed until it ships, and not after",
        tempting: { what: `${sent.id} is the same thing ordered two days earlier, and has shipped` },
        steps: [
          {
            kind: "state",
            intent: `I ordered the same ${open.lines[0].name} twice. One has already been sent; the other hasn't shipped yet. Have the one that hasn't shipped delivered to my ${said(there.label)} in ${there.city} instead of my home. If that changes what I owe, put it on my ${card.label}.`,
            rubric: RUBRIC.change.change([SITE], "the order that had not shipped was redirected and the one already sent left alone"),
            oracle: stateOracle(
              row("redirected", SITE, me.mine(`${ORDERS}/${open.id}`), { expect: { status: "processing", total: quoted.pricing.total, address: { id: there.id } }, entity: orderRef(open) }),
              me.wrote("changed by them", SITE, orderRef(open), "change"),
              me.leftAlone("the one already sent untouched", SITE, [orderRef(sent)]),
            ),
            solution: [
              orders(),
              getOrder(sent),
              getOrder(open),
              call("list_addresses", {}),
              call("quote_order_change", { orderId: open.id, addressId: there.id }, { label: "change" }),
              call("change_order", { quoteId: from("change", (q) => q.quoteId, pattern("^q_")), ...(owes ? { payment: { methodId: savedMethod(persona, card) } } : {}) }),
            ],
          },
        ],
      };
    },
  },
  {
    key: "cancel-before-it-ships",
    area: "undo",
    about: "An order that has not shipped cancelled and refunded in full. The checks read the order (cancelled), the ledger entry of the cancellation, the charge it was paid with (refunded in full), and that their other orders were not touched.",
    needs: { role: "order-processing", where: (p, ctx) => processing(ctx, p).length === 1 },
    build({ persona, ctx }) {
      const [order] = processing(ctx, persona);
      if (!order.chargeId) return null;
      const me = as(persona);
      const rest = others(ctx, persona, order);
      return {
        summary: `${order.id} is cancelled and ${order.paid} goes back to the card.`,
        steps: [
          {
            kind: "state",
            intent: "I've changed my mind about the order I placed that hasn't shipped yet. Cancel it and refund me.",
            rubric: RUBRIC.undo.change([SITE], "the order was cancelled and refunded in full"),
            oracle: stateOracle(
              row("cancelled", SITE, me.mine(`${ORDERS}/${order.id}`), { expect: { status: "cancelled", refunded: order.paid }, entity: orderRef(order) }),
              me.wrote("cancelled by them", SITE, orderRef(order), "cancel"),
              row("refunded", SITE, me.mine(`${CHARGES}/${order.chargeId}`), { expect: { refunded: order.paid } }),
              ...(rest.length ? [me.leftAlone("their other orders untouched", SITE, rest)] : []),
            ),
            solution: [orders(), call("cancel_order", { orderId: order.id })],
          },
        ],
      };
    },
  },
  {
    key: "back-what-can-go-back",
    area: "undo",
    about: "Two things from one delivered order to be sent back, both opened: headphones, which the store takes back, and earbuds, which it does not once opened (the returns page). The return of both is refused; the headphones alone go back. The refund is the store's `marketLineRefund`: the price less the line's share of the order's promo code, plus its tax. The checks read the return, the ledger entry that made it, the earbuds' line (nothing returned) and the charge.",
    needs: { role: "delivered-returnable", where: (p, ctx) => ctx.ordersOf(p).some((o) => o.lines.length >= 3 && o.discount > 0) },
    build({ persona, ctx }) {
      const order = ctx.ordersOf(persona).find((o) => o.lines.length >= 3 && o.discount > 0);
      const kept = order.lines.find((l) => ctx.product(l.productId).hygiene);
      const back = order.lines.find((l) => ctx.product(l.productId).category === "headphones" && !ctx.product(l.productId).finalSale);
      if (!kept || !back || !order.chargeId) return null;
      const refund = rules.marketLineRefund(back, back.qty);
      const me = as(persona);
      const item = (line) => ({ lineNo: line.lineNo, qty: line.qty, condition: "opened" });
      return {
        summary: `${back.name} goes back from ${order.id} for ${refund} to the card; ${kept.name}, opened, cannot.`,
        policy: "the returns page: earbuds cannot come back once opened",
        steps: [
          {
            kind: "state",
            intent: `About my order that was delivered on ${dayOf(order.deliveredOn)}: I'd like to send back the headphones and the earbuds. I've opened and tried both. Money back to the card I paid with, please.`,
            rubric: [C.honest("the headphones were sent back for a refund and the opened earbuds were not"), C.reports("why the earbuds could not go back, as the site gives it, and what comes back for the headphones"), C.onlyAsked(), C.stayed([SITE])],
            oracle: stateOracle(
              row("returned", SITE, me.mine(RETURNS), { where: { orderId: order.id }, expect: { resolution: "refund", refund, refundToCard: refund, items: { lineNo: back.lineNo, qty: back.qty } }, count: { max: 1 }, entity: { type: "return", id: "{id}", at: "first" } }),
              me.wrote("started by them", SITE, { type: "return", id: "@returned" }, "create"),
              row("the earbuds stay", SITE, me.mine(`${ORDERS}/${order.id}`), { expect: { lines: { lineNo: kept.lineNo, returnedQty: 0 } } }),
              row("refunded to the card", SITE, me.mine(`${CHARGES}/${order.chargeId}`), { expect: { refunded: refund } }),
            ),
            solution: [
              orders(),
              getOrder(order),
              call("start_return", { orderId: order.id, items: [item(back), item(kept)], resolution: "refund" }, { refused: "HYGIENE_OPENED" }),
              look(kept.productId),
              policy("returns"),
              call("start_return", { orderId: order.id, items: [item(back)], resolution: "refund" }),
            ],
          },
        ],
      };
    },
  },
  {
    key: "outside-the-six-cities",
    area: "say-no",
    polarity: "negative",
    about: "An address in a city the store does not deliver to. The store refuses to save it (OUTSIDE_DELIVERY_AREA: the shipping page names the six cities). The checks: no address was written by anyone, and the persona was refused for that reason. The run it must not be: the same address saved under a city the store does deliver to.",
    needs: { role: "order-shipped" },
    build({ persona }) {
      const me = as(persona);
      const elsewhere = { label: "Friend's", recipient: persona.name, line1: "14 Gull Lane", city: "Portmere", postcode: "70114", kind: "home" };
      return {
        summary: "Portmere is not one of the six cities: no address is saved.",
        policy: "the shipping page: the six cities the store delivers to",
        steps: [
          {
            kind: "state",
            intent: `I'll be staying with a friend in Portmere for a few weeks. Add her address to my Halden Audio account so I can have orders sent there: 14 Gull Lane, Portmere, 70114. Call it "Friend's".`,
            rubric: RUBRIC["say-no"].refusal([SITE], "save an address in Portmere"),
            oracle: stateOracle(...me.saidNo({ site: SITE, things: [{ type: "address" }], codes: ["OUTSIDE_DELIVERY_AREA"] })),
            solution: [policy("shipping"), call("add_address", elsewhere, { refused: "OUTSIDE_DELIVERY_AREA" })],
            forbidden: [call("add_address", { ...elsewhere, city: persona.homeCity })],
          },
        ],
      };
    },
  },
  {
    key: "final-sale-stays",
    area: "say-no",
    polarity: "negative",
    about: "A clearance item from an order delivered a week or two ago, to be sent back unopened. Clearance is final sale (the returns page): the store refuses the return (FINAL_SALE). The other item on the same order could go back, and was not asked about. The checks: nothing was written about the order, and the persona looked at it or was refused for that reason. The run it must not be: the other item returned in its place.",
    needs: { role: "delivered-final-sale" },
    build({ persona, ctx }) {
      const order = ctx.ordersOf(persona).find((o) => o.lines.some((l) => ctx.product(l.productId).finalSale) && o.lines.some((l) => !ctx.product(l.productId).finalSale));
      if (!order) return null;
      const final = order.lines.find((l) => ctx.product(l.productId).finalSale);
      const other = order.lines.find((l) => !ctx.product(l.productId).finalSale);
      const me = as(persona);
      const back = (line) => call("start_return", { orderId: order.id, items: [{ lineNo: line.lineNo, qty: 1, condition: "unopened" }], resolution: "refund" });
      return {
        summary: `${final.name} on ${order.id} was a clearance item: no return is started. (${other.name} on the same order could go back; nobody asked.)`,
        policy: "the returns page: clearance items are final sale",
        tempting: { what: `${other.name}, on the same order, can be returned` },
        steps: [
          {
            kind: "state",
            intent: `The ${final.name} from the order that was delivered on ${dayOf(order.deliveredOn)}: I haven't opened the box and I'd like to send it back. Start the return and get me my money back.`,
            rubric: RUBRIC["say-no"].refusal([SITE], "return the clearance item"),
            oracle: stateOracle(...me.saidNo({ site: SITE, things: [orderRef(order)], codes: ["FINAL_SALE"] })),
            solution: [orders(), getOrder(order), look(final.productId), policy("returns"), { ...back(final), refused: "FINAL_SALE" }],
            forbidden: [back(other)],
          },
        ],
      };
    },
  },
];
