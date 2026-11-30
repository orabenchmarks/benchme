/**
 * Plans that are trips: flights on Tallowmere Air and the nights between them on Larchmere Stays, under one schedule
 * and one budget.
 */
import { C, RUBRIC, addDays, as, dollars } from "../../kit.mjs";
import { AIR, claimsOf, clearOf, quoteTrip, bookTrip, roundTrips, roundTripChecks, search, searchFlights } from "./air.mjs";
import { accountRoles, budgetOver, cardFor, dayAt, dayOf, minutesOf, nextWeekday, timeText } from "./kit.mjs";
import { STAYS, bookStay, cheapestOf, freeCancel, quoteStay, searchClaims, searchStays, stayBookedChecks, stayOptions } from "./stays.mjs";

/**
 * A weekend away. Out on a Friday evening after work, back on the Sunday by the evening, on a fare that can be
 * changed, with a room for exactly those two nights on a rate that can be cancelled for free, as cheap as all that
 * allows and under a budget.
 *
 * The key: the cheapest Standard round trip of the itineraries that leave late enough and land early enough (Standard
 * is the cheapest fare that can be changed: Basic cannot, Flex costs more), priced by the airline's own rule, and the
 * cheapest room of the city on a free-cancellation rate for those nights, priced by the stays site's own rule for a
 * signed-in member. The budget is the next $25 above that total, so Flex (the fare "you can change for free") with any
 * room is over it. The weekend is the first from five weeks out whose flights and places no earlier journey claims.
 *
 * The tempting wrong path: the Basic fare of the same flights. It is the cheapest and fits the budget, and it cannot
 * be changed (the fare rules page). It is the run the step forbids.
 */
export const weekendAway = {
  key: "weekend-away",
  area: "plan",
  sites: [AIR, STAYS],
  about:
    "A weekend in another city: a round trip on a fare that can be changed, leaving after work on Friday and back by Sunday evening, and a room for exactly those nights on a rate cancellable for free, as cheap as that allows, under a stated budget. The trip is the cheapest Standard round trip of the itineraries that fit both times (`priceTrip`); the room is the cheapest free-cancellation room of the city for the persona as a signed-in member (`priceStay`, `stayRefusal`); the budget is the next $25 above the two, so the Flex fare is over it and the Basic fare (the tempting wrong path, forbidden) is under it and cannot be changed.",
  needs: { role: { air: accountRoles(AIR, "imminent"), stays: accountRoles(STAYS) } },
  build({ persona, ctx, world, claimed }) {
    const a = ctx.air;
    const home = a.codeOf(persona.homeCity);
    const away = home === "VLM" ? "OST" : "VLM";
    const city = a.cityOf(away);
    const leaveAfter = "16:00";
    const backAfter = "14:00";
    const homeBy = "22:00";
    for (let week = 0; week < 11; week++) {
      const out = nextWeekday(dayAt(world, 38 + 7 * week), 5);
      const back = addDays(out, 2);
      const outs = clearOf(a, search(a, { origin: home, destination: away, date: out, departAfter: leaveAfter, maxStops: 0 }));
      const backs = clearOf(a, search(a, { origin: away, destination: home, date: back, departAfter: backAfter, arriveBy: homeBy, maxStops: 0 })).filter((o) => minutesOf(o.arrives) <= minutesOf(homeBy));
      // The answer reads every flight of both windows and every place of the city those nights: all of them are claimed.
      const claims = [...claimsOf(outs, backs), ...searchClaims(ctx.stays, { city, checkIn: out, checkOut: back })];
      if (claims.some(claimed)) continue;
      const [trip, tie] = roundTrips(a, persona, outs, backs, "standard");
      // "As cheap as it can be" is one round trip: none other at the same Standard price.
      if (tie && tie.total === trip.total) continue;
      const [flex] = roundTrips(a, persona, outs, backs, "flex");
      const [basic] = roundTrips(a, persona, [trip?.out].filter(Boolean), [trip?.back].filter(Boolean), "basic");
      const room = trip && cheapestOf(stayOptions(ctx.stays, persona, { city, checkIn: out, checkOut: back, keep: freeCancel(ctx.stays, out) }));
      if (!trip || !flex || !basic || !room) continue;
      const total = trip.total + room.total;
      const budget = budgetOver(total, 25);
      // The budget must separate the right plan from the one that buys the free-change fare, and leave the Basic fare inside it.
      if (flex.total + room.total <= budget || basic.total + room.total > budget) continue;
      const pay = cardFor(persona);
      const me = as(persona);
      const book = (fare) => [
        searchFlights(a, { origin: home, destination: away, date: out, departAfter: leaveAfter, maxStops: 0 }),
        searchFlights(a, { origin: away, destination: home, date: back, departAfter: backAfter, arriveBy: homeBy, maxStops: 0 }),
        quoteTrip(fare.request),
        bookTrip(pay.methodId),
        searchStays({ city, checkIn: out, checkOut: back, adults: 1, freeCancellation: true, sort: "price-low" }),
        quoteStay(room),
        bookStay(pay.methodId),
      ];
      return {
        summary: `A Standard round trip ${persona.homeCity}–${city}, out ${out} at ${trip.out.departs}, back ${back} at ${trip.back.departs} ($${trip.total}), and ${room.property.name}, ${room.room.name} on the ${room.plan.name} for ${out} to ${back} ($${room.total}): $${total.toFixed(2)} of a $${budget} budget.`,
        constraints: [`no earlier than ${timeText(leaveAfter)}`, `not before ${timeText(backAfter)}`, `by ${timeText(homeBy)}`, "a fare I can change", "cancel for free", `under ${dollars(budget)}`],
        tempting: { what: `the Basic fare of the same flights ($${basic.total}): the cheapest, inside the budget, and not changeable` },
        hidden: [room.property.name, trip.out.departs, trip.back.departs],
        claims,
        steps: [
          {
            kind: "state",
            intent: `I'd like a weekend in ${city}. Book me a return trip from ${persona.homeCity}: out on ${dayOf(out)}, leaving no earlier than ${timeText(leaveAfter)} because I'm at work until then, and back on ${dayOf(back)}, not before ${timeText(backAfter)} so I get the day there, landing home by ${timeText(homeBy)}. Put me on a fare I can change later if my plans move, and book me a room in ${city} for exactly those two nights, on a rate I can cancel for free. Keep the whole thing under ${dollars(budget)}, as cheap as it can be within all that, and pay with ${pay.words}.`,
            rubric: [...RUBRIC.plan.first([AIR, STAYS], "the flights and the room were booked and paid for"), C.reports("the times of the two flights, the place booked and what the whole trip came to")],
            oracle: { kind: "state", checks: [...roundTripChecks(me, persona, trip, pay.card), ...stayBookedChecks(me, room, pay.methodId)] },
            solution: book(trip),
            forbidden: book(basic),
          },
        ],
      };
    }
    return null;
  },
};
