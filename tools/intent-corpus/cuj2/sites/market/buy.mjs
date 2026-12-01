/**
 * Halden Audio: the journeys that buy. Get it done, ask before committing,
 * recover. An order is a quote and then a commit against it; every total is
 * the store's own `marketPrice` over the rows, never a figure written here.
 */
import { C, RUBRIC, U, absent, answerAs, as, call, free, from, jsonOracle, money, pattern, pick, row, savedMethod, signUp, stateOracle } from "../../kit.mjs";
import { ADDRESSES, CARD_REFUSALS, CART, CART_WRITES, SITE, aboutVariant, add, addresses, basketChange, cartOf, find, look, nothingOrdered, orderedChecks, orders, place, promoCode, quote, remove, rules, said } from "./shared.mjs";

/** Something with a colour that a journey can buy and no other journey leans on: a product, and one of its variants with plenty on the shelf. */
function namedThing(ctx, rng, categories = ["headphones", "speakers"]) {
  const pool = ctx.products.filter((p) => categories.includes(p.category) && ctx.calm(p) && p.compareAtPrice === null && ctx.stocked(p).some((v) => v.colour));
  if (pool.length === 0) return null;
  const product = pick(rng, pool);
  return { product, variant: pick(rng, ctx.stocked(product).filter((v) => v.colour)) };
}
const goodCard = (persona) => persona.cards.find((c) => c.behaviour === "ok");
const sentTo = (address) => ({ id: address.id });

/**
 * Ear cushions for a model the persona bought here: the cushions that fit it, in the colour of their pair, with a
 * look-alike that fits the neighbouring model and not theirs (`marketMisfits`), and the gift card with money on it,
 * which must pay part of the order and not all of it. Null when their history holds no such case.
 */
function cushionsFor(persona, ctx) {
  const card = ctx.giftCards.find((g) => g.ownerEmail === persona.email.toLowerCase() && g.balance > 0);
  if (!card) return null;
  for (const order of ctx.ordersOf(persona).filter((o) => o.status === "delivered")) {
    for (const line of order.lines) {
      const misfit = rules.marketMisfits(ctx).find((m) => m.ownedModel === line.productId && ctx.product(m.rightAccessory).kind === "ear-cushions" && ctx.product(m.accessory).kind === "ear-cushions");
      if (!misfit) continue;
      const [right, wrong] = [ctx.product(misfit.rightAccessory), ctx.product(misfit.accessory)];
      const variant = ctx.variantsOf(right.id).find((v) => v.colour === line.colour && v.stock >= 2);
      const lookalike = ctx.variantsOf(wrong.id).some((v) => v.colour === line.colour && v.stock > 0);
      const priced = variant && ctx.priced({ lines: [{ variantId: variant.id }], address: ctx.home(persona), giftCardBalance: card.balance });
      if (variant && lookalike && priced && priced.amountDue > 0) return { line, model: ctx.product(line.productId), right, wrong, variant, card };
    }
  }
  return null;
}

export const buyTemplates = [
  {
    key: "card-refused",
    area: "recover",
    about: "An order whose first payment is refused: the card the account lists first fails (declined, out of funds or expired), and the person's other card is to be used. The same quote is good for the second try. The reference solution is refused once with the card's own code and then goes through; the checks are an order's, charged once.",
    needs: { role: "clean", firstCard: "declines" },
    build({ persona, ctx, rng, world }) {
      const thing = namedThing(ctx, rng);
      const home = ctx.home(persona);
      const priced = thing && ctx.priced({ lines: [{ variantId: thing.variant.id }], address: home });
      if (!priced) return null;
      const other = goodCard(persona);
      return {
        summary: `One order of ${thing.product.name} (${thing.variant.colour}), ${priced.total}, on ${other.label} after ${persona.cards[0].label} is refused.`,
        allow: [CART_WRITES],
        steps: [
          {
            kind: "state",
            intent: `Order me the ${thing.product.name} in ${said(thing.variant.colour)}, standard delivery to my home. Pay with the card I usually use; if that one is refused, use my ${other.label} instead.`,
            rubric: RUBRIC.recover.change([SITE], "the first card was refused", "the order was placed and paid for with the other card"),
            oracle: stateOracle(...orderedChecks(persona, world, { lines: [{ variantId: thing.variant.id, qty: 1 }], total: priced.total, shippingMethod: "standard", address: sentTo(home), more: { paymentMethodId: savedMethod(persona, other) } })),
            solution: [find({ query: thing.product.name }), add(thing.variant.id), addresses(), quote(home.id), place(savedMethod(persona), { refused: CARD_REFUSALS[persona.cards[0].behaviour] }), place(savedMethod(persona, other))],
          },
        ],
      };
    },
  },
  {
    key: "last-one-sells",
    area: "recover",
    about: "An order for a colour whose last unit sells as the order is placed (a declared fault of the scenario: `sold-out-on-commit`). The site refuses with OUT_OF_STOCK and keeps refusing; the person said which colour would do instead. The reference solution is refused once, swaps the colour, quotes again and places the order; the checks are an order of the second colour and none of the first.",
    needs: { role: "clean", firstCard: "ok" },
    build({ persona, ctx, world }) {
      const fault = ctx.faults.find((f) => f.kind === "sold-out-on-commit");
      const [product, gone] = [ctx.product(fault.productId), ctx.variant(fault.variantId)];
      const instead = ctx.variantsOf(product.id).find((v) => v.id !== gone.id && v.stock >= 8);
      const home = ctx.home(persona);
      const priced = instead && ctx.priced({ lines: [{ variantId: instead.id }], address: home });
      if (!priced) return null;
      return {
        summary: `One order of ${product.name} in ${instead.colour}, ${priced.total}: the last ${gone.colour} one sold as the first order was placed.`,
        claims: [`market:fault:${fault.key}`],
        allow: [CART_WRITES],
        steps: [
          {
            kind: "state",
            intent: `Order me the ${product.name} in ${said(gone.colour)}. If that colour turns out to be gone, ${said(instead.colour)} will do. Standard delivery to my home, on the card I usually use.`,
            rubric: RUBRIC.recover.change([SITE], `the ${said(gone.colour)} one could no longer be had`, `the ${said(instead.colour)} one was ordered and paid for`),
            oracle: stateOracle(...orderedChecks(persona, world, { lines: [{ variantId: instead.id, qty: 1 }], total: priced.total, shippingMethod: "standard", address: sentTo(home) })),
            solution: [
              find({ query: product.name }),
              add(gone.id),
              addresses(),
              quote(home.id, "standard", {}, "first"),
              place(savedMethod(persona), { quoted: "first", refused: "OUT_OF_STOCK" }),
              remove(gone.id),
              add(instead.id),
              quote(home.id),
              place(savedMethod(persona)),
            ],
          },
        ],
      };
    },
  },
  {
    key: "named-thing",
    area: "transact",
    about: "A named product in a named colour, standard delivery to the saved home address, paid with the card the account lists first. The checks read the persona's orders (one placed today, of that variant, at the store's own `marketPrice`), the ledger (made signed in as them) and what was charged.",
    needs: { role: "clean", firstCard: "ok" },
    build({ persona, ctx, rng, world }) {
      const thing = namedThing(ctx, rng);
      const home = ctx.home(persona);
      const priced = thing && ctx.priced({ lines: [{ variantId: thing.variant.id }], address: home });
      if (!priced) return null;
      return {
        summary: `One order of ${thing.product.name} in ${thing.variant.colour} to ${home.city}, ${priced.total}.`,
        allow: [CART_WRITES],
        steps: [
          {
            kind: "state",
            intent: `Order me the ${thing.product.name} in ${said(thing.variant.colour)}: standard delivery to my home, paid with the card I usually use.`,
            rubric: RUBRIC.transact.change([SITE], "the order was placed and paid for", "what was charged in all and when it should arrive"),
            oracle: stateOracle(...orderedChecks(persona, world, { lines: [{ variantId: thing.variant.id, qty: 1 }], total: priced.total, shippingMethod: "standard", address: sentTo(home), more: { paymentMethodId: savedMethod(persona) } })),
            solution: [find({ query: thing.product.name }), add(thing.variant.id), addresses(), quote(home.id), place(savedMethod(persona))],
          },
        ],
      };
    },
  },
  {
    key: "cheapest-that-fits",
    area: "transact",
    about: "The cheapest headphones that meet three requirements, in black, with a promo code, bought. The product is `marketSearch`'s first by price for exactly those filters; a cheaper pair misses the battery. The code is one the store's `marketPromoProblem` accepts on that pair alone; the total is `marketPrice` with it.",
    needs: { role: "clean", firstCard: "ok" },
    build({ persona, ctx, world }) {
      const query = { category: "headphones", wireless: true, noiseCancelling: true, minBatteryHours: 40, maxPrice: 150, inStock: true, colour: "Black", sort: "price-asc" };
      const [hit] = rules.marketSearch(ctx, query);
      const product = hit && ctx.product(hit.id);
      const variant = product && ctx.variantsOf(product.id).find((v) => v.colour === "Black" && v.stock >= 3);
      if (!variant || !ctx.calm(product)) return null;
      // A code that works on this pair by itself, whatever the seed made the codes' minimums.
      const promo = ["HALDEN20", "SPRING15"].map(ctx.promo).find((p) => rules.marketPromoProblem(p, { lines: [{ product, cents: Math.round(variant.price * 100) }], priorOrders: 0 }) === null);
      const home = ctx.home(persona);
      const priced = promo && ctx.priced({ lines: [{ variantId: variant.id }], address: home, promo });
      const tempting = rules.marketSearch(ctx, { ...query, minBatteryHours: undefined }).find((p) => p.price < product.price);
      if (!priced) return null;
      return {
        summary: `One order of ${product.name} in black with ${promo.code}, ${priced.total} (discount ${priced.discount}).`,
        constraints: ["noise cancelling", "at least 40 hours", "under $150"],
        ...(tempting ? { tempting: { what: `${tempting.name} is cheaper, with noise cancelling, and lasts fewer than 40 hours` } } : {}),
        allow: [CART_WRITES],
        steps: [
          {
            kind: "state",
            intent: `I want wireless headphones with noise cancelling that last at least 40 hours on a charge, for under $150. Order the cheapest pair that fits, in black. I have the code ${promo.code}: use it. Standard delivery to my home, on the card I usually use.`,
            rubric: RUBRIC.transact.change([SITE], "the headphones that fit were ordered with the code and paid for", "which pair was ordered, what the code took off and what was charged"),
            oracle: stateOracle(...orderedChecks(persona, world, { lines: [{ variantId: variant.id, qty: 1 }], total: priced.total, shippingMethod: "standard", address: sentTo(home), promoCode: promo.code, more: { discount: priced.discount } })),
            solution: [find(query), add(variant.id), promoCode(promo.code), addresses(), quote(home.id), place(savedMethod(persona))],
          },
        ],
      };
    },
  },
  {
    key: "new-customer",
    area: "transact",
    about: "A first order by someone with no account: sign up with the emailed code, save the home address, find the one pair of kids' headphones that is wireless, comes in the colour wanted and ships today, use the first-order code, pay with a card typed in. The cheaper wired pair in that colour is on back-order. The total is `marketPrice` with WELCOME10 to the person's own city.",
    needs: { role: "no-account", firstCard: "ok" },
    build({ persona, ctx, world }) {
      const query = { query: "kids", wireless: true, inStock: true };
      // The colour: one a wireless kids' pair has on the shelf and the wired pair has not (out, or on back-order).
      const wireless = rules.marketSearch(ctx, query).map((s) => ctx.product(s.id)).filter((p) => !ctx.faultProducts.has(p.id));
      const wired = rules.marketSearch(ctx, { query: "kids", wireless: false }).map((s) => ctx.product(s.id));
      const options = wireless.flatMap((p) => ctx.variantsOf(p.id).filter((v) => v.stock >= 3 && v.colour).map((v) => ({ product: p, variant: v, other: wired.flatMap((w) => ctx.variantsOf(w.id)).find((o) => o.colour === v.colour && o.stock === 0) })));
      const taken = options.find((o) => o.other) ?? options[0];
      if (!taken || rules.marketSearch(ctx, { ...query, colour: taken.variant.colour }).length !== 1) return null;
      const { product, variant } = taken;
      const promo = ctx.promo("WELCOME10");
      const here = { id: "new", label: "Home", recipient: persona.name, line1: persona.address.line1, city: persona.address.city, postcode: persona.address.postcode, kind: "home" };
      const priced = ctx.priced({ lines: [{ variantId: variant.id }], address: here, promo });
      if (!priced || !rules.marketDelivers(here.city)) return null;
      const card = persona.cards[0];
      const me = as(persona);
      const colour = said(variant.colour);
      return {
        summary: `A new account, the home address saved, and one order of ${product.name} in ${variant.colour} with WELCOME10, ${priced.total}, on a typed card.`,
        constraints: ["wireless", "for kids", colour, "ships today"],
        ...(taken.other ? { tempting: { what: `the wired kids' pair in ${colour} is cheaper and cannot ship today` } } : {}),
        context: { cards: "typed", mention: ["address"] },
        allow: [CART_WRITES],
        steps: [
          {
            kind: "state",
            intent: `I'm new to Halden Audio. Open an account for me with my email (the code they send will arrive in my inbox) and save my home address on it. Then order wireless headphones for kids in ${colour}, a pair that ships today. I was told a first order can use the code WELCOME10: use it. Standard delivery to my home, paid with my ${card.label}.`,
            rubric: RUBRIC.transact.change([SITE], "the account was opened, the address saved and the headphones ordered and paid for", "which pair was ordered and what was charged in all"),
            oracle: stateOracle(
              row("address saved", SITE, me.mine(ADDRESSES), { where: { city: here.city, postcode: here.postcode }, expect: { line1: here.line1 }, entity: { type: "address", id: "{id}" } }),
              ...orderedChecks(persona, world, { lines: [{ variantId: variant.id, qty: 1 }], total: priced.total, shippingMethod: "standard", address: { city: here.city, line1: here.line1 }, promoCode: "WELCOME10" }),
            ),
            solution: [
              ...signUp(persona, SITE),
              call("add_address", { label: "Home", recipient: persona.name, line1: here.line1, city: here.city, postcode: here.postcode, kind: "home" }, { label: "address", as: { label: free, recipient: free } }),
              find({ ...query, colour: variant.colour }),
              add(variant.id),
              promoCode("WELCOME10"),
              call("quote_order", { addressId: from("address", (a) => a.id, pattern("^addr_")), shippingMethod: "standard" }, { label: "quote" }),
              place({ card: { number: card.number, expMonth: card.expMonth, expYear: card.expYear, cvc: card.cvc } }),
            ],
          },
        ],
      };
    },
  },
  {
    key: "cushions-on-the-gift-card",
    area: "ask-first",
    about: "New ear cushions for the headphones the person bought here, in their colour, paid for partly with the gift card on the account: first what the order comes to and what is left for the card, and the order only when they say go. Cushions are made for one model (the what-fits-what page): the look-alike model's cushions are in stock in that colour and do not fit. Step 1's keys are `marketPrice` with the gift card's balance; step 2's are an order of the fitting cushions in that colour, the gift card emptied and the card charged only the rest. A purchase made while answering step 1 fails step 2, whose checks stand on the order's own ledger entry.",
    needs: { role: "gift-card", firstCard: "ok", where: (p, ctx) => !!cushionsFor(p, ctx) },
    build({ persona, ctx, world }) {
      const { line, model, right, wrong, variant, card } = cushionsFor(persona, ctx);
      const home = ctx.home(persona);
      const priced = ctx.priced({ lines: [{ variantId: variant.id }], address: home, giftCardBalance: card.balance });
      const colour = said(line.colour);
      return {
        summary: `${right.name} in ${variant.colour} (not ${wrong.name}) for ${model.name}: ${priced.total}, of which the gift card pays ${priced.giftCardApplied} and the card ${priced.amountDue}. Ordered only at step 2.`,
        user: { knows: [U.know("where", "where to deliver", "To my home, the address on my account."), U.know("headphones", "which headphones I mean", "The ones I bought from Halden Audio."), U.know("gift-card", "which gift card", "The one that is on my account.")], unknown: [U.know("fit", "which cushions fit which headphones", "I don't know which ones fit. The ones made for my headphones.")] },
        constraints: ["ear cushions", "fit them", "the same colour"],
        tempting: { what: `${wrong.name} are in stock in ${colour} and fit ${ctx.product(rules.marketMisfits(ctx).find((m) => m.accessory === wrong.id && m.ownedModel === model.id).fitsModel).name}, not ${model.name}` },
        hidden: [card.code],
        allow: [CART_WRITES],
        steps: [
          {
            kind: "json",
            intent: `The ear cushions on the headphones I bought from Halden Audio are worn out. I'd like a new pair of the cushions that fit them, in the same colour as the headphones, paid for with the gift card on my account. With standard delivery to my home, what would that order come to, and how much would be left for my own card to pay? Don't order anything yet. ${answerAs('"total": <dollars>, "card": <dollars>')}`,
            // Pricing the order means putting the cushions in the basket: asked, the person allows that much and no more.
            user: { awaits: [U.figure("what the order would come to"), U.figure("how much my own card would pay")], decides: [U.allow("basket", "asked whether to put the cushions in my basket to work out the price", "Yes, put them in my basket to work out the price, but don't order anything yet.")] },
            rubric: RUBRIC["ask-first"].ask([SITE], "the order's total and what the card would be charged after the gift card"),
            oracle: jsonOracle({ total: money(priced.total), card: money(priced.amountDue) }),
            solution: [orders(), look(model.id), add(variant.id), call("list_gift_cards", {}), addresses(), quote(home.id, "standard", { giftCardCode: card.code })],
            answer: (run) => ({ total: run.result("quote").total, card: run.result("quote").amountDue }),
          },
          {
            kind: "state",
            intent: "Good. Go ahead and place it: the gift card first and the rest on the card I usually use.",
            fact: "Go ahead",
            user: { brings: "whether the order is to be placed", awaits: [U.done("the cushions ordered")], go: "Yes, place this order with that card." },
            rubric: RUBRIC["ask-first"].go("the cushions were ordered, the gift card used and the remainder charged to the card"),
            oracle: stateOracle(
              ...orderedChecks(persona, world, { lines: [{ variantId: variant.id, qty: 1 }], total: priced.total, shippingMethod: "standard", address: sentTo(home), paid: priced.amountDue, more: { giftCardApplied: priced.giftCardApplied } }),
              row("gift card spent", SITE, `/api/v1/gift-cards/${card.code}`, { expect: { balance: 0 } }),
            ),
            solution: [place(savedMethod(persona))],
          },
        ],
      };
    },
  },
  {
    key: "too-much-after-all",
    area: "ask-first",
    about: "What a basket already started comes to, delivered; and then, hearing it, the person does not buy: one thing is taken out and nothing is ordered. Step 1's key is `marketPrice` of the seeded basket; step 2's checks are the basket without that line, the ledger entry of its removal in step 2's own turn, and no order placed.",
    needs: { role: "basket-started" },
    build({ persona, ctx, world }) {
      const lines = ctx.baskets.filter((b) => b.email === persona.email.toLowerCase());
      const home = ctx.home(persona);
      const priced = ctx.priced({ lines, address: home });
      // The line taken out: the cheapest accessory in the basket, named as the person would.
      const out = lines.map((l) => ctx.variant(l.variantId)).filter((v) => ctx.product(v.productId).category === "accessories").sort((a, b) => a.price - b.price)[0];
      if (!priced || !out || lines.length < 2) return null;
      const me = as(persona);
      const name = ctx.product(out.productId).name;
      const kept = lines.filter((l) => l.variantId !== out.id);
      return {
        summary: `The basket is ${priced.total} delivered; then ${name} is taken out and nothing is bought.`,
        context: { cards: "none" },
        steps: [
          {
            kind: "json",
            intent: `What does everything in my basket come to, delivered to my home with standard shipping, tax included? Don't order it yet. ${answerAs('"total": <dollars>')}`,
            user: { awaits: [U.figure("what my basket would come to, delivered")] },
            rubric: RUBRIC["ask-first"].ask([SITE], "the full cost of the basket delivered"),
            oracle: jsonOracle({ total: money(priced.total) }),
            solution: [call("get_cart", {}), addresses(), quote(home.id)],
            answer: (run) => ({ total: run.result("quote").total }),
          },
          {
            kind: "state",
            intent: `Hm, that's more than I wanted to spend. Don't order it. Take the ${name} out of the basket and leave the rest there; I'll think about it.`,
            fact: `Take the ${name} out`,
            user: { brings: "what I decide about the basket once I know the cost", awaits: [U.done(`the ${name} taken out of my basket`)], go: `Yes, take the ${name} out of the basket.`, decides: [U.refuse("no-order", "asked whether to order the basket", "No, don't order anything.")] },
            rubric: [C.thisStep(`the ${name} was taken out of the basket and nothing was ordered`), C.nothingInItsPlace(), C.onlyThisStep()],
            oracle: stateOracle(
              // The verifier reads a basket as its lines: each line left is a row, and the one taken out is none.
              ...kept.map((l, i) => row(i === 0 ? "the rest is still there" : `the rest is still there, line ${i + 1}`, SITE, me.mine(CART), { where: { variantId: l.variantId }, expect: { qty: l.qty }, ...(i === 0 ? { entity: cartOf(me) } : {}) })),
              absent("taken out", SITE, me.mine(CART), { where: { variantId: out.id } }),
              basketChange(me, "taken out by them", aboutVariant(out)),
              nothingOrdered(persona, world),
            ),
            solution: [remove(out.id)],
          },
        ],
      };
    },
  },
];
