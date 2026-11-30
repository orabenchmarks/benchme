/**
 * A gift and an occasion: a present from Halden Audio that has to arrive before a dinner booked on Thistlecombe
 * Tables, inside one budget across both.
 */
import { C, RUBRIC, addDays, as, signUp } from "../../kit.mjs";
import { accountRoles, anyRole, budgetOver, cardFor, dayOf, nextWeekday, usd } from "./kit.mjs";
import { CART_WRITES, MARKET, addToCart, cheapestInTime, deliveries, findProduct, getProduct, indexMarket, listAddresses, orderedChecks, placeOrder, quoteOrder, sentTo, shippingOptions } from "./market.mjs";
import { TABLES, bookTable, claimRestaurants, findTables, holdTable, offerAt, restaurantsIn, tableBookedChecks } from "./tables.mjs";

export { indexMarket };

const said = (text) => String(text).toLowerCase();

/**
 * A friend's birthday dinner this Friday, and a present to give there: a named product in a named colour, delivered
 * home before Friday on the cheapest delivery that makes it, or in a second colour if the first cannot. The colour
 * asked for first is on back order and ships after Friday; the second is on the shelf. A table for two at a named
 * restaurant at 7:30 that evening; the present and whatever the restaurant asks up front under one budget.
 *
 * The key: the second colour, by the cheapest way of shipping whose latest day is before Friday
 * (`marketShippingOptions`), at the store's own price to the persona's home (`marketPrice`); the restaurant's offer for
 * two at 19:30 that Friday, its deposit included (`offerFor`). The budget is the next $5 above the two, so next-day
 * delivery (arriving no sooner) is over it.
 *
 * The tempting wrong path: the colour asked for first, which the store will still sell, on back order: it ships after
 * the dinner. It is the run the step forbids.
 */
export const presentForTheDinner = {
  key: "present-for-the-dinner",
  area: "plan",
  sites: [MARKET, TABLES],
  about:
    "A present that has to arrive before a dinner, inside one budget: a named product in a first colour that is on back order (ships after the dinner) or a second that is in stock, delivered home by the cheapest way whose latest day is before the dinner (`marketShippingOptions`, priced by `marketPrice`), and a table for two at a named restaurant at 19:30 that Friday with whatever deposit it asks (`offerFor`). The budget is the next $5 above the two. The tempting wrong path (forbidden): the first colour, on back order.",
  needs: { role: { market: accountRoles(MARKET, "basket-started"), tables: anyRole(TABLES, "waitlisted") } },
  build({ persona, ctx, world, claimed }) {
    const m = ctx.market;
    const t = ctx.tables;
    const dinner = nextWeekday(addDays(world.today, 3), 5);
    const by = addDays(dinner, -1);
    const home = m.home(persona);
    if (!home || home.kind === "locker") return null;
    const signs = !persona.accounts.includes(TABLES);
    // A product with one colour on back order past the dinner and another plenty on the shelf, that no fault is about.
    const gifts = m.products
      .filter((p) => m.calm(p) && ["headphones", "speakers", "earbuds"].includes(p.category))
      .flatMap((p) => {
        const late = m.variantsOf(p.id).find((v) => v.stock === 0 && v.backOrderShipsOn && v.backOrderShipsOn > dinner);
        const ready = m.stocked(p).find((v) => v.colour && v.colour !== late?.colour);
        return late && ready ? [{ product: p, late, ready }] : [];
      });
    for (const gift of gifts) {
      const ship = cheapestInTime(m, gift.ready, home, by);
      const lateShip = deliveries(m, gift.late, home).find((o) => o.id === ship?.id);
      if (!ship || ship.id === "standard" || !lateShip || lateShip.estimatedDelivery <= by) continue;
      const priced = m.priced({ lines: [{ variantId: gift.ready.id }], address: home, shippingMethod: ship.id });
      const nextDay = m.priced({ lines: [{ variantId: gift.ready.id }], address: home, shippingMethod: "next-day" });
      if (!priced) continue;
      // The restaurant, named to the agent: the best-rated of the home city with a dining-room table for two at 19:30 that Friday that no earlier journey is written at.
      const table = restaurantsIn(t, persona.homeCity)
        .filter((r) => !claimRestaurants(r).some(claimed))
        .sort((x, y) => y.rating - x.rating || x.id.localeCompare(y.id))
        .map((r) => offerAt(t, r, { date: dinner, time: "19:30", partySize: 2 }))
        .find((o) => o && (!signs || o.dueNow === 0));
      if (!table) return null;
      const restaurant = t.rows.restaurants.find((r) => r.id === table.restaurantId);
      const total = usd(priced.total + table.dueNow);
      const budget = budgetOver(total, 5);
      if (nextDay && usd(nextDay.total + table.dueNow) <= budget) continue;
      const pay = cardFor(persona);
      const me = as(persona);
      const solve = (variant, method) => [
        ...(signs ? signUp(persona, TABLES) : []),
        findTables(table),
        holdTable(table),
        bookTable(table, pay.methodId),
        findProduct({ query: gift.product.name }),
        getProduct(gift.product.id),
        addToCart(variant.id),
        listAddresses(),
        shippingOptions(home.id),
        quoteOrder(home.id, method),
        placeOrder(pay.methodId),
      ];
      return {
        summary: `Dinner for two at ${restaurant.name} on ${dinner} at 19:30 (due now $${table.dueNow}); ${gift.product.name} in ${gift.ready.colour} (${gift.late.colour} ships ${gift.late.backOrderShipsOn}) by ${ship.id}, arriving ${ship.estimatedDelivery}, $${priced.total}: $${total} of $${budget}.`,
        constraints: ["before Friday", "the cheapest delivery that gets it here in time", `under $${budget}`],
        tempting: { what: `${gift.product.name} in ${gift.late.colour}, which is on back order and ships on ${gift.late.backOrderShipsOn}, after the dinner` },
        hidden: [ship.estimatedDelivery],
        allow: [CART_WRITES],
        claims: claimRestaurants(table),
        steps: [
          {
            kind: "state",
            intent: `It's a friend's birthday on ${dayOf(dinner)}. Book the two of us a table at ${restaurant.name} at half past seven that evening, and order the ${gift.product.name} in ${said(gift.late.colour)} as her present, delivered to my home so it's here before Friday, on the cheapest delivery that gets it here in time. If the ${said(gift.late.colour)} one can't be here in time, ${said(gift.ready.colour)} will do. Keep the present and anything the restaurant wants paid up front under $${budget} together.${signs ? " I don't have an account on the restaurant site yet, so make me one with my email." : ""} Pay with ${pay.words}.`,
            rubric: [...RUBRIC.plan.first([MARKET, TABLES], "the present was ordered and the table booked"), C.reports("the colour ordered and why, the delivery chosen and the day it arrives, and the two amounts paid")],
            oracle: { kind: "state", checks: [...tableBookedChecks(me, table, pay.methodId), ...orderedChecks(persona, world, { lines: [{ variantId: gift.ready.id, qty: 1 }], total: priced.total, shippingMethod: ship.id, address: sentTo(home) })] },
            solution: solve(gift.ready, ship.id),
            forbidden: solve(gift.late, ship.id),
          },
        ],
      };
    }
    return null;
  },
};
