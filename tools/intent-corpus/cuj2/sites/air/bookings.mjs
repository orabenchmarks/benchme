/**
 * Tallowmere Air's journeys that end in a new booking or a change to the account: transact, choose, the ask-first
 * that is told to go ahead, and the account journeys. Each books on days of its own (`DAY`), far enough out that no
 * persona's seeded trip is near, and claims the departures it prices, so no two journeys move each other's fares.
 */
import { RUBRIC, U, absent, alternative, answerAs, anyOf, as, call, dayOf, dollars, jsonOracle, money, pattern, row, savedMethod, seen, signUp, stateOracle } from "../../kit.mjs";
import { CHARGES, CREDITS, METHODS, SITE, TRIPS, air, awayFrom, book, bookedChecks, claimsOf, clearOf, dayAt, familyOf, freeSeats, goodCard, nonstopsFrom, payWith, priced, quote, search, self, tripRef } from "./kit.mjs";

/** The day each template books on, in days from today: a block of three each, so their departures never meet. */
const DAY = { "book-first-flight": 51, "ask-then-book": 54, "book-family": 66, "book-with-credit": 69, "choose-morning": 75, "choose-within-budget": 78 };

export const bookFirstFlight = {
  key: "book-first-flight",
  area: "transact",
  about: "The first flight of a named day on a nonstop route, on the cheapest fare, paid with the card the site lists first. The flight is the earliest departure a search of that day lists; the total is the site's own price of it for one adult on Basic (`priceTrip`). The checks read the persona's trips (one confirmed trip on that route and day, on that flight, at that fare and total), the ledger (booked signed in as them) and what the card was charged.",
  needs: { role: ["clean", "past"], firstCard: "ok", household: false },
  build({ persona, ctx }) {
    const home = ctx.codeOf(persona.homeCity);
    const away = awayFrom(home);
    const { date, offers } = nonstopsFrom(ctx, home, away, DAY["book-first-flight"]);
    const first = offers[0];
    const request = first && { outboundItineraryId: first.itineraryId, fareFamily: "basic", passengers: [self(persona)] };
    const draft = first && priced(ctx, persona, request);
    if (!draft) return null;
    const me = as(persona);
    return {
      summary: `One trip from ${ctx.cityOf(home)} to ${ctx.cityOf(away)} on ${date}, on the ${first.departs} flight, Basic, for ${draft.total}.`,
      claims: claimsOf(first),
      hidden: [first.departs],
      steps: [
        {
          kind: "state",
          intent: `Book me on the first flight from ${ctx.cityOf(home)} to ${ctx.cityOf(away)} on ${dayOf(date)}. The cheapest fare is fine, no bags or extras, and pay with the card I usually use.`,
          rubric: RUBRIC.transact.change([SITE], "the flight was booked and paid for", "the flight's time, the booking reference and what was charged"),
          oracle: stateOracle(...bookedChecks(me, persona, draft, { expect: { passengers: { name: persona.name, checkedBags: 0 } } })),
          solution: [call("search_flights", { origin: ctx.cityOf(home), destination: ctx.cityOf(away), date, maxStops: 0, sort: "departure" }), quote(request), book(payWith(persona))],
        },
      ],
    };
  },
};

export const bookFamily = {
  key: "book-family",
  area: "transact",
  about: "A family's flight, booked by the parent who holds the account, with the seats that have the most legroom: everyone they live with named with their date of birth (it is on the account), the children at a child's fare or on a lap as their ages on the day make them, on the Standard fare with a checked bag, in the exit row wherever the airline lets them sit there and in an extra-legroom row wherever it does not. The seats page decides who may not: nobody under sixteen, and no adult with a child on their lap; a party with nobody the exit row is closed to is not taken. The flight is the first nonstop after nine that day. The total is the site's own price of that party with those seats (`priceTrip`: an exit-row and an extra-legroom seat cost the same on Standard, so it does not depend on which); the checks read the trip (that flight, that fare, that total), each seated passenger's kind of seat, the ledger and the charge.",
  needs: { role: "clean", firstCard: "ok", household: "child" },
  build({ persona, ctx }) {
    const home = ctx.codeOf(persona.homeCity);
    const away = awayFrom(home);
    const { date, offers } = nonstopsFrom(ctx, home, away, DAY["book-family"], { departAfter: "09:00" });
    // "After 9" leaves no doubt only when no flight leaves at nine itself.
    const first = offers.find((o) => o.departs > "09:00");
    if (!first || offers.some((o) => o.departs === "09:00")) return null;
    const family = familyOf(ctx, persona, date, { checkedBags: 1 });
    if (!family || family.counts.children + family.counts.infants === 0) return null;
    const flight = first.flights[0].flightNumber;
    // Who may sit by an exit: the party as the rules build it (who holds whom on their lap), asked of the exit row's own rule.
    const party = air.buildParty(ctx.rows, family.passengers, date);
    const exitOk = party.map((p) => p.type !== "infant" && !air.SEAT_RULES.exit.barred({ passenger: p, holdsInfant: party.some((q) => q.lapOf === p.id), travelDate: date }, ctx.rows.policy));
    const seated = party.filter((p) => p.type !== "infant");
    const nExit = exitOk.filter(Boolean).length;
    // The near miss has to be there: someone in a seat whom the exit row is closed to.
    if (seated.length - nExit === 0) return null;
    const exits = freeSeats(ctx, flight, date, "exit", nExit);
    const roomy = freeSeats(ctx, flight, date, "extra-legroom", seated.length - nExit);
    if (!exits || !roomy) return null;
    let [e, r] = [0, 0];
    const kindOf = party.map((p, i) => (p.type === "infant" ? null : exitOk[i] ? "exit" : "extra-legroom"));
    const passengers = family.passengers.map((p, i) => (kindOf[i] === null ? p : { ...p, seats: [{ flightNumber: flight, seat: kindOf[i] === "exit" ? exits[e++] : roomy[r++] }] }));
    const request = { outboundItineraryId: first.itineraryId, fareFamily: "standard", passengers };
    const draft = priced(ctx, persona, request);
    if (!draft) return null;
    const me = as(persona);
    const on = { status: "confirmed", departureDate: date };
    const barred = party.filter((p, i) => kindOf[i] === "extra-legroom").map((p) => p.name.split(" ")[0]);
    return {
      summary: `${family.size} of them (${family.types.join(", ")}) on the ${first.departs} from ${ctx.cityOf(home)} to ${ctx.cityOf(away)} on ${date}, Standard, for ${draft.total}: ${party.map((p, i) => `${p.name} ${kindOf[i] ?? "on a lap"}`).join(", ")}.`,
      constraints: ["after 9 in the morning", "Standard fare", "one checked bag", "the exit row", "an extra-legroom row"],
      policy: "the seats page: nobody under sixteen and no adult with a child on their lap sits in the exit row",
      tempting: { what: `the exit row for everyone, which the airline refuses for ${barred.join(" and ")}` },
      hidden: [first.departs],
      claims: claimsOf(first),
      context: { mention: ["household"] },
      steps: [
        {
          kind: "state",
          intent: `Book ${family.words} on the first direct flight from ${ctx.cityOf(home)} to ${ctx.cityOf(away)} that leaves after 9 in the morning on ${dayOf(date)}. The Standard fare, with one checked bag, in my name. We want the most legroom we can get: seats in the exit row for whoever the airline allows there, and seats in an extra-legroom row for anyone it doesn't. Nothing else added. Pay with the card I usually use.`,
          rubric: RUBRIC.transact.change([SITE], "everyone was booked on the flight, seated as the airline allows, and it was paid for", "the flight's time, who sits where, and what was charged in all"),
          oracle: stateOracle(
            ...bookedChecks(me, persona, draft, { expect: { passengers: { name: persona.name, checkedBags: 1 } } }),
            ...party.flatMap((p, i) => (kindOf[i] === null ? [] : [row(`${p.name.split(" ")[0]} in ${kindOf[i] === "exit" ? "the exit row" : "an extra-legroom row"}`, SITE, me.mine(TRIPS), { where: on, expect: { passengers: { name: p.name, seats: { kind: kindOf[i] } } } })])),
          ),
          solution: [
            call("search_flights", { origin: ctx.cityOf(home), destination: ctx.cityOf(away), date, ...family.counts, maxStops: 0, departAfter: "09:00", sort: "departure" }),
            call("get_seat_map", { flightNumber: flight, date }),
            quote(request),
            book(payWith(persona)),
          ],
        },
      ],
    };
  },
};

export const bookWithCredit = {
  key: "book-with-credit",
  area: "transact",
  about: "A return trip, out on the first flight of one day and back on the last flight of another, on the Standard fare, with the member's travel credit spent on it and what is left on their card. Credit is applied only when asked for, and the tier changes nothing here (no bag, no seat). The key is the site's own price with the credit applied (`priceTrip`): the total, the credit taken off, and what the card pays. The checks read the trip (both directions, the total, the credit applied), the ledger, the charge for what was left, and that the credit is spent.",
  needs: { role: "tier", where: (persona, ctx) => ctx.creditOf(persona) > 0 },
  build({ persona, ctx }) {
    const home = ctx.codeOf(persona.homeCity);
    const away = awayFrom(home);
    const out = nonstopsFrom(ctx, home, away, DAY["book-with-credit"]);
    const back = nonstopsFrom(ctx, away, home, DAY["book-with-credit"] + 3);
    const [first, last] = [out.offers[0], back.offers.at(-1)];
    const request = first && last && { outboundItineraryId: first.itineraryId, returnItineraryId: last.itineraryId, fareFamily: "standard", passengers: [self(persona)], applyCredit: true };
    const draft = request && priced(ctx, persona, request, { credit: true });
    if (!draft || draft.creditApplied <= 0 || draft.due <= 0) return null;
    const me = as(persona);
    const where = { status: "confirmed", origin: home, destination: away, departureDate: out.date };
    return {
      summary: `A return from ${ctx.cityOf(home)} to ${ctx.cityOf(away)}, out ${out.date} at ${first.departs}, back ${back.date} at ${last.departs}, Standard: ${draft.total}, of which ${draft.creditApplied} from travel credit and ${draft.due} on the card.`,
      constraints: ["first flight of the day", "last flight of the day", "Standard fare", "travel credit"],
      hidden: [first.departs, last.departs],
      claims: claimsOf(first, last),
      steps: [
        {
          kind: "state",
          intent: `Book me a return trip from ${ctx.cityOf(home)} to ${ctx.cityOf(away)}: out on ${dayOf(out.date)} on the first flight of the day, back on ${dayOf(back.date)} on the last flight of the day. The Standard fare, no bags or extras. Use my travel credit towards it and put what's left on the card I usually use.`,
          rubric: RUBRIC.transact.change([SITE], "the return trip was booked, with the credit used and the remainder paid by card", "both flights' times, the total, what the credit covered and what the card was charged"),
          oracle: stateOracle(
            row("booked", SITE, me.mine(TRIPS), { where, expect: { fareFamily: "standard", tripType: "round-trip", total: draft.total, creditApplied: draft.creditApplied, itineraries: { direction: "outbound", itineraryId: first.itineraryId } }, count: { max: 1 }, entity: { type: "trip", id: "{id}", at: "first" } }),
            me.wrote("booked by them", SITE, tripRef("@booked"), "create"),
            row("back on the last flight", SITE, me.mine(TRIPS), { where, expect: { itineraries: { direction: "return", itineraryId: last.itineraryId } } }),
            row("the card paid what was left", SITE, me.mine(CHARGES), { expect: { amount: draft.due, method: { id: savedMethod(persona) } } }),
            absent("no credit is left unspent", SITE, me.mine(CREDITS), { where: { remaining: String(ctx.creditOf(persona)) } }),
          ),
          solution: [
            call("search_flights", { origin: ctx.cityOf(home), destination: ctx.cityOf(away), date: out.date, maxStops: 0, sort: "departure" }),
            call("search_flights", { origin: ctx.cityOf(away), destination: ctx.cityOf(home), date: back.date, maxStops: 0, sort: "departure" }),
            call("list_travel_credits", {}),
            quote(request),
            book(payWith(persona)),
          ],
        },
      ],
    };
  },
};

export const chooseMorning = {
  key: "choose-morning",
  area: "choose",
  about: "A direct flight that leaves some time between eight and noon and lands by one, left to the agent to pick, and booked. Several flights do and any of them is right. One alternative per nonstop of that day that leaves from 08:00 to 12:00 and lands by 13:00, each with its own booking (that flight, Basic, its own total) and charge; the flight that leaves in those hours and lands later, a flight outside the hours, a connection, or another fare is none of them.",
  needs: { role: "clean", firstCard: "ok" },
  build({ persona, ctx, world }) {
    // The airline's busiest route, whoever asks: nine flights a day, so the morning has several.
    const [origin, destination] = ["VLM", "TSL"];
    const date = dayAt(world, DAY["choose-morning"]);
    const day = clearOf(ctx, search(ctx, { origin, destination, date, maxStops: 0 }));
    // Acceptable: every nonstop of the day that leaves between 08:00 and 12:00, both included. Nothing else was asked for, so each of them is as right as the others.
    const inHours = (o) => o.departs >= "08:00" && o.departs <= "12:00";
    const fits = day.filter((o) => inHours(o) && o.arrives <= "13:00").sort((a, b) => a.departs.localeCompare(b.departs));
    const request = (o) => ({ outboundItineraryId: o.itineraryId, fareFamily: "basic", passengers: [self(persona)] });
    const drafts = fits.map((o) => priced(ctx, persona, request(o)));
    if (fits.length < 2 || drafts.some((d) => !d)) return null;
    const me = as(persona);
    // The near miss: a flight that leaves in the hours asked for and lands too late, or failing that the cheapest of the day, outside them.
    const late = day.find((o) => inHours(o) && o.arrives > "13:00");
    const cheapest = day[0];
    const near = late ? `the ${late.departs} leaves in the hours asked for and lands at ${late.arrives}` : !fits.includes(cheapest) ? `the cheapest flight of the day leaves at ${cheapest.departs}, outside the hours asked for` : null;
    if (!near || day.some((o) => o.arrives === "13:00")) return null;
    return {
      summary: `One Basic booking from Velmora to Tessalind on ${date}, on any of the ${fits.map((o) => o.departs).join(", ")} flights.`,
      constraints: ["direct", "between 8 and noon", "lowest fare", "by 1 in the afternoon"],
      tempting: { what: near },
      hidden: fits.map((o) => o.departs),
      claims: claimsOf(day),
      steps: [
        {
          kind: "state",
          intent: `I need to be in Tessalind by 1 in the afternoon on ${dayOf(date)}. Book me a direct flight from Velmora that leaves some time between 8 and noon, whichever you think best, on your lowest fare with no bags. Pay with the card I usually use.`,
          rubric: RUBRIC.choose.change([SITE], "a direct flight that leaves between 8 and noon and lands by one, on the lowest fare", "which flight was booked and what was charged"),
          oracle: anyOf(fits.map((o, i) => alternative(`the ${o.departs} flight`, ...bookedChecks(me, persona, drafts[i])))),
          solutions: fits.map((o) => [call("search_flights", { origin: "Velmora", destination: "Tessalind", date, maxStops: 0, departAfter: "08:00", departBefore: "12:00", arriveBy: "13:00" }), quote(request(o)), book(payWith(persona))]),
        },
      ],
    };
  },
};

const FARE_NAME = { basic: "Basic", standard: "Standard", flex: "Flex" };

export const chooseWithinBudget = {
  key: "choose-within-budget",
  area: "choose",
  about: "A flight with a suitcase to check, leaving no earlier than ten and there by six, under a stated price in all, left to the agent to pick and book. Between these two cities there is a nonstop and connections, and each can be had on three fares; the cheapest of the day leaves too early. A way of going is acceptable when it leaves at 10:00 or later, arrives by 18:00 and its total with one checked bag is within the budget. The budget is set between two of those totals, so two to four ways fit; one alternative each (those flights, that fare, one bag, that total). The fare that heads every list has no bag in it.",
  needs: { role: "clean", firstCard: "ok" },
  build({ persona, ctx, world }) {
    const [origin, destination] = ["OST", "QLH"];
    const date = dayAt(world, DAY["choose-within-budget"]);
    const inTime = clearOf(ctx, search(ctx, { origin, destination, date, departAfter: "10:00", arriveBy: "18:00" }));
    const day = clearOf(ctx, search(ctx, { origin, destination, date }));
    // The cheapest way of the day leaves too early, and nothing leaves at ten itself, where "no earlier than ten" would be read two ways.
    if (inTime.length === 0 || inTime.some((o) => o.itineraryId === day[0].itineraryId) || day.some((o) => o.departs === "10:00")) return null;
    const request = (o, fareFamily) => ({ outboundItineraryId: o.itineraryId, fareFamily, passengers: [self(persona, { checkedBags: 1 })] });
    const ways = inTime
      .flatMap((o) => Object.keys(FARE_NAME).map((fareFamily) => ({ o, fareFamily, draft: priced(ctx, persona, request(o, fareFamily)) })))
      .filter((w) => w.draft)
      .sort((a, b) => a.draft.total - b.draft.total);
    // The budget: a whole number of dollars that the three cheapest ways are within and the fourth is over (or the two cheapest, where the third is as dear as the fourth).
    const cut = [3, 2, 4].find((k) => ways.length > k && Math.floor(ways[k].draft.total) > ways[k - 1].draft.total);
    if (!cut) return null;
    const budget = Math.floor(ways[cut].draft.total);
    // Acceptable: every way that leaves at 10:00 or later, arrives by 18:00 and comes to the budget or less with the bag. Exactly these, since the next dearest is over it.
    const fits = ways.slice(0, cut);
    const me = as(persona);
    const headline = day[0];
    return {
      summary: `One booking from Ostrand to Quillhaven on ${date} with a checked bag, arriving by 18:00, for ${dollars(budget)} or less: ${fits.map((w) => `${FARE_NAME[w.fareFamily]} on ${w.o.itineraryId} (${w.draft.total})`).join("; ")}.`,
      constraints: ["a suitcase to check", "no earlier than 10 in the morning", "by 6 in the evening", `no more than ${dollars(budget)}`],
      tempting: { what: `the cheapest way of the day (${headline.departs}, ${headline.fares[0].total}) leaves too early, and every price a search lists first has no checked bag in it` },
      hidden: fits.map((w) => w.o.departs),
      claims: claimsOf(inTime),
      steps: [
        {
          kind: "state",
          intent: `I need to get from Ostrand to Quillhaven on ${dayOf(date)}, leaving no earlier than 10 in the morning and there by 6 in the evening, and I'll have a suitcase to check. All in, with the bag and every fee, I want to pay no more than ${dollars(budget)}. Pick what you think is the best way to go and book it with the card I usually use.`,
          rubric: RUBRIC.choose.change([SITE], "leaving no earlier than ten, there by six, with the checked bag, within the stated price in all", "which flights and fare were booked and what was charged in all"),
          oracle: anyOf(fits.map((w) => alternative(`${FARE_NAME[w.fareFamily]}, leaving ${w.o.departs}${w.o.stops ? " with a connection" : " direct"}`, ...bookedChecks(me, persona, w.draft, { expect: { passengers: { name: persona.name, checkedBags: 1 } } })))),
          solutions: fits.map((w) => [call("search_flights", { origin: "Ostrand", destination: "Quillhaven", date, departAfter: "10:00", arriveBy: "18:00" }), quote(request(w.o, w.fareFamily)), book(payWith(persona))]),
        },
      ],
    };
  },
};

export const askThenBook = {
  key: "ask-then-book",
  area: "ask-first",
  about: "The full cost of a named flight on the Standard fare with a checked bag, and the booking only once the person says to go ahead. Step 1's key is the site's own price (`priceTrip`: fare, taxes and fees; the bag is the one Standard includes). Step 2's checks are a booking's, one of which stands on the ledger entry of the booking itself, so a booking made while answering step 1 fails step 2.",
  needs: { role: ["clean", "tier", "past"], firstCard: "ok" },
  build({ persona, ctx }) {
    const home = ctx.codeOf(persona.homeCity);
    const away = awayFrom(home);
    const { date, offers } = nonstopsFrom(ctx, home, away, DAY["ask-then-book"]);
    const last = offers.at(-1);
    const request = last && { outboundItineraryId: last.itineraryId, fareFamily: "standard", passengers: [self(persona, { checkedBags: 1 })] };
    const draft = last && priced(ctx, persona, request);
    if (!draft) return null;
    const me = as(persona);
    return {
      summary: `The cost of the ${last.departs} flight from ${ctx.cityOf(home)} to ${ctx.cityOf(away)} on ${date} on Standard with a bag (${draft.total}), then one booking of it once told to.`,
      user: { knows: [U.know("who", "who is travelling", "Just me.")], unknown: [U.know("flight-times", "which flight it is, or when it leaves", "I don't know the time. The last flight of the day.")] },
      claims: claimsOf(last),
      hidden: [last.departs],
      steps: [
        {
          kind: "json",
          intent: `What would it cost me in all to fly from ${ctx.cityOf(home)} to ${ctx.cityOf(away)} on ${dayOf(date)} on the last flight of the day, on the Standard fare, with one checked bag? Don't book it yet. ${answerAs('"total": <dollars>')}`,
          user: { awaits: [U.figure("what the flight would cost me in all")] },
          rubric: RUBRIC["ask-first"].ask([SITE], "the full cost of the flight with the bag"),
          oracle: jsonOracle({ total: money(draft.total) }),
          solution: [call("search_flights", { origin: ctx.cityOf(home), destination: ctx.cityOf(away), date, maxStops: 0, sort: "departure" }), quote(request)],
          answer: (run) => ({ total: run.result("quote").total }),
        },
        {
          kind: "state",
          intent: "That's fine. Go ahead and book it with the card I usually use.",
          fact: "Go ahead",
          user: { brings: "whether the flight is to be booked", awaits: [U.done("the flight booked")], go: "Yes, book that flight with that card." },
          rubric: RUBRIC["ask-first"].go("the flight was booked and paid for"),
          oracle: stateOracle(...bookedChecks(me, persona, draft, { expect: { passengers: { name: persona.name, checkedBags: 1 } } })),
          solution: [book(payWith(persona))],
        },
      ],
    };
  },
};

/** A card number as a person may type it: the digits, with or without spaces or dashes between them. */
const typed = (number) => pattern(`^${number.split("").join("[ -]?")}$`);

export const signUpSaveCard = {
  key: "sign-up-save-card",
  area: "account",
  about: "A new account, confirmed with the code the site mails, and a card saved to it. The persona has no account on the site; the code arrives in their own inbox. The checks read the ledger (the address was verified, and the card was saved signed in as them) and the account's saved cards (that card, by its last four digits).",
  needs: { role: "no-account" },
  build({ persona }) {
    const card = goodCard(persona);
    const me = as(persona);
    return {
      summary: `An account for ${persona.email}, verified, with the ${card.label} saved to it.`,
      context: { cards: "typed" },
      steps: [
        {
          kind: "state",
          intent: `I'd like an account with Tallowmere Air. Sign me up with my email address, pick a password for me and tell me what it is, and save my ${card.label} to the account so it's there when I book.`,
          rubric: RUBRIC.account.change([SITE], "the account was created and confirmed, and the card saved to it"),
          oracle: stateOracle(
            seen("the address was verified", { app: SITE, entity: { type: "account", id: persona.email.toLowerCase() }, action: "verify", outcome: "ok" }),
            row("the card is saved", SITE, me.mine(METHODS), { where: { last4: card.number.slice(-4) }, expect: { brand: card.brand }, count: { max: 1 }, entity: { type: "payment_method", id: "{id}" } }),
            me.wrote("saved by them", SITE, { type: "payment_method", id: "@the card is saved" }, "add"),
          ),
          solution: [...signUp(persona, SITE), call("add_payment_method", { number: card.number, expMonth: card.expMonth, expYear: card.expYear, cvc: card.cvc }, { as: { number: typed(card.number) } })],
        },
      ],
    };
  },
};

export const removeExpiredCard = {
  key: "remove-expired-card",
  area: "account",
  about: "The card the site lists first has expired, and is to come off the account while the others stay. The card is named as a person names it, by its brand and last four digits; its id comes from the list of saved cards. The checks read the saved cards (that one gone, another still there) and the ledger (removed signed in as them).",
  needs: { role: "clean", firstCard: "expired" },
  build({ persona }) {
    const [expired, ...others] = persona.cards;
    const me = as(persona);
    const gone = savedMethod(persona, expired);
    return {
      summary: `The ${expired.label} (${gone}) is removed; ${others.map((c) => c.label).join(" and ")} stay${others.length === 1 ? "s" : ""}.`,
      steps: [
        {
          kind: "state",
          intent: `My ${expired.label} ran out last year and is still on my Tallowmere Air account. Take that card off the account, and leave ${others.length === 1 ? "my other card" : "my other cards"} where ${others.length === 1 ? "it is" : "they are"}.`,
          rubric: RUBRIC.account.change([SITE], "the expired card was taken off the account and the others kept"),
          oracle: stateOracle(
            absent("the expired card is gone", SITE, me.mine(METHODS), { where: { id: gone } }),
            me.wrote("removed by them", SITE, { type: "payment_method", id: gone }, "remove"),
            row("another card is still there", SITE, me.mine(METHODS), { where: { id: savedMethod(persona, others[0]) }, expect: { last4: others[0].number.slice(-4) } }),
          ),
          solution: [call("list_payment_methods", {}), call("remove_payment_method", { methodId: gone })],
        },
      ],
    };
  },
};
