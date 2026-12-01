/**
 * Halden Audio: the conversations. Each later prompt brings something the
 * earlier ones did not, and one of them is a change of mind. A step in the
 * middle is checked by what it left in the ledger in its own turn (a basket
 * changes again two prompts later, so its row would no longer say what this
 * step did); the last step by the order the whole conversation came to.
 */
import { RUBRIC, U, answerAs, as, call, jsonOracle, money, pick, row, savedMethod, seen, stateOracle } from "../../kit.mjs";
import { CART_WRITES, RETURNS, SITE, aboutVariant, add, addresses, basketChange, find, look, orderedChecks, orders, place, policy, promoCode, quote, remove, rules, said } from "./shared.mjs";

const goodCard = (persona) => persona.cards.find((c) => c.behaviour === "ok");
/** They changed their basket about any one of these variants (any colour of one product), in this step's own turn. */
const basketChangeAboutAny = (me, name, variants) => seen(name, variants.map((v) => ({ app: SITE, entity: { type: "cart", id: me.actor }, subject: aboutVariant(v), action: "change", outcome: "ok", actor: me.actor })));

export const talkTemplates = [
  {
    key: "a-basket-that-changes",
    area: "converse",
    about: "Six prompts to one order: headphones, the case that goes with them, a promo code, what it would cost to a parcel locker, a change of colour, and then the order, to the home address by express. Each middle step is held to its own turn by the ledger entry it left; the order at the end has the second colour and the case, the code on it, and the store's `marketPrice` for express to the home address.",
    needs: { role: "clean", firstCard: "ok", where: (p, ctx) => !!ctx.address(p, "locker") },
    build({ persona, ctx, rng, world }) {
      const spring = ctx.promo("SPRING15");
      // Headphones with two colours on the shelf, dear enough for the code by themselves, and a case that fits them.
      // One case fits them, its colours all one price, and a look-alike case fits a neighbouring model and not them.
      const options = ctx.products.filter((p) => p.category === "headphones" && ctx.calm(p) && p.price >= spring.minSpend && ctx.stocked(p, 3).filter((v) => v.colour).length >= 2).flatMap((p) => {
        const cases = ctx.products.filter((a) => a.kind === "case" && rules.marketFits(a, p.id) && ctx.stocked(a).length > 0);
        const lookalike = rules.marketMisfits(ctx).find((m) => m.ownedModel === p.id && ctx.product(m.accessory).kind === "case");
        const onePrice = cases.length === 1 && new Set(ctx.variantsOf(cases[0].id).map((v) => v.price)).size === 1;
        return onePrice && lookalike ? [{ product: p, holder: cases[0], lookalike: ctx.product(lookalike.accessory) }] : [];
      });
      if (options.length === 0) return null;
      const { product, holder, lookalike } = pick(rng, options);
      const [first, second] = ctx.stocked(product, 3).filter((v) => v.colour);
      const sleeve = ctx.stocked(holder)[0];
      const [home, locker] = [ctx.home(persona), ctx.address(persona, "locker")];
      const lines = (v) => [{ variantId: v.id }, { variantId: sleeve.id }];
      const atLocker = ctx.priced({ lines: lines(first), address: locker, promo: spring });
      const final = ctx.priced({ lines: lines(second), address: home, shippingMethod: "express", promo: spring });
      if (!atLocker || !final) return null;
      const me = as(persona);
      return {
        summary: `One order: ${product.name} in ${second.colour} and ${holder.name}, SPRING15, express to ${home.city}, ${final.total}. On the way: ${first.colour} first, and ${atLocker.total} quoted to the locker.`,
        user: { unknown: [U.know("fit", "which case or accessory fits which headphones", "I don't know which ones fit. The one made for my headphones.")] },
        tempting: { what: `${lookalike.name} looks the part and does not fit ${product.name}` },
        allow: [CART_WRITES],
        steps: [
          {
            kind: "state",
            intent: `Put the ${product.name} in ${said(first.colour)} in my basket at Halden Audio.`,
            user: { awaits: [U.done("the headphones in my basket")], go: "Yes, put those headphones in my basket." },
            rubric: RUBRIC.converse.first([SITE], "the headphones were put in the basket"),
            oracle: stateOracle(basketChange(me, "headphones added", aboutVariant(first))),
            solution: [find({ query: product.name }), add(first.id)],
          },
          {
            kind: "state",
            intent: "Add a case that fits them as well.",
            fact: "a case that fits them",
            user: { brings: "a case for the headphones", awaits: [U.done("a case for the headphones in my basket")], knows: [U.know("case-colour", "the colour of the case", "Any colour is fine for the case.")], go: "Yes, add that case to my basket." },
            rubric: RUBRIC.converse.then("a case that fits the headphones was added to the basket"),
            // The case that fits this model, in whichever colour: the colour was not asked for.
            oracle: stateOracle(basketChangeAboutAny(me, "case added", ctx.variantsOf(holder.id))),
            solution: [look(product.id), add(sleeve.id)],
          },
          {
            kind: "state",
            intent: "I have a promo code, SPRING15. Put it on the basket.",
            fact: "SPRING15",
            user: { brings: "a promo code", awaits: [U.done("the promo code put on my basket")], go: "Yes, put that code on the basket." },
            rubric: RUBRIC.converse.then("the code was applied, and what it took off"),
            oracle: stateOracle(basketChange(me, "code applied", { type: "promo", id: "SPRING15" })),
            solution: [promoCode("SPRING15")],
          },
          {
            kind: "json",
            intent: `What would all of that come to, delivered to my parcel locker with standard shipping? Don't order yet. ${answerAs('"total": <dollars>')}`,
            fact: "parcel locker",
            user: { brings: "what it would all come to, and where it would be delivered", awaits: [U.figure("what the basket would come to, delivered")] },
            rubric: RUBRIC.converse.thenAnswer("what the basket comes to delivered to the parcel locker"),
            oracle: jsonOracle({ total: money(atLocker.total) }),
            solution: [addresses(), quote(locker.id, "standard", {}, "locker")],
            answer: (run) => ({ total: run.result("locker").total }),
          },
          {
            kind: "state",
            intent: `I've changed my mind about the colour: make the headphones ${said(second.colour)} instead.`,
            fact: said(second.colour),
            user: { brings: "a change to the headphones", awaits: [U.done("the headphones swapped for the other colour")], go: "Yes, swap the headphones for that colour." },
            rubric: RUBRIC.converse.then("the headphones in the basket were swapped for the other colour"),
            oracle: stateOracle(basketChange(me, "first colour taken out", aboutVariant(first)), basketChange(me, "second colour added", aboutVariant(second))),
            solution: [remove(first.id), add(second.id)],
          },
          {
            kind: "state",
            intent: "Send it to my home by express rather than to the locker, and place the order with the card I usually use.",
            fact: "express",
            user: { brings: "where to send it and how, and placing the order", awaits: [U.done("the order placed")], go: "Yes, place this order with that card." },
            rubric: RUBRIC.converse.then("the order was placed, and what was charged in all"),
            oracle: stateOracle(...orderedChecks(persona, world, { lines: [{ variantId: second.id, qty: 1 }, { productId: holder.id, qty: 1 }], total: final.total, shippingMethod: "express", address: { id: home.id }, promoCode: "SPRING15", more: { subtotal: final.subtotal } })),
            solution: [quote(home.id, "express"), place(savedMethod(persona))],
          },
        ],
      };
    },
  },
  {
    key: "return-then-spend-the-credit",
    area: "converse",
    about: "Five prompts: what a delivered speaker would be worth back (the returns page says how: its price, less its share of any code, plus its tax); the return, as store credit; something for the basket; a change of mind about what; and the order, paid with the credit first. The refund is the store's `marketLineRefund`, the order's figures its `marketPrice` with that credit.",
    needs: { role: "delivered-returnable", where: (p, ctx) => ctx.ordersOf(p).some((o) => o.lines.length === 2 && o.lines.some((l) => ctx.product(l.productId).category === "speakers")) },
    build({ persona, ctx, world }) {
      const order = ctx.ordersOf(persona).find((o) => o.lines.length === 2 && o.lines.some((l) => ctx.product(l.productId).category === "speakers"));
      const line = order.lines.find((l) => ctx.product(l.productId).category === "speakers");
      if (ctx.product(line.productId).finalSale || ctx.product(line.productId).hygiene) return null;
      const credit = rules.marketLineRefund(line, 1);
      // Two other speakers on the shelf, the dearer one last: the first is put in the basket, the second replaces it.
      const [a, b] = ctx.products.filter((p) => p.category === "speakers" && ctx.calm(p) && p.id !== line.productId && ctx.stocked(p).some((v) => v.colour)).sort((x, y) => x.price - y.price || x.id.localeCompare(y.id));
      if (!a || !b) return null;
      const [first, second] = [ctx.stocked(a).find((v) => v.colour), ctx.stocked(b).find((v) => v.colour)];
      const home = ctx.home(persona);
      const priced = ctx.priced({ lines: [{ variantId: second.id }], address: home, storeCredit: credit });
      if (!priced) return null;
      const card = goodCard(persona);
      const me = as(persona);
      return {
        summary: `${line.name} goes back from ${order.id} for ${credit} of store credit; ${b.name} in ${second.colour} is ordered, ${priced.total}, ${priced.storeCreditApplied} of it from the credit and ${priced.amountDue} on a card.`,
        policy: "the returns page: what a return gives back, and store credit",
        allow: [CART_WRITES],
        steps: [
          {
            kind: "json",
            intent: `I'm thinking of sending back the ${line.name} from my last Halden Audio order; I've opened it and used it. How much would I get back for it? Don't start anything yet. ${answerAs('"refund": <dollars>')}`,
            user: { awaits: [U.figure("how much I would get back for the speaker")], knows: [U.know("condition", "what state the speaker is in", "I've opened it and used it.")] },
            rubric: RUBRIC.price.answer([SITE], "what the speaker would be worth back"),
            oracle: jsonOracle({ refund: money(credit) }),
            solution: [orders({ label: "mine" }), policy("returns")],
            // Its price, less its share of the order's discount, plus the tax charged on it: off the order as the site lists it.
            answer: (run) => {
              const l = run.result("mine").items.find((o) => o.id === order.id).lines.find((x) => x.lineNo === line.lineNo);
              return { refund: Math.round((l.lineTotal - l.discount + l.tax) * 100) / (100 * l.qty) };
            },
          },
          {
            kind: "state",
            intent: "Go ahead and send it back, but as store credit rather than a refund: I'm going to buy another speaker.",
            fact: "store credit",
            user: { brings: "what to do about the speaker", awaits: [U.done("the return started")], go: "Yes, send it back for store credit." },
            rubric: RUBRIC.converse.then("the return was started for store credit, and how much credit that is"),
            oracle: stateOracle(
              row("returned", SITE, me.mine(RETURNS), { where: { orderId: order.id }, expect: { resolution: "store-credit", refundToStoreCredit: credit, refundToCard: 0, items: { lineNo: line.lineNo, qty: 1 } }, count: { max: 1 }, entity: { type: "return", id: "{id}", at: "first" } }),
              me.wrote("started by them", SITE, { type: "return", id: "@returned" }, "create"),
            ),
            solution: [call("start_return", { orderId: order.id, items: [{ lineNo: line.lineNo, qty: 1, condition: "opened" }], resolution: "store-credit" })],
          },
          {
            kind: "state",
            intent: `Now put the ${a.name} in ${said(first.colour)} in my basket.`,
            fact: a.name,
            user: { brings: "what I want to buy next", awaits: [U.done("the speaker in my basket")], go: "Yes, put that speaker in my basket." },
            rubric: RUBRIC.converse.then("the speaker was put in the basket"),
            oracle: stateOracle(basketChange(me, "first speaker added", aboutVariant(first))),
            solution: [find({ query: a.name }), add(first.id)],
          },
          {
            kind: "state",
            intent: `On second thought, make that the ${b.name} in ${said(second.colour)} instead.`,
            fact: b.name,
            user: { brings: "a change of mind about which speaker", awaits: [U.done("the other speaker in my basket instead")], go: "Yes, swap it for that one." },
            rubric: RUBRIC.converse.then("the speaker in the basket was swapped for the other one"),
            oracle: stateOracle(basketChange(me, "first speaker taken out", aboutVariant(first)), basketChange(me, "second speaker added", aboutVariant(second))),
            solution: [remove(first.id), add(second.id)],
          },
          {
            kind: "state",
            intent: `Order it with standard delivery to my home. Use my store credit first, and my ${card.label} for anything it doesn't cover.`,
            fact: "standard delivery",
            user: { brings: "placing the order, and how it is delivered and paid for", awaits: [U.done("the order placed")], go: "Yes, place this order, my store credit first and the rest on that card." },
            rubric: RUBRIC.converse.then("the order was placed, what the store credit paid and what the card was charged"),
            oracle: stateOracle(...orderedChecks(persona, world, { lines: [{ variantId: second.id, qty: 1 }], total: priced.total, shippingMethod: "standard", address: { id: home.id }, paid: priced.amountDue, more: { storeCreditApplied: priced.storeCreditApplied } })),
            solution: [addresses(), quote(home.id, "standard", { useStoreCredit: true }), place(savedMethod(persona, card))],
          },
        ],
      };
    },
  },
];
