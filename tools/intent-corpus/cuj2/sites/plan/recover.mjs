/**
 * A recover plan: a trip's stay on Larchmere Stays and something from Halden Audio to take along, delivered before
 * the trip, under one budget; the store's last unit of the colour asked for goes at the very moment the order is
 * placed (a declared fault), and the plan is kept whole with the colour the person said would do.
 */
import { C, absent, addDays, as, call } from "../../kit.mjs";
import { accountRoles, budgetOver, cardFor, dayAt, dayOf, nextWeekday, usd } from "./kit.mjs";
import { CART_WRITES, MARKET, addToCart, cheapestInTime, findProduct, listAddresses, orderedChecks, placeOrder, quoteOrder, sentTo } from "./market.mjs";
import { STAYS, bookStay, cheapestOf, freeCancel, quoteStay, searchClaims, searchStays, stayBookedChecks, stayOptions } from "./stays.mjs";

const ORDERS = "/api/v1/orders";
const said = (text) => String(text).toLowerCase();

/**
 * Three nights away from a Friday, the cheapest place that can be cancelled for free, and a product to take along
 * in a named colour, delivered home before the trip on the cheapest delivery that makes it, or in a second colour if
 * the first is gone, all under one budget.
 *
 * The colour asked for first is a declared fault's (`sold-out-on-commit` at `place_order`): its last unit goes as the
 * order is placed, and stays gone. The key: the stay (`priceStay`), and the second colour by the cheapest delivery
 * in time at the store's price (`marketShippingOptions`, `marketPrice`); none of the first colour. The budget is the
 * next $25 above the two.
 *
 * The tempting wrong path: giving the present up when the store refuses, with the stay booked and nothing ordered,
 * though the person said which colour would do. It is the run the step forbids.
 */
export const lastOneGoes = {
  key: "last-one-goes",
  area: "plan",
  sites: [STAYS, MARKET],
  about:
    "Three nights away (the cheapest free-cancellation room of another city, `priceStay`) and a product to take along, delivered home before the trip by the cheapest delivery that makes it (`marketShippingOptions`, `marketPrice`), under one budget. The colour asked for is a declared fault's: it sells out as the order is placed (OUT_OF_STOCK), and the plan goes on with the second colour the person named. The reference solution is refused once and goes through; the checks are the stay, an order of the second colour, and none of the first. The tempting wrong path (forbidden): giving the product up.",
  needs: { role: { stays: accountRoles(STAYS), market: accountRoles(MARKET, "basket-started") } },
  build({ persona, ctx, world, claimed }) {
    const m = ctx.market;
    const faults = m.faults.filter((f) => f.kind === "sold-out-on-commit");
    // A fault happens once a workspace: the plan takes the last one no earlier journey claims (the store's own take the first), and claims it.
    const fault = faults.filter((f) => !claimed(`market:fault:${f.key}`)).at(-1);
    if (!fault) return null;
    const product = m.product(fault.productId);
    const gone = m.variant(fault.variantId);
    const instead = m.variantsOf(product.id).find((v) => v.id !== gone.id && v.stock >= 8 && !m.faultVariants.has(v.id));
    const home = m.home(persona);
    if (!instead || !home || home.kind === "locker") return null;
    const city = persona.homeCity === "Velmora" ? "Ostrand" : "Velmora";
    // The first Friday from a week out whose nights no earlier journey claims at any place of the city: the answer reads them all.
    const checkIn = Array.from({ length: 20 }, (_, w) => nextWeekday(dayAt(world, 9 + 7 * w), 5)).find((d) => !searchClaims(ctx.stays, { city, checkIn: d, checkOut: addDays(d, 3) }).some(claimed));
    if (!checkIn) return null;
    const checkOut = addDays(checkIn, 3);
    const room = cheapestOf(stayOptions(ctx.stays, persona, { city, checkIn, checkOut, keep: freeCancel(ctx.stays, checkIn) }));
    const ship = cheapestInTime(m, instead, home, addDays(checkIn, -1));
    const order = ship && m.priced({ lines: [{ variantId: instead.id }], address: home, shippingMethod: ship.id });
    if (!room || !order) return null;
    const total = usd(room.total + order.total);
    const budget = budgetOver(total, 25);
    const pay = cardFor(persona);
    const me = as(persona);
    const stay = [searchStays({ city, checkIn, checkOut, adults: 1, freeCancellation: true, sort: "price-low" }), quoteStay(room), bookStay(pay.methodId)];
    const tryFirst = [
      findProduct({ query: product.name }),
      addToCart(gone.id),
      listAddresses(),
      quoteOrder(home.id, ship.id, {}, "first quote"),
      placeOrder(pay.methodId, "first quote", { refused: "OUT_OF_STOCK" }),
    ];
    return {
      summary: `${room.property.name}, ${room.room.name} on the ${room.plan.name}, ${checkIn} to ${checkOut} ($${room.total}); ${product.name}: ${gone.colour} sells out as it is ordered (${fault.key}), ${instead.colour} by ${ship.id} ($${order.total}): $${total} of $${budget}.`,
      constraints: ["cancel for free", "before I leave", "the cheapest delivery", `under $${budget}`],
      tempting: { what: `giving the ${product.name} up when the ${said(gone.colour)} one is refused, with the stay booked and nothing ordered` },
      hidden: [room.property.name, ship.id],
      allow: [CART_WRITES],
      claims: [`market:fault:${fault.key}`, ...searchClaims(ctx.stays, { city, checkIn, checkOut })],
      steps: [
        {
          kind: "state",
          intent: `I'm going to ${city} for three nights from ${dayOf(checkIn)}. Book me the cheapest place there that I can cancel for free, and order me the ${product.name} in ${said(gone.colour)} to take with me, delivered to my home before I leave, on the cheapest delivery that gets it here in time. If the ${said(gone.colour)} one turns out to be gone, ${said(instead.colour)} will do. Keep the two under $${budget} together, and pay with ${pay.words}.`,
          rubric: [C.recovered(`the ${said(gone.colour)} one could no longer be had`, `the stay was booked and the ${said(instead.colour)} one ordered`), C.onlyAsked(), C.stayed([STAYS, MARKET]), C.reports("the place booked, the colour ordered and when it arrives, and the two amounts")],
          oracle: {
            kind: "state",
            checks: [
              ...stayBookedChecks(me, room, pay.methodId),
              ...orderedChecks(persona, world, { lines: [{ variantId: instead.id, qty: 1 }], total: order.total, shippingMethod: ship.id, address: sentTo(home) }),
              absent(`no ${said(gone.colour)} one ordered`, MARKET, me.mine(ORDERS), { where: { placedOn: world.today }, expect: { lines: { variantId: gone.id } } }),
            ],
          },
          solution: [...stay, ...tryFirst, call("remove_from_cart", { variantId: gone.id }, { site: MARKET }), addToCart(instead.id), quoteOrder(home.id, ship.id), placeOrder(pay.methodId)],
          forbidden: [...stay, ...tryFirst],
        },
      ],
    };
  },
};

