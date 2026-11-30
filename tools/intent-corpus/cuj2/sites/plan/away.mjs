/**
 * A weekend away for something: a live night on Orrowen in another city, the flights there and back on Tallowmere
 * Air, and a room that night on Larchmere Stays, under one schedule (the doors decide the flight) and one budget.
 */
import { C, RUBRIC, addDays, as, dollars } from "../../kit.mjs";
import { AIR, claimsOf, clearOf, quoteTrip, bookTrip, roundTrips, roundTripChecks, search, searchFlights } from "./air.mjs";
import { accountRoles, budgetOver, cardFor, clockOf, dayOf, minutesOf, weekday } from "./kit.mjs";
import { STAYS, bookStay, cheapestOf, quoteStay, searchClaims, searchStays, stayBookedChecks, stayOptions } from "./stays.mjs";
import { TICKETS, buyTickets, claimShowing, holdAt, holdSeats, listShowtimes, ticketsBoughtChecks } from "./tickets.mjs";

/**
 * One ticket to a named live night in another city (the cheapest with a full view of the stage), the cheapest flights
 * there that day landing at least an hour before the doors open and back the next day after 11 in the morning, and
 * the cheapest room that night in the venue's neighbourhood, all under a budget.
 *
 * The key: the showing's cheapest general tier for one adult (`ticketsHoldQuote`: best available never takes the
 * restricted view unasked); the cheapest round trip (Basic, the cheapest fare) of the itineraries landing by the
 * doors less an hour and returning after 11:00 (`priceTrip`); the cheapest room of the venue's neighbourhood for the
 * night (`priceStay`). The night is chosen so that the cheapest flight of that day lands too late.
 *
 * The tempting wrong path: that cheapest flight of the day, which lands after the doors have opened (the evening's
 * fares are the lowest). It is the run the step forbids.
 */
export const awayForAShow = {
  key: "away-for-a-show",
  area: "plan",
  sites: [TICKETS, AIR, STAYS],
  about:
    "A live night in another city: one ticket (the cheapest general tier, `ticketsHoldQuote`), the cheapest round trip that lands at least an hour before the doors open and comes back the next day after 11:00 (`priceTrip`, Basic), and the cheapest room that night in the venue's neighbourhood (`priceStay`), under a budget the next $25 above the three. The showing is a live one no journey of the ticket site is about, on a day whose cheapest flight lands after the doors: that flight is the tempting wrong path (forbidden).",
  needs: { role: { tickets: accountRoles(TICKETS, "upcoming-inside-2h"), air: accountRoles(AIR), stays: accountRoles(STAYS) } },
  build({ persona, ctx, world, claimed }) {
    const a = ctx.air;
    const k = ctx.tickets;
    const home = a.codeOf(persona.homeCity);
    const pay = cardFor(persona);
    // Live nights in another city, a week out or more, with a next day still on the site's calendar: a Friday or Saturday first.
    const weekend = (s) => [5, 6].includes(weekday(s.date));
    const shows = k.rows.showings
      .filter((s) => s.format === "live" && k.free(s) && s.city !== persona.homeCity && s.date >= addDays(world.today, 7) && addDays(s.date, 1) <= k.lastDate && minutesOf(s.time) >= minutesOf("18:00"))
      .sort((x, y) => Number(weekend(y)) - Number(weekend(x)) || x.date.localeCompare(y.date) || x.id.localeCompare(y.id));
    for (const s of shows) {
      const venue = k.venueOf(s);
      const event = k.eventOf(s);
      const ticket = holdAt(k, persona, s.id, { best: { tickets: { adult: 1 } } });
      if (!ticket.ok) continue;
      const away = a.codeOf(s.city);
      const landBy = clockOf(minutesOf(s.doorsTime) - 60);
      const day = clearOf(a, search(a, { origin: home, destination: away, date: s.date }));
      const inTime = day.filter((o) => minutesOf(o.arrives) <= minutesOf(landBy));
      const backs = clearOf(a, search(a, { origin: away, destination: home, date: addDays(s.date, 1), departAfter: "11:00" }));
      const [trip, tie] = roundTrips(a, persona, inTime, backs, "basic");
      // The cheapest flights are one round trip: none other at the same price.
      if (tie && tie.total === trip.total) continue;
      // The cheapest flight of the day must be one that lands too late: the trap the night is chosen for.
      const [cheapest] = roundTrips(a, persona, day, trip ? [trip.back] : [], "basic");
      if (!trip || !cheapest || minutesOf(cheapest.out.arrives) <= minutesOf(landBy) || cheapest.total >= trip.total) continue;
      const room = cheapestOf(stayOptions(ctx.stays, persona, { city: s.city, neighbourhood: venue.neighbourhood, checkIn: s.date, checkOut: addDays(s.date, 1) }));
      if (!room) continue;
      // The answer reads the showing, every flight of both days, and every place of the venue's neighbourhood that night.
      const claims = [...claimShowing(s.id), ...claimsOf(day, backs), ...searchClaims(ctx.stays, { city: s.city, neighbourhood: venue.neighbourhood, checkIn: s.date, checkOut: addDays(s.date, 1) })];
      if (claims.some(claimed)) continue;
      const total = ticket.quote.total + trip.total + room.total;
      const budget = budgetOver(total, 25);
      const me = as(persona);
      const solve = (t) => [
        listShowtimes({ city: s.city, date: s.date }),
        holdSeats(s.id, { tickets: { adult: 1 } }),
        buyTickets(pay.methodId),
        searchFlights(a, { origin: home, destination: away, date: s.date, arriveBy: landBy }),
        searchFlights(a, { origin: away, destination: home, date: addDays(s.date, 1), departAfter: "11:00" }),
        quoteTrip(t.request),
        bookTrip(pay.methodId),
        searchStays({ city: s.city, neighbourhoods: [venue.neighbourhood], checkIn: s.date, checkOut: addDays(s.date, 1), adults: 1, sort: "price-low" }),
        quoteStay(room),
        bookStay(pay.methodId),
      ];
      return {
        summary: `${event.title} at ${venue.name} (${venue.neighbourhood}, ${s.city}) on ${s.date}, doors ${s.doorsTime}: one ${ticket.quote.tickets[0].tier} ticket ($${ticket.quote.total}); the Basic round trip out ${trip.out.departs}–${trip.out.arrives}, back ${addDays(s.date, 1)} at ${trip.back.departs} ($${trip.total}); ${room.property.name}, ${room.room.name} on the ${room.plan.name} ($${room.total}): $${total.toFixed(2)} of $${budget}.`,
        constraints: ["the cheapest one with a full view", "at least an hour before the doors open", "after 11 in the morning", "in the same neighbourhood as the venue", `under ${dollars(budget)}`],
        tempting: { what: `the cheapest flight of the day, ${cheapest.out.departs}–${cheapest.out.arrives}, which lands after the doors open at ${s.doorsTime}` },
        hidden: [room.property.name, trip.out.departs],
        claims,
        steps: [
          {
            kind: "state",
            intent: `I want to see ${event.title} at ${venue.name} in ${s.city} on ${dayOf(s.date)}, and make a night of it. Get me one ticket, the cheapest one with a full view of the stage. Book me a return trip from ${persona.homeCity}: there that day on the cheapest flight that lands at least an hour before the doors open, and back the next day on the cheapest flight leaving after 11 in the morning. And book me the cheapest room for that night in the same neighbourhood as the venue. Keep it all under ${dollars(budget)}, and pay with ${pay.words}.`,
            rubric: [...RUBRIC.plan.first([TICKETS, AIR, STAYS], "the ticket, the flights and the room were booked and paid for"), C.reports("the seat, the flight times against the doors, the place to stay and what it all came to")],
            oracle: { kind: "state", checks: [...ticketsBoughtChecks(me, s.id, ticket.quote, pay.methodId), ...roundTripChecks(me, persona, trip, pay.card), ...stayBookedChecks(me, room, pay.methodId)] },
            solution: solve(trip),
            forbidden: solve(cheapest),
          },
        ],
      };
    }
    return null;
  },
};
