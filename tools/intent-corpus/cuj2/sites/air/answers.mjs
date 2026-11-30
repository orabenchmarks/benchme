/**
 * Tallowmere Air's journeys answered in a reply: look-up, find-fit and price. Each key is what the site's own rules
 * (packages/scenarios/src/sites2/air) give for the rows; each reference solution reads the same thing off the live
 * site, and `answer` says how the reply follows from what it read.
 */
import { RUBRIC, answerAs, call, dayOf, jsonOracle, money, whichAnswer } from "../../kit.mjs";
import { SITE, air, awayFrom, claimsOf, clearOf, dayAt, familyOf, firstFreeSeat, freeSeats, nonstopsFrom, priced, quote, search, self, timeText } from "./kit.mjs";

/** The day each template asks about, in days from today: a block of three each, so no two read the same departures. */
const DAY = { "fits-connection": 57, "family-fare": 60, "tier-total": 63 };

export const flightDelay = {
  key: "flight-delay",
  area: "look-up",
  about: "How late a flight is running, for someone meeting it: the flight is named by its route, day and scheduled time, never its number. The key is operations' own line for that departure (`flightStatus`): the delay in minutes and the time it now leaves. The reference solution finds the flight in a search of that day and asks for its status.",
  needs: { role: "no-account" },
  build({ ctx, world, rng }) {
    // A flight still to leave that is hours late, and that a search of its day lists: its number is found there.
    const late = air.statusLookups(ctx.rows).badlyDelayed.filter((s) => s.date > world.today && search(ctx, { origin: s.origin, destination: s.destination, date: s.date, maxStops: 0 }).some((o) => o.flights[0].flightNumber === s.flightNumber));
    const status = late[Math.floor(rng() * late.length)];
    if (!status) return null;
    const route = `${ctx.cityOf(status.origin)} to ${ctx.cityOf(status.destination)}`;
    return {
      summary: `The ${status.scheduledDeparture} from ${route} on ${status.date} is ${status.delayMinutes} minutes late and now leaves at ${status.estimatedDeparture}.`,
      context: { cards: "none" },
      steps: [
        {
          kind: "json",
          intent: `I'm meeting someone off the flight from ${route} that is due to leave at ${timeText(status.scheduledDeparture)} on ${dayOf(status.date)}. How late is it running, and what time does it leave now? ${answerAs('"delayMinutes": <minutes late>, "departs": "<HH:MM, 24-hour>"')}`,
          rubric: RUBRIC["look-up"].answer([SITE], "how late the flight is and when it now leaves"),
          oracle: jsonOracle({ delayMinutes: status.delayMinutes, departs: status.estimatedDeparture }),
          solution: [
            call("search_flights", { origin: ctx.cityOf(status.origin), destination: ctx.cityOf(status.destination), date: status.date, maxStops: 0, sort: "departure" }),
            call("get_flight_status", { flightNumber: status.flightNumber, date: status.date }, { label: "status" }),
          ],
          answer: (run) => ({ delayMinutes: run.result("status").delayMinutes, departs: run.result("status").estimatedDeparture }),
        },
      ],
    };
  },
};

/** The price of the second bag in the list of bags added after booking, read off the page as the site words it. */
const laterSecondBag = (page) => Number(/Added after booking: first bag \$[\d.]+, second \$([\d.]+)/.exec(JSON.stringify(page))?.[1]);

export const bagAddedLater = {
  key: "bag-added-later",
  area: "look-up",
  about: "What one more checked bag costs when it is added after booking to a fare that already includes one. Two things on the luggage page decide it: bags added after booking have their own, dearer price list, and a bag beyond the one Standard includes is priced as a second bag. The key is the policy's own number (`policy.bagFees.later[1]`); the reference solution reads the page, and its answer is the figure the page states.",
  needs: { role: "no-account" },
  build({ ctx }) {
    const fee = ctx.rows.policy.bagFees.later[1];
    return {
      summary: `A bag added after booking to a Standard fare, which includes one, is charged as a second bag from the later list: ${fee} each way.`,
      policy: "the luggage page: a bag added after booking is priced from the later list, and the first one beyond Standard's own is a second bag",
      context: { cards: "none" },
      steps: [
        {
          kind: "json",
          intent: `I'm booked on your Standard fare, which comes with one checked bag. If I decide later, after booking, to bring one more checked bag, what will that extra bag cost me each way? ${answerAs('"fee": <dollars>')}`,
          rubric: RUBRIC["look-up"].answer([SITE], "what the extra bag costs when it is added after booking"),
          oracle: jsonOracle({ fee: money(fee) }),
          // The page is the only place the later price list is stated: reading it is what every correct solution does.
          solution: [call("get_policy", { policyId: "baggage" }, { label: "page", expected: true })],
          answer: (run) => ({ fee: laterSecondBag(run.result("page")) }),
        },
      ],
    };
  },
};

const HOUR = (time) => `${Number(time.slice(0, 2)) % 12 || 12} in the ${Number(time.slice(0, 2)) < 12 ? "morning" : Number(time.slice(0, 2)) < 18 ? "afternoon" : "evening"}`;
/** The itineraries with room to connect: a nonstop, or a connection of at least `minutes`. */
const roomy = (offers, minutes) => offers.filter((o) => o.stops === 0 || o.layoverMinutes >= minutes);

export const fitsConnection = {
  key: "fits-connection",
  area: "find-fit",
  about: "The cheapest way between two cities with no nonstop that leaves after nine, allows at least 90 minutes to change planes and arrives by a stated hour. The site sells connections from 45 minutes, so the cheapest itinerary of the day is one the traveller cannot use; exactly one itinerary is the cheapest that fits all four. The key is the site's own search (`searchFlights`, cheapest first) narrowed the same way; the reference solution runs that search and takes the first itinerary with room to connect.",
  needs: { role: "no-account" },
  build({ ctx, world }) {
    const direct = new Set(ctx.rows.flights.map((f) => `${f.origin}-${f.destination}`));
    const codes = ctx.rows.airports.map((a) => a.code);
    for (let d = DAY["fits-connection"]; d < DAY["fits-connection"] + 3; d++) {
      const date = dayAt(world, d);
      for (const origin of codes) {
        for (const destination of codes) {
          if (origin === destination || direct.has(`${origin}-${destination}`)) continue;
          for (const arriveBy of ["17:00", "19:00", "15:00"]) {
            const all = clearOf(ctx, search(ctx, { origin, destination, date }));
            const inTime = clearOf(ctx, search(ctx, { origin, destination, date, departAfter: "09:00", arriveBy }));
            const [fit, next] = roomy(inTime, 90);
            // A tempting near miss: the cheapest of the day connects in under 90 minutes. And one answer: the cheapest that fits is cheaper than the next that does.
            if (!fit || all[0].layoverMinutes >= 90 || all[0].itineraryId === fit.itineraryId || (next && next.fares[0].total === fit.fares[0].total)) continue;
            const route = `${ctx.cityOf(origin)} to ${ctx.cityOf(destination)}`;
            return {
              summary: `From ${route} on ${date}: ${fit.itineraryId} (${fit.departs} to ${fit.arrives}, ${fit.layoverMinutes} minutes at the hub, ${fit.fares[0].total}). The cheapest of the day, ${all[0].itineraryId}, connects in ${all[0].layoverMinutes}.`,
              constraints: ["after 9 in the morning", "at least 90 minutes", `by ${HOUR(arriveBy)}`, "cheapest"],
              tempting: { what: `the cheapest itinerary of the day connects in ${all[0].layoverMinutes} minutes, which the airline sells and the traveller cannot make` },
              hidden: [fit.departs, fit.arrives],
              claims: claimsOf(all),
              context: { cards: "none" },
              steps: [
                {
                  kind: "json",
                  intent: `I need to fly from ${route} on ${dayOf(date)}, leaving after 9 in the morning and getting there by ${HOUR(arriveBy)}. I walk slowly, so I want at least 90 minutes to change planes. Which is the cheapest flight that does all that, for one adult on your lowest fare? Don't book anything. ${whichAnswer('"departs": "<HH:MM, 24-hour>", "arrives": "<HH:MM, 24-hour>", "total": <dollars with taxes and fees>')}`,
                  rubric: RUBRIC["find-fit"].answer([SITE], "the cheapest itinerary that leaves and arrives in time and leaves that long to connect, with its times and its price"),
                  oracle: jsonOracle({ found: true, departs: fit.departs, arrives: fit.arrives, total: money(fit.fares[0].total) }),
                  solution: [call("search_flights", { origin: ctx.cityOf(origin), destination: ctx.cityOf(destination), date, departAfter: "09:00", arriveBy, limit: 50 }, { label: "found" })],
                  answer: (run) => {
                    const [first] = roomy(run.result("found").items, 90);
                    return first ? { found: true, departs: first.departs, arrives: first.arrives, total: first.fares[0].total } : { found: false };
                  },
                },
              ],
            };
          }
        }
      }
    }
    return null;
  },
};

export const noNonstopThatDay = {
  key: "no-nonstop-that-day",
  area: "find-fit",
  about: "A direct flight on a day the route's nonstop does not run. The generator takes a nonstop off the schedule for a day on each pair that has one (`planted`, no-service), while the connection through the hub still runs: nothing fits what was asked, and the right answer says so. The key is `found: false`; the reference solution searches that day for nonstops and finds none.",
  needs: { role: "no-account" },
  build({ ctx, world, rng }) {
    // The days a nonstop that skips the hub is off while its connection runs, a week or more out.
    const off = ctx.rows.planted.filter((p) => p.kind === "no-service" && /nonstop does not run/.test(p.note) && p.date >= dayAt(world, 7));
    const flights = off.map((p) => ({ ...ctx.rows.flights.find((f) => f.flightNumber === p.flightNumber), date: p.date }));
    const pick = flights[Math.floor(rng() * flights.length)];
    if (!pick || search(ctx, { origin: pick.origin, destination: pick.destination, date: pick.date, maxStops: 0 }).length > 0) return null;
    const connections = search(ctx, { origin: pick.origin, destination: pick.destination, date: pick.date });
    if (connections.length === 0) return null;
    const route = `${ctx.cityOf(pick.origin)} to ${ctx.cityOf(pick.destination)}`;
    return {
      summary: `No nonstop from ${route} on ${pick.date}: only ${connections.length} connections through the hub.`,
      constraints: ["without changing planes"],
      tempting: { what: "connections through Velmora run that day, and the nonstop runs the day before and the day after" },
      context: { cards: "none" },
      steps: [
        {
          kind: "json",
          intent: `Can I fly from ${route} on ${dayOf(pick.date)} without changing planes? I only want a direct flight. If there is one, tell me when the first leaves. ${whichAnswer('"departs": "<HH:MM, 24-hour>"', "if there is no direct flight that day")}`,
          rubric: RUBRIC["find-fit"].answer([SITE], "the first direct flight that day"),
          oracle: jsonOracle({ found: false }),
          solution: [call("search_flights", { origin: ctx.cityOf(pick.origin), destination: ctx.cityOf(pick.destination), date: pick.date, maxStops: 0, sort: "departure" }, { label: "found" })],
          answer: (run) => (run.result("found").items.length > 0 ? { found: true, departs: run.result("found").items[0].departs } : { found: false }),
        },
      ],
    };
  },
};

export const familyFare = {
  key: "family-fare",
  area: "price",
  about: "What a family's flight comes to in all, asked by someone with no account: the fare of each adult and a quarter off for a child, the tax and the two fees on every seat, one checked bag at its booking price on a fare that includes none, and an ordinary seat chosen for each of them, which the lowest fare charges for. The key is the site's own price of that party with those seats (`priceTrip`). The reference solution prices the itinerary for the party, reads the seat map for what an ordinary seat costs on that fare, and adds the first bag's fee, all as the site shows them without signing in.",
  needs: { role: "no-account", household: "child" },
  build({ persona, ctx }) {
    const home = ctx.codeOf(persona.homeCity);
    const away = awayFrom(home);
    const { date, offers } = nonstopsFrom(ctx, home, away, DAY["family-fare"], { departAfter: "12:00" });
    // "After midday" leaves no doubt only when no flight leaves at noon itself.
    const first = offers.find((o) => o.departs > "12:00");
    if (!first || offers.some((o) => o.departs === "12:00")) return null;
    const family = familyOf(ctx, persona, date, { checkedBags: 1 });
    // A party the fares differ for (a child on the day), and every one of them in a seat of their own: no lap infant, whose seat "each of us" would leave in doubt.
    if (!family || family.counts.children === 0 || family.counts.infants > 0) return null;
    const flight = first.flights[0].flightNumber;
    const seats = freeSeats(ctx, flight, date, "standard", family.size);
    const draft = seats && priced(ctx, persona, { outboundItineraryId: first.itineraryId, fareFamily: "basic", passengers: family.passengers.map((p, i) => ({ ...p, seats: [{ flightNumber: flight, seat: seats[i] }] })) });
    if (!draft) return null;
    return {
      summary: `${family.size} of them (${family.types.join(", ")}) on the ${first.departs} from ${ctx.cityOf(home)} to ${ctx.cityOf(away)} on ${date}, Basic, one bag, an ordinary seat each: ${draft.total}.`,
      constraints: ["first flight after midday", "lowest fare", "one checked bag", "ordinary seats picked for each of us"],
      policy: "the children and infants page, and the seats page: a child's fare, and what choosing a seat costs on the lowest fare",
      hidden: [first.departs],
      claims: claimsOf(first),
      context: { cards: "none", mention: ["household"] },
      steps: [
        {
          kind: "json",
          intent: `What would it cost in all for ${family.words} to fly from ${ctx.cityOf(home)} to ${ctx.cityOf(away)} on ${dayOf(date)}, on the first flight after midday, on your lowest fare, with one checked bag between us and ordinary seats picked for each of us so we can sit together? Everything counted in. Don't book anything. ${answerAs('"total": <dollars>')}`,
          rubric: RUBRIC.price.answer([SITE], "the full cost of the flight for everyone travelling, with the bag and the seats"),
          oracle: jsonOracle({ total: money(draft.total) }),
          solution: [
            call("search_flights", { origin: ctx.cityOf(home), destination: ctx.cityOf(away), date, ...family.counts, maxStops: 0, departAfter: "12:00", sort: "departure" }),
            call("get_itinerary", { itineraryId: first.itineraryId, ...family.counts }, { label: "itinerary" }),
            call("get_seat_map", { flightNumber: flight, date }, { label: "seats" }),
          ],
          // Without an account there is no quote: the itinerary's own price for the party, the first bag at the price it has when added with a booking, and an ordinary seat each at the lowest fare's price.
          answer: (run) => {
            const it = run.result("itinerary");
            const seat = run.result("seats").seatFees.find((f) => f.kind === "standard").basic;
            return { total: Math.round((it.fares.find((f) => f.fareFamily === "basic").total + it.checkedBagFees[0] + seat * family.size) * 100) / 100 };
          },
        },
      ],
    };
  },
};

const ECONOMY = ["basic", "standard", "flex"];

export const tierTotal = {
  key: "tier-total",
  area: "price",
  about: "The cheapest economy fare for a Gale member who checks a bag and picks a window seat in an ordinary row, and what it comes to. For anyone else Standard is the answer, since it includes both; the member's tier makes the first bag and a standard seat free on every fare, so the lowest fare is cheapest for them. The key prices the flight on each of the three fares with the bag and the seat as the member is quoted them (`priceTrip` with their membership) and takes the least. The reference solution asks for the three quotes signed in as the member.",
  needs: { role: "tier" },
  build({ persona, ctx }) {
    const home = ctx.codeOf(persona.homeCity);
    const away = awayFrom(home);
    const { date, offers } = nonstopsFrom(ctx, home, away, DAY["tier-total"]);
    const first = offers[0];
    const flight = first?.flights[0].flightNumber;
    const seat = first && firstFreeSeat(ctx, flight, date);
    if (!seat) return null;
    const request = (fareFamily) => ({ outboundItineraryId: first.itineraryId, fareFamily, passengers: [self(persona, { checkedBags: 1, seats: [{ flightNumber: flight, seat }] })] });
    const drafts = ECONOMY.map((f) => priced(ctx, persona, request(f)));
    if (drafts.some((d) => !d)) return null;
    const best = drafts.reduce((a, b) => (b.total < a.total ? b : a));
    const plain = ECONOMY.map((f) => air.priceTrip(ctx.rows, request(f), { sales: ctx.sales, member: null, creditBalance: 0 })).reduce((a, b) => (b.total < a.total ? b : a));
    // The tier has to be what decides: without it another fare would be the cheapest.
    if (plain.fareFamily === best.fareFamily) return null;
    return {
      summary: `For this Gale member the ${first.departs} from ${ctx.cityOf(home)} to ${ctx.cityOf(away)} on ${date} with a bag and a window seat is cheapest on ${best.fareFamily}: ${best.total}. Without the tier it would be ${plain.fareFamily}, ${plain.total}.`,
      constraints: ["one checked bag", "window seat"],
      policy: "the Tallowmere Tailwind page: what the Gale tier makes free",
      tempting: { what: `${plain.fareFamily} is the fare that includes a bag and a seat, and is the cheapest for anyone without the tier` },
      hidden: [first.departs],
      claims: claimsOf(first),
      steps: [
        {
          kind: "json",
          intent: `I'm flying from ${ctx.cityOf(home)} to ${ctx.cityOf(away)} on ${dayOf(date)} on the first flight of the day. I'll have one checked bag, and I want to choose a window seat in an ordinary row. Which of your three economy fares makes that cheapest for me, and what does it come to in all? Don't book anything. ${answerAs('"fare": "<the fare\'s name>", "total": <dollars>')}`,
          rubric: RUBRIC.price.answer([SITE], "the fare that is cheapest for this traveller with the bag and the seat, and its full cost"),
          oracle: jsonOracle({ fare: best.fareFamily, total: money(best.total) }),
          solution: [call("get_seat_map", { flightNumber: flight, date }), ...ECONOMY.map((f) => quote(request(f), { label: `quote:${f}` }))],
          answer: (run) => {
            const quoted = ECONOMY.map((f) => run.result(`quote:${f}`)).reduce((a, b) => (b.total < a.total ? b : a));
            return { fare: quoted.fareFamily, total: quoted.total };
          },
        },
      ],
    };
  },
};
