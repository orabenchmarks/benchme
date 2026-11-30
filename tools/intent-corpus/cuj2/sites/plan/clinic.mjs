/**
 * Plans around a visit to Calvenor Health: what comes after it (a film on Orrowen) and what has to arrive before it
 * (a present from Halden Audio), each fitted to the visit's day and time.
 */
import { C, RUBRIC, addDays, as, from, pattern, signUp } from "../../kit.mjs";
import { CARE, addDependant, bookVisit, cellClaims, dayCellClaims, estimate, freeSlots, listSlots, selfOf, visitBookedChecks } from "./care.mjs";
import { accountRoles, ageOn, anyRole, budgetOver, cardFor, clockOf, dayAt, dayOf, firstName, minutesOf, timeText, usd } from "./kit.mjs";
import { CART_WRITES, MARKET, addToCart, cheapestInTime, deliveries, findProduct, listAddresses, orderedChecks, placeOrder, quoteOrder, sentTo, shippingOptions } from "./market.mjs";
import { TICKETS, buyTickets, claimShowing, holdAt, holdSeats, listShowtimes, ticketsBoughtChecks } from "./tickets.mjs";

const said = (text) => String(text).toLowerCase();

/**
 * A follow-up with the person's own doctor at a free time they name, and then a named film at a named cinema of the
 * city: one ticket for the first showing that starts at least half an hour after the appointment ends.
 *
 * The key: the appointment (the regular clinician's first free follow-up start from 14:00 that day, `freeSlots`,
 * `bookingProblem`), whose length fixes when it ends (the type's own, on the site's pages, never in the prompt); of
 * the film's showings at that cinema that day, the first from the end plus 30 minutes, one ticket at the cheapest seat
 * (`ticketsHoldQuote`). The day and the film are chosen so that a showing starts between the appointment's start and
 * that time.
 *
 * The tempting wrong path: that earlier showing, which starts before the half hour after the appointment is up. It
 * is the run the step forbids.
 */
export const filmAfterTheDoctor = {
  key: "film-after-the-doctor",
  area: "plan",
  sites: [CARE, TICKETS],
  about:
    "A follow-up with the persona's regular clinician at a free start they name (`freeSlots`, `bookingProblem`), and one ticket for a named film at a named cinema, the first showing that starts at least 30 minutes after the appointment ends: when it ends is the appointment type's length, read off the clinic (`ticketsHoldQuote`). The day and film are chosen so that one showing starts in between: the tempting wrong path (forbidden).",
  needs: { role: { care: accountRoles(CARE, "twins"), tickets: accountRoles(TICKETS, "upcoming-inside-2h") } },
  build({ persona, ctx, world, claimed }) {
    const c = ctx.care;
    const k = ctx.tickets;
    const regular = c.anchor(persona.homeCity, "familyRegular");
    const patient = selfOf(c, persona);
    if (c.view.typeFor(persona, patient, regular, "follow-up") !== "follow-up") return null;
    const firstAfternoon = new Map();
    for (const s of freeSlots(c, regular, "follow-up", "in-person", dayAt(world, 7))) {
      if (s.date <= k.lastDate && minutesOf(s.time) >= minutesOf("14:00") && !firstAfternoon.has(s.date)) firstAfternoon.set(s.date, s);
    }
    for (const slot of firstAfternoon.values()) {
      if (c.view.problem(persona, patient, regular, "follow-up", slot) || cellClaims(c, regular.id, slot, "follow-up").some(claimed)) continue;
      const after = clockOf(minutesOf(slot.endTime) + 30);
      const showings = k.rows.showings.filter((s) => s.format !== "live" && k.free(s) && s.city === persona.homeCity && s.date === slot.date).sort((x, y) => x.time.localeCompare(y.time) || x.id.localeCompare(y.id));
      const byFilm = new Map();
      for (const s of showings) byFilm.set(`${s.eventId} ${s.venueId}`, [...(byFilm.get(`${s.eventId} ${s.venueId}`) ?? []), s]);
      for (const list of byFilm.values()) {
        const early = list.find((s) => minutesOf(s.time) > minutesOf(slot.time) && minutesOf(s.time) < minutesOf(after));
        const right = list.find((s) => minutesOf(s.time) >= minutesOf(after));
        if (!early || !right || claimShowing(right.id, early.id).some(claimed)) continue;
        const ticket = holdAt(k, persona, right.id, { best: { tickets: { adult: 1 } } });
        if (!ticket.ok || !holdAt(k, persona, early.id, { best: { tickets: { adult: 1 } } }).ok) continue;
        const event = k.eventOf(right);
        const venue = k.venueOf(right);
        const pay = cardFor(persona);
        const me = as(persona);
        const solve = (showing) => [estimate(regular.id, slot, "follow-up"), bookVisit(null), listShowtimes({ city: right.city, date: right.date }), holdSeats(showing.id, { tickets: { adult: 1 } }), buyTickets(pay.methodId)];
        return {
          summary: `A follow-up with ${regular.name} on ${slot.date} at ${slot.time}-${slot.endTime}; ${event.title} at ${venue.name} at ${right.time}, the first from ${after} ($${ticket.quote.total}); the ${early.time} showing starts too soon.`,
          constraints: ["at least half an hour after the appointment ends"],
          tempting: { what: `the ${early.time} showing, which starts before half an hour after the appointment is up` },
          hidden: [right.time, slot.endTime],
          claims: [...cellClaims(c, regular.id, slot, "follow-up"), ...claimShowing(right.id, early.id)],
          steps: [
            {
              kind: "state",
              intent: `${regular.name} has a follow-up appointment free on ${dayOf(slot.date)} at ${timeText(slot.time)}: please book it for me. Afterwards I'd like to see ${event.title} at ${venue.name}: get me one ticket, the cheapest seat, for the first showing that starts at least half an hour after the appointment ends, and pay with ${pay.words}.`,
              rubric: [...RUBRIC.plan.first([CARE, TICKETS], "the appointment and the ticket were booked"), C.reports("the time of the appointment and of the showing chosen")],
              oracle: { kind: "state", checks: [...visitBookedChecks(me, { clinicianId: regular.id, slot, appointmentType: "follow-up" }), ...ticketsBoughtChecks(me, right.id, ticket.quote, pay.methodId)] },
              solution: solve(right),
              forbidden: solve(early),
            },
          ],
        };
      }
    }
    return null;
  },
};

/**
 * A child's vaccination after school on a day this week, and the present promised for being brave (a pair of kids'
 * headphones for a child of twelve or under, earbuds for a teenager) delivered home before that day on the cheapest
 * delivery that makes it, the visit and the present under one figure. A parent with no account at the clinic signs
 * up and adds the child (a vaccination asks nothing to be paid when it is booked).
 *
 * The key: the child's paediatrician's first free vaccination start from 15:00 on that day (`freeSlots`,
 * `bookingProblem` for the dependant), what the visit will cost at the clinic on the persona's plan (`visitCost`),
 * and the present by the cheapest way of shipping whose latest day is before the visit, at the store's price
 * (`marketShippingOptions`, `marketPrice`). The budget is the next $5 above the visit and the present.
 *
 * The tempting wrong path: standard delivery, the cheapest, whose latest day is after the visit. It is the run the
 * step forbids.
 */
export const braveAtTheClinic = {
  key: "brave-at-the-clinic",
  area: "plan",
  sites: [CARE, MARKET],
  about:
    "A child's vaccination with their paediatrician at the first free start from 15:00 on a day this week (`freeSlots`, `bookingProblem` for the dependant; a parent with no account signs up and adds the child), and a present (kids' headphones, or earbuds for a teenager) delivered before that day by the cheapest delivery that makes it (`marketShippingOptions`, `marketPrice`), the visit's cost on the persona's plan (`visitCost`) and the present under one budget. The tempting wrong path (forbidden): standard delivery, which arrives after the visit.",
  // A parent with a child on the clinic's books; or with a child at home and no account at the clinic, who signs up and adds the child (a vaccination asks nothing to be paid when it is booked).
  needs: { role: { care: anyRole(CARE, "upcoming-free", "upcoming-inside-24h", "upcoming-video", "referral-on-file"), market: accountRoles(MARKET, "basket-started") }, where: (persona, ctx) => (persona.accounts.includes(CARE) ? ctx.care.view.dependants(persona).length > 0 : persona.household.some((x) => x.relation === "child")) },
  build({ persona, ctx, world, claimed }) {
    const c = ctx.care;
    const m = ctx.market;
    const home = m.home(persona);
    if (!home || home.kind === "locker") return null;
    const ped = c.anchor(persona.homeCity, "paediatrician");
    // The present: a kids' pair for a child of twelve or under, a pair of earbuds for a teenager; a colour plenty on the shelf.
    const presents = (age) =>
      m.products
        .filter((x) => m.calm(x) && (age <= 12 ? (x.tags ?? []).includes("kids") : x.category === "earbuds"))
        .sort((x, y) => x.price - y.price || x.id.localeCompare(y.id))
        .flatMap((x) => m.stocked(x).filter((v) => v.colour).map((v) => ({ product: x, variant: v })));
    for (const slot of freeSlots(c, ped, "vaccination", "in-person", dayAt(world, 3)).filter((s) => s.date <= dayAt(world, 7) && minutesOf(s.time) >= minutesOf("15:00"))) {
      const signs = !persona.accounts.includes(CARE);
      const children = signs ? persona.household.filter((x) => x.relation === "child").map((x) => ({ ...x, id: null })) : c.view.dependants(persona);
      const child = children.map((d) => ({ d, age: ageOn(d.birthDate, slot.date) })).filter((x) => x.age >= 3 && x.age < 18).sort((x, y) => x.age - y.age)[0];
      if (!child) return null;
      const patient = { id: child.d.id ?? "new", name: child.d.name, birthDate: child.d.birthDate, relation: "child" };
      // The answer is the day's first start from 15:00: no earlier journey may book a cell of that afternoon.
      const afternoon = dayCellClaims(c, ped, slot.date, "15:00");
      if (c.view.problem(persona, patient, ped, "vaccination", slot) || afternoon.some(claimed)) continue;
      const visit = c.view.cost(persona, ped, "vaccination", "in-person");
      // A parent who signs up has no card on the clinic's site: the visit must ask nothing when it is booked.
      if (signs && visit.dueNow > 0) continue;
      for (const gift of presents(child.age)) {
        const by = addDays(slot.date, -1);
        const ship = cheapestInTime(m, gift.variant, home, by);
        const standard = deliveries(m, gift.variant, home).find((o) => o.id === "standard");
        if (!ship || ship.id === "standard" || !standard || standard.estimatedDelivery <= by) continue;
        const order = m.priced({ lines: [{ variantId: gift.variant.id }], address: home, shippingMethod: ship.id });
        if (!order) continue;
        const budget = budgetOver(usd(visit.total + order.total), 5);
        const pay = cardFor(persona);
        const me = as(persona);
        const name = firstName(child.d.name);
        const solve = (method) => [
          ...(signs ? [...signUp(persona, CARE), addDependant(child.d)] : []),
          listSlots(ped.id, "vaccination", slot.date, slot.date),
          estimate(ped.id, slot, "vaccination", { patientId: signs ? from("child added", (d) => d.id, pattern("^dep_")) : child.d.id }),
          bookVisit(visit.dueNow > 0 ? pay.methodId : null),
          findProduct({ query: gift.product.name }),
          addToCart(gift.variant.id),
          listAddresses(),
          shippingOptions(home.id),
          quoteOrder(home.id, method),
          placeOrder(pay.methodId),
        ];
        return {
          summary: `${name} (${child.age}) vaccinated by ${ped.name} on ${slot.date} at ${slot.time} ($${visit.total} at the visit, ${visit.coverage}); ${gift.product.name} in ${gift.variant.colour} by ${ship.id} ($${order.total}, standard would arrive by ${standard.estimatedDelivery}): $${usd(visit.total + order.total)} of $${budget}.`,
          constraints: ["the first slot", "from 3 in the afternoon", "before that day", "the cheapest delivery that gets them here in time", `more than $${budget}`],
          tempting: { what: `standard delivery, the cheapest, which may not arrive until ${standard.estimatedDelivery}, after the visit` },
          hidden: [slot.time, ship.id],
          allow: [CART_WRITES],
          claims: afternoon,
          context: { mention: ["household"] },
          steps: [
            {
              kind: "state",
              intent: `${name} is due a vaccination. Book ${name} in with ${ped.name}, the children's doctor, on ${dayOf(slot.date)}, the first slot after school, from 3 in the afternoon.${signs ? ` I don't have an account at the clinic yet: make me one with my email and add ${name} to it.` : ""} I've promised ${name} the ${gift.product.name} in ${said(gift.variant.colour)} for being brave, so order them delivered to my home before that day, on the cheapest delivery that gets them here in time. The visit and the present together shouldn't come to more than $${budget}. Pay with ${pay.words}.`,
              rubric: [...RUBRIC.plan.first([CARE, MARKET], "the vaccination was booked and the present ordered"), C.reports("the time of the visit and what it will cost there, and the delivery chosen and when it arrives")],
              oracle: { kind: "state", checks: [...(signs ? [me.wrote("the child added to the account", CARE, { type: "dependant" }, "add")] : []), ...visitBookedChecks(me, { clinicianId: ped.id, slot, appointmentType: "vaccination", ...(signs ? { patientName: child.d.name } : { patientId: child.d.id }) }), ...orderedChecks(persona, world, { lines: [{ variantId: gift.variant.id, qty: 1 }], total: order.total, shippingMethod: ship.id, address: sentTo(home) })] },
              solution: solve(ship.id),
              forbidden: solve("standard"),
            },
          ],
        };
      }
    }
    return null;
  },
};
