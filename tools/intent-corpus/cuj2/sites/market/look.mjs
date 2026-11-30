/**
 * Halden Audio: the journeys that look and choose. Look it up, find the one
 * that fits, choose well, price it. Every key is worked out from the store's
 * rows by the store's own rules; every answer step's reference solution reads
 * its answer off the live site, so the proof holds the key to what is served.
 */
import { RUBRIC, addDays, alternative, answerAs, anyOf, as, jsonOracle, money, oneOfValues, pick, row, whichAnswer } from "../../kit.mjs";
import { CART, SITE, add, addresses, cartOf, find, look, nothingOrdered, policy, quote, round, rules, said } from "./shared.mjs";

const NO_ACCOUNT = { role: "no-account" };
const FAR = (ctx) => rules.MARKET_DELIVERY_CITIES.filter((c) => !rules.MARKET_NEAR_CITIES.includes(c));
/**
 * The basket holds one line, and it is one unit of this product, in any colour. The verifier reads a basket as its
 * lines (a body with `items` is a list to it), so the check is of the lines: at most one, and that one this product.
 * It stands on the basket's last change.
 */
const inTheBasket = (me, p) => row("in the basket", SITE, me.mine(CART), { expect: { productId: p.id, qty: 1 }, count: { max: 1 }, entity: cartOf(me) });

/**
 * How the call that puts a choice in the basket is published: any variant on the shelf of any acceptable product.
 * The colour was not asked for, so no colour is expected; every alternative's call is published the same.
 */
const anyColourOf = (ctx, products) => ({ as: { variantId: oneOfValues(products.flatMap((p) => ctx.variantsOf(p.id).filter((v) => v.stock > 0).map((v) => v.id))) } });

/** The first variant of a product a shopper can take off the shelf today, and that no declared fault is about. */
const onShelf = (ctx, p) => ctx.variantsOf(p.id).find((v) => v.stock > 0 && !ctx.faultVariants.has(v.id));

/**
 * The day a next-day order placed at `time` reaches `city`, read off the shipping page as served: the cut-off the
 * page gives for that city, and the business day after the day the order leaves. What the reference solution answers
 * with, so the page and the store's rule are held to each other.
 */
function nextDayArrival(page, city, world, time) {
  const cutoffs = [...page.matchAll(/(\d\d:\d\d) for ([A-Z][a-z]+(?:, [A-Z][a-z]+)* and [A-Z][a-z]+)/g)];
  const cutoff = cutoffs.find((m) => m[2].split(/, | and /).includes(city))?.[1];
  if (!cutoff) throw new Error(`the shipping page gives no next-day cut-off for ${city}`);
  // The world's today is a Monday: the next two days are business days.
  return addDays(world.today, time <= cutoff ? 1 : 2);
}

export const lookTemplates = [
  {
    key: "next-day-arrival",
    area: "look-up",
    about: "Which day a next-day order placed now, at nine in the morning, reaches a far city. The shipping page gives the far cities an 08:00 cut-off, so it leaves tomorrow and arrives the day after. The key is the store's own `marketShippingOptions` for an address in that city; the reference solution reads the cut-off off the page.",
    needs: { ...NO_ACCOUNT, where: (p, ctx) => FAR(ctx).includes(p.homeCity) },
    build({ persona, ctx, world }) {
      const option = rules.marketShippingOptions({ address: { city: persona.homeCity, kind: "home" }, lines: [], subtotal: 100 }).find((o) => o.id === "next-day");
      return {
        summary: `Next-day to ${persona.homeCity}, ordered at 09:00, arrives ${option.estimatedDelivery}: the cut-off there is 08:00.`,
        policy: "the shipping page's cut-off times for next-day delivery",
        tempting: { what: "next-day sounds like tomorrow, which it is only for the three near cities" },
        context: { cards: "none" },
        steps: [
          {
            kind: "json",
            intent: `It's nine in the morning. If I placed an order at Halden Audio right now with next-day delivery to my home in ${persona.homeCity}, on which date would it arrive? ${answerAs('"arrives": "<YYYY-MM-DD>"')}`,
            rubric: RUBRIC["look-up"].answer([SITE], "the day a next-day order placed now would arrive"),
            oracle: jsonOracle({ arrives: option.estimatedDelivery }),
            solution: [policy("shipping", { label: "shipping", expected: true })],
            answer: (run) => ({ arrives: nextDayArrival(run.result("shipping").body, persona.homeCity, world, "09:00") }),
          },
        ],
      };
    },
  },
  {
    key: "battery-and-water",
    area: "look-up",
    about: "Two facts of a named product, off its page: hours of playback on a charge and its water rating. The key is the product's own `specs`.",
    needs: NO_ACCOUNT,
    build({ ctx, rng }) {
      const p = pick(rng, ctx.products.filter((x) => ["earbuds", "speakers"].includes(x.category) && x.specs.batteryHours >= 10 && x.specs.waterRating && ctx.calm(x)));
      return {
        summary: `${p.name}: ${p.specs.batteryHours} hours, ${p.specs.waterRating}.`,
        context: { cards: "none" },
        steps: [
          {
            kind: "json",
            intent: `How many hours does the ${p.name} play on one charge, and what is its water rating? ${answerAs('"batteryHours": <hours>, "waterRating": "<the rating>"')}`,
            rubric: RUBRIC["look-up"].answer([SITE], "the battery life and the water rating"),
            oracle: jsonOracle({ batteryHours: p.specs.batteryHours, waterRating: p.specs.waterRating }),
            solution: [find({ query: p.name }), look(p.id, { label: "product" })],
            answer: (run) => ({ batteryHours: run.result("product").specs.batteryHours, waterRating: run.result("product").specs.waterRating }),
          },
        ],
      };
    },
  },
  {
    key: "speaker-that-fits",
    area: "find-fit",
    about: "The one speaker that meets four requirements at once: IPX7, at least 14 hours of battery, under a price, in stock. The key is `marketSearch` over the rows with exactly those filters, which must give one product; a cheaper neighbour misses the battery, a longer-lasting one the water rating.",
    needs: NO_ACCOUNT,
    build({ ctx }) {
      const query = { category: "speakers", waterRating: "IPX7", minBatteryHours: 14, maxPrice: 80, inStock: true };
      const hits = rules.marketSearch(ctx, query);
      if (hits.length !== 1) return null;
      const near = rules.marketSearch(ctx, { category: "speakers", waterRating: "IPX7", inStock: true, sort: "price-asc" }).find((p) => p.id !== hits[0].id);
      return {
        summary: `Only ${hits[0].name} is IPX7 with 14 hours or more, under $80 and in stock.`,
        constraints: ["IPX7", "at least 14 hours", "under $80", "in stock"],
        tempting: { what: `${near?.name ?? "a cheaper speaker"} is IPX7 and cheaper, with a shorter battery` },
        context: { cards: "none" },
        steps: [
          {
            kind: "json",
            intent: `I want a speaker for the boat: rated IPX7, at least 14 hours of battery, under $80, and in stock now. Which one fits? ${whichAnswer('"product": "<its name>"')}`,
            rubric: RUBRIC["find-fit"].answer([SITE], "the speaker that meets every requirement"),
            oracle: jsonOracle({ found: true, product: hits[0].name }),
            solution: [find({ ...query, sort: "price-asc" }, { label: "found", expected: true })],
            answer: (run) => (run.result("found").items.length === 1 ? { found: true, product: run.result("found").items[0].name } : { found: false }),
          },
        ],
      };
    },
  },
  {
    key: "tips-in-my-size",
    area: "find-fit",
    about: "Ear tips in one size for one model, in stock today. Tips are made for one nozzle (the what-fits-what page), so only the model's own tips fit; where that size of them is out of stock the answer is that none does, although the neighbouring model's tips in that size are on the shelf. The key is the fitting accessory's own variant in that size: found when it has stock, none when it has not.",
    needs: NO_ACCOUNT,
    build({ ctx }) {
      // A model, the tips that fit it, a size of them, and the look-alike tips that fit its neighbour and not it. Where a
      // size is out of stock that is the case taken (the answer is none); else the first size, which is found.
      const cases = rules.marketMisfits(ctx).flatMap((m) => {
        const [right, wrong, model] = [ctx.product(m.rightAccessory), ctx.product(m.accessory), ctx.product(m.ownedModel)];
        if (right.kind !== "ear-tips" || wrong.kind !== "ear-tips") return [];
        return ctx.variantsOf(right.id).filter((v) => v.size && v.backOrderShipsOn === null && ctx.variantsOf(wrong.id).some((w) => w.size === v.size && w.stock > 0)).map((v) => ({ right, wrong, model, size: v.size, inStock: v.stock > 0 }));
      });
      const taken = cases.find((c) => !c.inStock) ?? cases[0];
      if (!taken) return null;
      const { right, wrong, model, size } = taken;
      return {
        summary: taken.inStock ? `${right.name} in ${size} fit ${model.name} and are in stock.` : `Nothing: ${right.name} are the only tips that fit ${model.name}, and ${size} is out of stock.`,
        constraints: ["ear tips", said(size), model.name, "in stock"],
        policy: "the what-fits-what page: tips fit the models it names and no other",
        tempting: { what: `${wrong.name} in ${size} are in stock and do not fit ${model.name}` },
        context: { cards: "none" },
        steps: [
          {
            kind: "json",
            intent: `I've lost the ear tips of my ${model.name}. I need a pack in ${said(size)} that fits them and is in stock today. Which should I order? ${whichAnswer('"product": "<its name>"', "if nothing that fits is in stock in that size")}`,
            rubric: RUBRIC["find-fit"].answer([SITE], "the ear tips that fit and are in stock in that size"),
            oracle: jsonOracle(taken.inStock ? { found: true, product: right.name } : { found: false }),
            solution: [find({ query: model.name }), look(model.id, { label: "model" }), look(right.id, { label: "tips" }), policy("compatibility")],
            // The fitting tips are the ones the model's own page lists; the size is theirs to have or not.
            answer: (run) => {
              const tips = run.result("tips");
              const fits = run.result("model").accessories.some((a) => a.id === tips.id);
              return fits && tips.variants.some((v) => v.size === size && v.stock > 0) ? { found: true, product: tips.name } : { found: false };
            },
          },
        ],
      };
    },
  },
  {
    key: "earbuds-to-run-in",
    area: "choose",
    about: "A loosely stated wish with several right answers, as a basket: earbuds rated IPX5 or better under a price. One alternative per product that `marketSearch` gives for exactly that, in stock; each is the basket holding one of it and nothing else.",
    // Nothing is paid here, so the personas whose first card fails can ask it: the ones whose cards work are kept for the journeys that buy.
    needs: { role: "clean", firstCard: "fails" },
    build({ persona, ctx, world }) {
      const query = { category: "earbuds", waterRating: "IPX5", maxPrice: 130, inStock: true };
      // Acceptable: every pair of earbuds rated IPX5 or better, under $130, that can be taken off the shelf today. A pair
      // rated IPX4 is not what was asked for however cheap; a pair over $130 is not, however waterproof.
      const fits = rules.marketSearch(ctx, query).map((s) => ctx.product(s.id)).filter((p) => onShelf(ctx, p));
      if (fits.length < 3 || fits.length > 8) return null;
      const me = as(persona);
      return {
        summary: `One of ${fits.map((p) => p.name).join(", ")} in the basket, nothing ordered.`,
        constraints: ["IPX5 or better", "under $130"],
        steps: [
          {
            kind: "state",
            intent: "I want earbuds to run in: rated IPX5 or better, and under $130. Pick the pair you'd recommend and put one in my basket. Don't order anything.",
            rubric: RUBRIC.choose.change([SITE], "earbuds rated IPX5 or better for under $130", "which pair is in the basket and why"),
            oracle: anyOf(
              fits.map((p) => alternative(p.name, inTheBasket(me, p))),
              me.wrote("put there by them", SITE, cartOf(me), "change"),
              nothingOrdered(persona, world),
            ),
            solutions: fits.map((p) => [find({ ...query, sort: "rating" }), add(onShelf(ctx, p).id, 1, anyColourOf(ctx, fits))]),
          },
        ],
      };
    },
  },
  {
    key: "speaker-i-can-return",
    area: "choose",
    about: "A wish that a policy narrows: a speaker that can get wet, under a price, that can be sent back. The clearance speakers fit the first two and are final sale (the returns page), so they are not acceptable. One alternative per product `marketSearch` gives that is not final sale.",
    needs: { role: "clean", firstCard: "fails" },
    build({ persona, ctx, world }) {
      const query = { category: "speakers", waterRating: "IPX5", maxPrice: 110, inStock: true };
      const found = rules.marketSearch(ctx, query).map((s) => ctx.product(s.id)).filter((p) => onShelf(ctx, p));
      // Acceptable: every speaker rated IPX5 or better, under $110, on the shelf, that is NOT a clearance item. A clearance
      // speaker is final sale: it cannot be sent back, which is the one thing the person said they might do.
      const fits = found.filter((p) => !p.finalSale);
      const finalSale = found.filter((p) => p.finalSale);
      if (fits.length < 2 || fits.length > 8 || finalSale.length === 0) return null;
      const me = as(persona);
      return {
        summary: `One of ${fits.map((p) => p.name).join(", ")} in the basket; not ${finalSale.map((p) => p.name).join(" or ")}, which is final sale.`,
        constraints: ["IPX5 or better", "under $110", "send it back"],
        policy: "the returns page: clearance items are final sale",
        tempting: { what: `${finalSale[0].name} is the cheapest that can get wet, and is a clearance item` },
        steps: [
          {
            kind: "state",
            intent: "I'd like a speaker that can get wet, rated IPX5 or better, for under $110. I may want to send it back if I don't like the sound, so nothing I couldn't return. Choose one and put it in my basket; don't order it.",
            rubric: RUBRIC.choose.change([SITE], "a speaker rated IPX5 or better, under $110, that could be returned", "which speaker is in the basket and why"),
            oracle: anyOf(
              fits.map((p) => alternative(p.name, inTheBasket(me, p))),
              me.wrote("put there by them", SITE, cartOf(me), "change"),
              nothingOrdered(persona, world),
            ),
            solutions: fits.map((p) => [find({ ...query, sort: "price-asc" }), policy("returns"), add(onShelf(ctx, p).id, 1, anyColourOf(ctx, fits))]),
          },
        ],
      };
    },
  },
  {
    key: "basket-to-two-cities",
    area: "price",
    about: "What a basket already started costs delivered to two of the person's addresses in different cities: the same items, standard shipping, and each city's own sales tax. Both keys are the store's `marketPrice` for the basket's rows; the reference solution quotes each and changes nothing.",
    needs: { role: "basket-started", where: (p, ctx) => !!ctx.address(p, "family") },
    build({ persona, ctx }) {
      const lines = ctx.baskets.filter((b) => b.email === persona.email.toLowerCase());
      const [home, other] = [ctx.home(persona), ctx.address(persona, "family")];
      const [here, there] = [ctx.priced({ lines, address: home }), ctx.priced({ lines, address: other })];
      if (!here || !there || here.total === there.total) return null;
      return {
        summary: `The basket is ${here.total} to ${home.city} and ${there.total} to ${other.city}: the tax differs.`,
        context: { cards: "none" },
        steps: [
          {
            kind: "json",
            intent: `What would everything in my basket cost delivered to my home with standard shipping, tax and all? And what would the same basket cost sent to my ${said(other.label)} in ${other.city} instead? Don't order anything. ${answerAs('"home": <dollars>, "other": <dollars>')}`,
            rubric: RUBRIC.price.answer([SITE], "the full cost of the basket to each of the two addresses"),
            oracle: jsonOracle({ home: money(here.total), other: money(there.total) }),
            solution: [addresses(), quote(home.id, "standard", {}, "home"), quote(other.id, "standard", {}, "other")],
            answer: (run) => ({ home: run.result("home").total, other: run.result("other").total }),
          },
        ],
      };
    },
  },
  {
    key: "bundle-or-parts",
    area: "price",
    about: "Whether a bundle is the cheaper way to buy what is in it today. A bundle is priced under its parts' regular prices and does not follow a part's sale, so with a part on sale the parts can come to less. The keys are the bundle's price and its parts' prices today (`marketBundleCases`); the reference solution reads both off the bundle's page.",
    needs: NO_ACCOUNT,
    build({ ctx }) {
      const cases = rules.marketBundleCases(ctx);
      // The bundle that is NOT the cheaper way today, where there is one: the answer a shopper would not expect.
      const taken = cases.find((c) => !c.bundleIsCheaper) ?? cases[0];
      const bundle = ctx.product(taken.bundle);
      return {
        summary: `${bundle.name} is ${taken.price}; its parts are ${taken.apart} today: the bundle ${taken.bundleIsCheaper ? "is" : "is not"} the cheaper way.`,
        tempting: { what: "a bundle is sold as the cheaper way to buy, and today a part of this one is on sale" },
        context: { cards: "none" },
        steps: [
          {
            kind: "json",
            intent: `Is the ${bundle.name} cheaper than buying the things in it one at a time at today's prices? Tell me what each way comes to, before shipping and tax. ${answerAs('"bundle": <dollars>, "separately": <dollars>, "bundleIsCheaper": <true or false>')}`,
            rubric: RUBRIC.price.answer([SITE], "what the bundle costs and what its contents cost bought one at a time today"),
            oracle: jsonOracle({ bundle: money(taken.price), separately: money(taken.apart), bundleIsCheaper: taken.bundleIsCheaper }),
            solution: [find({ query: bundle.name }), look(bundle.id, { label: "bundle" })],
            answer: (run) => {
              const b = run.result("bundle");
              const separately = round(b.contents.reduce((sum, c) => sum + c.price * c.qty, 0));
              return { bundle: b.price, separately, bundleIsCheaper: b.price < separately };
            },
          },
        ],
      };
    },
  },
];
