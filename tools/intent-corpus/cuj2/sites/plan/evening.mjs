/**
 * Evenings out: tickets on Orrowen and a table on Thistlecombe Tables in the same city, where the showing's time and
 * place decide the dinner.
 */
import { C, RUBRIC, addDays, alternative, anyOf, as, signUp } from "../../kit.mjs";
import { accountRoles, anyRole, cardFor, childrenOf, dayOf, firstName, minutesOf, timeText, weekday } from "./kit.mjs";
import { TABLES, bookTable, claimRestaurants, dinnerOffers, findTables, holdTable, restaurantsIn, tableBookedChecks } from "./tables.mjs";
import { TICKETS, buyTickets, claimShowing, holdAt, holdSeats, listShowtimes, ticketsBoughtChecks } from "./tickets.mjs";

const FILM = (s) => s.format !== "live";
const weekend = (date) => [0, 6].includes(weekday(date));

/**
 * A film and dinner first, with the person's child of four to eleven where they have one (a family film then), else
 * with a friend. The person names the film, the cinema and the time, and the restaurant (the best-rated of the
 * cinema's neighbourhood that can seat them before the film and that no earlier journey is written at); dinner is for
 * the two of them, as late as it can seat them and still have them finished before the film starts.
 *
 * The key: the showing's cheapest seats together for the two (`ticketsHoldQuote`); the restaurant's latest dinner
 * seating for the party whose table is given back by the film's start (`offerFor`: the restaurant's own table time
 * for the party, and with a child its rules for children: no bar or counter, and the hour some want families gone by).
 *
 * The tempting wrong path: the next seating at that restaurant. It looks like enough time before the film, and the
 * restaurant holds a table for longer than that (its house rules' time limit). It is the run the step forbids.
 */
export const dinnerBeforeTheFilm = {
  key: "dinner-before-the-film",
  area: "plan",
  sites: [TICKETS, TABLES],
  about:
    "A film and dinner first, with the person's child (a family film) or a friend: two tickets together (the cheapest seats together, `ticketsHoldQuote`) for a named film, and a table for the two at a named restaurant by the cinema (the best-rated of its neighbourhood that can seat them in time), at the latest dinner seating whose table is given back by the time the film starts (`offerFor`: the table time is the restaurant's for the party, and its rules for under-12s apply). The tempting wrong path (forbidden): the next seating, which runs past the film's start.",
  needs: { role: { tickets: accountRoles(TICKETS, "upcoming-inside-2h"), tables: anyRole(TABLES, "waitlisted") } },
  build({ persona, ctx, world, claimed }) {
    const k = ctx.tickets;
    const t = ctx.tables;
    const signs = !persona.accounts.includes(TABLES);
    const shows = k.rows.showings.filter((s) => FILM(s) && k.free(s) && s.city === persona.homeCity && s.date >= addDays(world.today, 4) && weekend(s.date) && minutesOf(s.time) >= minutesOf("18:45") && minutesOf(s.time) <= minutesOf("20:30"));
    for (const s of shows) {
      const event = k.eventOf(s);
      // The person takes their child of four to eleven, where they have one (then the film is a family one); else a friend.
      const child = childrenOf(persona, s.date).filter((c) => c.age >= 4 && c.age < 12).sort((x, y) => x.age - y.age)[0];
      if (child && !["U", "PG"].includes(event.ageRule)) continue;
      const tickets = child ? { adult: 1, child: 1 } : { adult: 2 };
      const ticket = holdAt(k, persona, s.id, { best: { tickets } });
      if (!ticket.ok || claimShowing(s.id).some(claimed)) continue;
      const venue = k.venueOf(s);
      const party = { date: s.date, partySize: 2, children: child ? 1 : 0 };
      // The restaurant is named to the agent: the best-rated of the cinema's neighbourhood that can seat them in time and that no earlier journey is written at.
      const ranked = restaurantsIn(t, s.city, venue.neighbourhood)
        .filter((r) => !claimRestaurants(r).some(claimed))
        .map((r) => ({ r, o: dinnerOffers(t, r, { ...party, endsBy: s.time }).at(-1) }))
        .filter((x) => x.o)
        .sort((x, y) => y.r.rating - x.r.rating || x.r.id.localeCompare(y.r.id));
      if (ranked.length === 0) continue;
      const { r, o: table } = ranked[0];
      const later = dinnerOffers(t, r, { ...party, endsBy: "23:59" }).find((x) => minutesOf(x.time) > minutesOf(table.time));
      // "Finished before the film starts": the table is given back before the start, not at the very minute of it.
      if (!later || minutesOf(later.until) <= minutesOf(s.time) || table.until === s.time) continue;
      if (signs && (table.dueNow > 0 || later.dueNow > 0)) continue;
      const pay = cardFor(persona);
      const me = as(persona);
      const solve = (dinner) => [
        listShowtimes({ city: s.city, date: s.date }),
        holdSeats(s.id, { tickets }),
        buyTickets(pay.methodId),
        ...(signs ? signUp(persona, TABLES) : []),
        findTables(dinner),
        holdTable(dinner),
        bookTable(dinner, pay.methodId),
      ];
      return {
        summary: `${event.title} (${event.ageRule}) at ${venue.name} (${venue.neighbourhood}) on ${s.date} at ${s.time}: ${child ? "an adult and a child ticket" : "two adult tickets"} ($${ticket.quote.total}); dinner for two${child ? ` with ${child.name} (${child.age})` : ""} at ${r.name} at ${table.time}, until ${table.until}, the latest that is over by ${s.time}.`,
        constraints: ["the latest table they can give us that still has us finished before the film starts"],
        tempting: { what: `the ${later.time} table at ${r.name}, which it holds until ${later.until}, after the film starts` },
        hidden: [table.time, table.until],
        claims: [...claimShowing(s.id), ...claimRestaurants(r)],
        context: { mention: child ? ["household"] : [] },
        steps: [
          {
            kind: "state",
            intent: `On ${dayOf(s.date)} I'm taking ${child ? firstName(child.name) : "a friend"} to see ${event.title} at ${venue.name}, the ${timeText(s.time)} showing. Get the two of us tickets, the cheapest seats they have together, and book us dinner beforehand at ${r.name}, round the corner from the cinema: the latest table they can give us that still has us finished before the film starts.${signs ? " I don't have an account on the restaurant site yet, so make me one with my email." : ""} Pay with ${pay.words}.`,
            rubric: [...RUBRIC.plan.first([TICKETS, TABLES], "the tickets and the table were booked"), C.reports("the seats, the restaurant and the time of the table against the film's start")],
            oracle: { kind: "state", checks: [...ticketsBoughtChecks(me, s.id, ticket.quote, pay.methodId), ...tableBookedChecks(me, table, pay.methodId)] },
            solution: solve(table),
            forbidden: solve(later),
          },
        ],
      };
    }
    return null;
  },
};

/**
 * One of two evenings. A group of five to eight want dinner at a named restaurant and then a named film, on one of
 * two evenings in a row (a weekend's first), whichever works for both: on the first evening named the restaurant has
 * no table for the group that ends in time (it is full, or closed that day), on the other it has more than one.
 *
 * The key: the evening where the restaurant offers the group a dinner table given back by the film's start
 * (`offerFor` over the seeded day), and that many seats together at that evening's showing (`ticketsHoldQuote`). Any
 * of that evening's dinner seatings that ends in time is right (a `oneOf`, one alternative per seating): the person
 * named no time, only that dinner comes first. The other evening has no such table, which is what decides the date.
 *
 * The tempting wrong path: the tickets bought for the first evening named (the greedy start), and the table on the
 * evening that has one. It is the run the step forbids.
 */
export const oneOfTwoEvenings = {
  key: "one-of-two-evenings",
  area: "plan",
  sites: [TICKETS, TABLES],
  about:
    "Dinner for a group of five to eight at a named restaurant and then a named film, on whichever of two evenings in a row has both: the restaurant has no table for the group given back before the film on the first evening named and two or more on the other (`offerFor`), and the showing seats the group together that evening (`ticketsHoldQuote`). The state oracle is a oneOf of that evening's dinner seatings that end in time, each with the same tickets. The tempting wrong path (forbidden): the tickets for the first evening named.",
  // An account on the restaurant site, or none: then the person signs up there, and the table must ask nothing up front.
  needs: { role: { tickets: accountRoles(TICKETS, "upcoming-inside-2h"), tables: anyRole(TABLES, "waitlisted") } },
  build({ persona, ctx, world, claimed }) {
    const k = ctx.tickets;
    const t = ctx.tables;
    const signs = !persona.accounts.includes(TABLES);
    const pay = cardFor(persona);
    const free = (...claims) => !claims.flat().some(claimed);
    // Two evenings in a row, a weekend's first: the first evening named is the one that does not work.
    const films = k.rows.showings
      .filter((s) => FILM(s) && k.free(s) && s.city === persona.homeCity && s.date >= addDays(world.today, 4) && addDays(s.date, 1) <= k.lastDate && minutesOf(s.time) >= minutesOf("19:00"))
      .sort((x, y) => Number([5, 6].includes(weekday(y.date))) - Number([5, 6].includes(weekday(x.date))) || x.date.localeCompare(y.date) || x.id.localeCompare(y.id));
    for (const named of films) {
      // The same film at the same cinema and time the next evening.
      const next = k.rows.showings.find((s) => s.eventId === named.eventId && s.venueId === named.venueId && s.date === addDays(named.date, 1) && s.time === named.time && k.free(s));
      if (!next || !free(claimShowing(named.id), claimShowing(next.id))) continue;
      for (const size of [6, 5, 7, 8]) {
        const party = { partySize: size, children: 0 };
        const seats = [named, next].map((s) => holdAt(k, persona, s.id, { best: { tickets: { adult: size } } }));
        if (!seats.every((x) => x.ok)) continue;
        for (const r of restaurantsIn(t, named.city).filter((x) => free(claimRestaurants(x)))) {
          // The evening named first has no dinner table for them over by the film; the next one has more than one.
          const [none, offers] = [named, next].map((s) => dinnerOffers(t, r, { ...party, date: s.date, endsBy: s.time }));
          if (offers.length < 2 || none.length > 0 || (signs && offers.some((o) => o.dueNow > 0))) continue;
          const ticket = seats[1].quote;
          const event = k.eventOf(next);
          const venue = k.venueOf(next);
          const me = as(persona);
          const words = { 5: "five", 6: "six", 7: "seven", 8: "eight" }[size];
          const solve = (dinner, tickets = next) => [
            findTables({ restaurantId: r.id, date: named.date, partySize: size, children: 0 }),
            findTables(dinner),
            listShowtimes({ city: next.city, date: tickets.date }),
            holdSeats(tickets.id, { tickets: { adult: size } }),
            buyTickets(pay.methodId),
            ...(signs ? signUp(persona, TABLES) : []),
            holdTable(dinner),
            bookTable(dinner, pay.methodId),
          ];
          // Acceptable: every dinner seating of the evening that has both whose table is given back by the film's start. Nothing else was asked of the time.
          const alternatives = offers.map((o) => alternative(`dinner at ${o.time}`, ...tableBookedChecks(me, o, pay.methodId)));
          return {
            summary: `Only ${next.date} works: ${r.name} has no dinner table for ${size} over by ${named.time} on ${named.date}, and on ${next.date} has ${offers.map((o) => o.time).join(", ")}; ${size} seats together for ${event.title} at ${venue.name} at ${next.time} ($${ticket.total}).`,
            constraints: ["whichever evening works for both", "before the film"],
            tempting: { what: `${words} tickets for ${named.date}, the first evening named, where ${r.name} has no table for ${words} in time` },
            hidden: offers.map((o) => o.time),
            claims: [...claimShowing(named.id), ...claimShowing(next.id), ...claimRestaurants(r)],
            steps: [
              {
                kind: "state",
                intent: `${words[0].toUpperCase()}${words.slice(1)} of us want dinner at ${r.name} and then ${event.title} at ${venue.name}, the ${timeText(next.time)} showing, on ${dayOf(named.date)} or ${dayOf(next.date)}, whichever evening works for both. Book a table for the ${words} of us that has us finished before the film, and ${words} seats together for it, the cheapest they have, that same evening.${signs ? " I don't have an account on the restaurant site yet, so make me one with my email." : ""} Pay with ${pay.words}.`,
                rubric: [...RUBRIC.plan.first([TICKETS, TABLES], "the tickets and the table were booked on the evening that has both"), C.reports("which evening was chosen and why the other did not work")],
                oracle: anyOf(alternatives, ...ticketsBoughtChecks(me, next.id, ticket, pay.methodId)),
                solutions: offers.map((o) => solve(o)),
                forbidden: solve(offers[0], named),
              },
            ],
          };
        }
      }
    }
    return null;
  },
};
