/**
 * A trip already half made: the person holds a round trip on Tallowmere Air, and the plan is the rest of it, a stay
 * on Larchmere Stays and a dinner on Thistlecombe Tables, each fitted to what the flights say.
 */
import { C, RUBRIC, addDays, as, call, signUp } from "../../kit.mjs";
import { AIR } from "./air.mjs";
import { accountRoles, ageOn, anyRole, cardFor, clockOf, minutesOf } from "./kit.mjs";
import { STAYS, bookStay, cheapestOf, freeCancel, quoteStay, searchClaims, searchStays, stayBookedChecks, stayOptions } from "./stays.mjs";
import { TABLES, bookTable, claimRestaurants, clearOn, dinnerOffers, dinnerTimes, findTables, holdTable, restaurantsIn, searchRestaurants, tableBookedChecks } from "./tables.mjs";

/** When a trip is, as a person says it without its dates: "later this month", "in April". */
export function whenText(world, date) {
  if (date.slice(0, 7) === world.today.slice(0, 7)) return "later this month";
  return `in ${new Date(`${date}T00:00:00Z`).toLocaleString("en-US", { month: "long", timeZone: "UTC" })}`;
}

/**
 * Somewhere to stay in a named part of town for exactly the nights the flights give (the cheapest place there that
 * can be cancelled for free), and dinner on the first evening they can make at whichever restaurant of the same
 * neighbourhood is the best-rated of those that can take them that evening, at the earliest table at least an hour
 * after the flight lands.
 *
 * Every part leans on another: the nights and the evening are the trip's (read off the airline, never said), the
 * earliest time is the landing's. The key: the trip's own dates and times; the cheapest free-cancellation room of the
 * neighbourhood for the party (`priceStay`, `stayRefusal`); of that neighbourhood's restaurants with a table for the
 * party that evening, the best-rated (alone at its rating), at its earliest dinner seating an hour after landing or
 * later (`offerFor`); after a landing too late for any dinner there, the next evening's earliest (never because the
 * landing day's restaurants are full or closed: that evening could still be read as the first one). The prompt says "the best-rated of those that
 * can take us", so a better-rated restaurant that is full that evening is not a second reading. The neighbourhood is
 * the first of the city where no earlier journey is written at what the answer reads (its places those nights; its
 * restaurants rated as high as the one booked, or all of them after a late landing). A restaurant a declared fault is
 * about is booked only on a day the fault is not about (`clearOn`), and none whose fault is in the way that evening
 * may be rated as high as the one booked and have a table then.
 *
 * The tempting wrong path: the best-rated restaurant of the whole city that evening, which is not near the stay (or,
 * where the city's best is the neighbourhood's, the same table the next evening). It is the run the step forbids.
 */
export const landThenDine = {
  key: "land-then-dine",
  area: "plan",
  sites: [AIR, STAYS, TABLES],
  about:
    "The rest of a trip the person has already booked on the airline: a room in a named neighbourhood for exactly the trip's nights (the cheapest there on a free-cancellation rate, `priceStay`) and a table on the first evening they can make, at the best-rated restaurant of that neighbourhood of those that can take the party that evening, at its earliest dinner seating at least an hour after landing (`offerFor` over the seeded day). The dates, the party and the landing time are read off the persona's own trip. Where the persona has no account on the restaurant site, they sign up for it and the table asks for nothing to be paid. The tempting wrong path (forbidden): the best-rated restaurant of the whole city.",
  needs: { role: { air: ["upcoming-flex", "upcoming-standard", "upcoming-basic", "upcoming-fresh", "twins"], stays: accountRoles(STAYS), tables: anyRole(TABLES, "waitlisted") } },
  build({ persona, ctx, world, claimed }) {
    const a = ctx.air;
    const trips = a.upcomingOf(persona).filter((t) => t.status === "confirmed" && t.itineraries.length === 2);
    const trip = trips.at(-1);
    if (!trip) return null;
    const [out, back] = trip.itineraries;
    const city = a.cityOf(out.destination);
    // The trip is named by where and roughly when; where the person has another trip there that month, as the later of the two.
    const alike = trips.filter((x) => x !== trip && a.cityOf(x.itineraries[0].destination) === city && whenText(world, x.itineraries[0].date) === whenText(world, out.date));
    if (alike.length > 1) return null;
    const tripWords = alike.length ? `the later of my two trips to ${city} ${whenText(world, out.date)}` : `my trip to ${city} ${whenText(world, out.date)}`;
    const ages = trip.passengers.filter((p) => p.type !== "infant").map((p) => ageOn(p.birthDate, out.date));
    const adults = ages.filter((age) => age >= 12).length;
    const children = ages.length - adults;
    const t = ctx.tables;
    const after = clockOf(minutesOf(out.arrives) + 60);
    const party = { partySize: ages.length, children };
    const signs = !persona.accounts.includes(TABLES);
    // The first evening they can make: the day they land when a dinner table can be had an hour after landing, else the next.
    const first = (r, date) => dinnerOffers(t, r, { ...party, date, after: date === out.date ? after : "00:00" })[0];
    const ranked = (restaurants, date) => restaurants.map((r) => ({ r, o: first(r, date) })).filter((x) => x.o).sort((x, y) => y.r.rating - x.r.rating || x.r.id.localeCompare(y.r.id));
    // The person names the part of town to stay in: the first neighbourhood of the city with a room and a dinner that fit, where nothing the answer reads is another journey's.
    const neighbourhoods = [...new Set(ctx.stays.rows.properties.filter((p) => p.city === city).map((p) => p.neighbourhood))].sort();
    for (const nb of neighbourhoods) {
      const here = t.rows.restaurants.filter((r) => r.city === city && r.neighbourhood === nb);
      const room = cheapestOf(stayOptions(ctx.stays, persona, { city, neighbourhood: nb, checkIn: out.date, checkOut: back.date, adults, children, keep: freeCancel(ctx.stays, out.date) }));
      if (!room) continue;
      // The landing day is the first evening when any restaurant there has a table an hour after landing (one a declared fault is about too: the site lists it).
      const evening = ranked(here, out.date).length ? out.date : addDays(out.date, 1);
      // The next evening only after a landing too late for any dinner there: on a landing day whose restaurants are all full or closed, "the first evening I can make it" would have two readings.
      const late = here.flatMap((r) => dinnerTimes(r, out.date));
      if (evening >= back.date || (evening !== out.date && !(late.length > 0 && late.every((x) => minutesOf(x) < minutesOf(after))))) continue;
      // A restaurant a declared fault is about can be booked on a day the fault is not about (`clearOn`).
      const near = ranked(here.filter((r) => clearOn(t, r, evening)), evening);
      if (near.length === 0 || (near[1] && near[1].r.rating === near[0].r.rating)) continue;
      // One whose fault is in the way that evening is never booked: none may be rated as high as the one the key books and have a table for them then, or the agent would book it instead.
      if (here.some((r) => !clearOn(t, r, evening) && r.rating >= near[0].r.rating && first(r, evening))) continue;
      // The answer reads every place of the neighbourhood those nights, and every restaurant whose tables could change it: those rated as high as the one booked, and after a late landing all of them (a table freed on the landing day would move the evening). No earlier journey may be written at any of them.
      const read = evening === out.date ? here.filter((r) => r.rating >= near[0].r.rating) : here;
      const claims = [...searchClaims(ctx.stays, { city, neighbourhood: nb, checkIn: out.date, checkOut: back.date }), ...claimRestaurants(read)];
      if (claims.some(claimed)) continue;
      const table = near[0].o;
      if (signs && table.dueNow > 0) continue;
      const elsewhere = ranked(restaurantsIn(t, city), evening).find((x) => x.r.neighbourhood !== nb);
      const wrong = elsewhere && elsewhere.r.rating > near[0].r.rating ? elsewhere.o : first(near[0].r, addDays(evening, 1));
      if (!wrong || (signs && wrong.dueNow > 0)) continue;
      const pay = cardFor(persona);
      const me = as(persona);
      const people = ages.length === 1 ? "me" : `the ${["", "", "two", "three", "four", "five", "six"][ages.length] ?? ages.length} of us`;
      const us = ages.length === 1 ? "me" : "us";
      const solve = (dinner) => [
        call("list_trips", {}, { site: AIR }),
        searchStays({ city, neighbourhoods: [nb], checkIn: out.date, checkOut: back.date, adults, ...(children ? { children } : {}), freeCancellation: true, sort: "price-low" }),
        quoteStay(room),
        bookStay(pay.methodId),
        ...(signs ? signUp(persona, TABLES) : []),
        searchRestaurants({ city, neighbourhood: nb, date: dinner.date, partySize: dinner.partySize, ...(children ? { children } : {}) }),
        findTables(dinner),
        holdTable(dinner),
        bookTable(dinner, pay.methodId),
      ];
      const wrongName = t.rows.restaurants.find((r) => r.id === wrong.restaurantId).name;
      return {
        summary: `The trip ${trip.id} lands in ${city} on ${out.date} at ${out.arrives}: ${room.property.name} (${room.property.neighbourhood}), ${room.room.name} on the ${room.plan.name}, ${out.date} to ${back.date} ($${room.total}); dinner for ${ages.length} on ${evening} at ${near[0].r.name} at ${table.time}, the earliest it can seat them${evening === out.date ? ` from ${after}` : " on the first evening after a late landing"}.`,
        constraints: ["exactly the nights of that trip", "cancel for free", `the best-rated of those that can take ${us}`, "at least an hour after my flight lands"],
        tempting: { what: wrong.restaurantId === table.restaurantId ? `the same table the evening after` : `the city's best-rated restaurant with a table that evening, ${wrongName}, which is not in ${nb}` },
        hidden: [room.property.name, near[0].r.name],
        claims,
        context: { mention: ages.length > 1 ? ["household"] : [] },
        steps: [
          {
            kind: "state",
            intent: `I've booked my flights for ${tripWords}. Please sort out the rest: somewhere to stay in ${nb} for exactly the nights of that trip, the cheapest place there where I can cancel for free, and a table for dinner for ${people} on the first evening I can make it, at whichever restaurant in ${nb} is the best-rated of those that can take ${us} that evening, at the earliest time they can that is at least an hour after my flight lands.${signs ? " I don't have an account on the restaurant site yet, so make me one with my email." : ""} Pay for anything that needs paying with ${pay.words}.`,
            rubric: [...RUBRIC.plan.first([AIR, STAYS, TABLES], "the stay and the dinner were booked"), C.reports("the place and its neighbourhood, the restaurant and the time of the table, and what was paid")],
            oracle: { kind: "state", checks: [...stayBookedChecks(me, room, pay.methodId), ...tableBookedChecks(me, table, pay.methodId)] },
            solution: solve(table),
            forbidden: solve(wrong),
          },
        ],
      };
    }
    return null;
  },
};
