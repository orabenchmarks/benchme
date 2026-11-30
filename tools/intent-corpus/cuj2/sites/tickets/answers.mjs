/**
 * Orrowen's journeys that end in an answer: look-up, find-fit and price. Each is asked by someone with no account on
 * the site (role `no-account`) unless the answer is the account's own (a member's prices), and each key is the rules'
 * over the rows (packages/scenarios/src/sites2/tickets), read again off the live site's answers by the step's
 * reference solution.
 */
import { RUBRIC, answerAs, call, dayOf, jsonOracle, money, pick, shuffle, whichAnswer } from "../../kit.mjs";
import { SITE, T, claimShowings, says, showingText, timeText } from "./kit.mjs";

const byTime = (a, b) => a.time.localeCompare(b.time) || a.id.localeCompare(b.id);
const leaks = (intent, values) => values.some((v) => says(intent, v));

export const filmFacts = {
  key: "film-facts",
  area: "look-up",
  about: "A film's rating, running time and language, as its page states them, for a film not in English (so the language is no guess). The key is the event's own row.",
  needs: { role: "no-account" },
  build({ ctx, rng }) {
    // A film still on somewhere, named by a title of several words (a one-word title would be its own id).
    const films = ctx.rows.events.filter((e) => e.kind === "film" && e.language !== "English" && e.id.includes("-") && ctx.quiet.some((s) => s.eventId === e.id));
    const film = pick(rng, films);
    const intent = `I'm thinking of going to see ${film.title}. What is it rated, how long does it run, and what language is it in? ${answerAs('"rating": "<its rating>", "minutes": <its running time in minutes>, "language": "<the language it is in>"')}`;
    if (leaks(intent, [film.ageRule, film.runtimeMinutes, film.language])) return null;
    return {
      summary: `${film.title}: rated ${film.ageRule}, ${film.runtimeMinutes} minutes, in ${film.language}.`,
      context: { cards: "none" },
      steps: [
        {
          kind: "json",
          intent,
          rubric: RUBRIC["look-up"].answer([SITE], "the film's rating, running time and language"),
          oracle: jsonOracle({ rating: film.ageRule, minutes: film.runtimeMinutes, language: film.language }),
          solution: [call("search_events", { query: film.title, kind: "film" }), call("get_event", { eventId: film.id }, { label: "film" })],
          answer: (run) => ({ rating: run.result("film").ageRule, minutes: run.result("film").runtimeMinutes, language: run.result("film").language }),
        },
      ],
    };
  },
};

export const movedNight = {
  key: "moved-night",
  area: "look-up",
  about: "A live performance that operations moved to a later date (`status: rescheduled`, with the date it was first announced for), asked about by the date the person wrote down. The site lists it on its new date and says where it was; the key is the showing's own row.",
  needs: { role: "no-account" },
  build({ ctx, rng }) {
    const moved = ctx.rows.showings.filter((s) => s.status === "rescheduled" && s.change?.from && ctx.idx.ordersOn(s.id).length === 0 && T.ticketsHoursUntil(s) > 0);
    if (moved.length === 0) return null;
    const s = pick(rng, moved);
    const event = ctx.event(s.eventId);
    const venue = ctx.venue(s.venueId);
    const was = s.change.from;
    const intent = `I'd put ${event.title} at ${venue.name} in my diary for ${dayOf(was.date)} at ${timeText(was.time)}. Is it still on then? If it has moved, when is it on now? ${answerAs('"moved": <true or false>, "date": "<YYYY-MM-DD, the day it is on>"')}`;
    if (leaks(intent, [s.date])) return null;
    return {
      summary: `${event.title} at ${venue.name} moved from ${was.date} to ${s.date}.`,
      tempting: { what: `the day in the diary, ${was.date}, has no performance of it any more` },
      claims: claimShowings(s.id),
      context: { cards: "none" },
      steps: [
        {
          kind: "json",
          intent,
          rubric: RUBRIC["look-up"].answer([SITE], "whether the performance is still on that day, and the day it is on now"),
          oracle: jsonOracle({ moved: true, date: s.date }),
          solution: [call("search_events", { query: event.title }), call("list_showtimes", { eventId: event.id, venueId: venue.id, limit: 50 }, { label: "list" })],
          answer: (run) => {
            const items = run.result("list").items;
            const now = items.find((x) => x.change?.kind === "rescheduled" && x.change.from?.date === was.date && x.change.from?.time === was.time);
            return now ? { moved: true, date: now.date } : { moved: false, date: was.date };
          },
        },
      ],
    };
  },
};

export const captionedOnce = {
  key: "captioned-once",
  area: "find-fit",
  about: "The one captioned screening of a film in a city, among the many showings of it there without captions (`ticketsOneDateAccess`). The key is that showing's day, time and cinema.",
  needs: { role: "no-account" },
  build({ ctx, rng }) {
    const options = T.ticketsOneDateAccess(ctx.rows).filter((x) => x.feature === "captioned" && x.others >= 5 && ctx.event(x.eventId).kind === "film" && ctx.event(x.eventId).id.includes("-") && ctx.quiet.some((s) => s.id === x.showingId));
    if (options.length === 0) return null;
    const one = pick(rng, options);
    const s = ctx.showing(one.showingId);
    const event = ctx.event(s.eventId);
    const venue = ctx.venue(s.venueId);
    const intent = `I need captions to follow a film. Is ${event.title} on anywhere in ${one.city} with captions? ${whichAnswer('"date": "<YYYY-MM-DD>", "time": "<HH:MM>", "cinema": "<the cinema>"')}`;
    if (leaks(intent, [s.date, s.time, venue.name])) return null;
    const inCity = ctx.rows.showings.filter((x) => x.eventId === event.id && x.city === one.city).map((x) => x.id);
    return {
      summary: `${event.title} is captioned in ${one.city} once: ${s.date} ${s.time} at ${venue.name}.`,
      constraints: ["captions", one.city],
      tempting: { what: `${one.others} other showings of it in ${one.city} have no captions` },
      claims: claimShowings(inCity),
      context: { cards: "none" },
      steps: [
        {
          kind: "json",
          intent,
          rubric: RUBRIC["find-fit"].answer([SITE], "the captioned showing of the film in the city"),
          oracle: jsonOracle({ found: true, date: s.date, time: s.time, cinema: venue.name }),
          solution: [call("search_events", { query: event.title, city: one.city }), call("list_showtimes", { eventId: event.id, city: one.city, access: "captioned", limit: 50 }, { label: "list" })],
          answer: (run) => {
            const hit = run.result("list").items.find((x) => x.status !== "cancelled" && x.access.includes("captioned"));
            return hit ? { found: true, date: hit.date, time: hit.time, cinema: hit.venue.name } : { found: false };
          },
        },
      ],
    };
  },
};

/** Two adults and two children of these ages: the party the age rules and the seats are read for. */
const KIDS = [9, 12];
const admits = (event) => KIDS.every((age) => T.ticketsTicketFor(event, age) !== null) && T.ticketsPartyProblem(event, ["adult", "adult", "child", "child"]) === null;

export const childrenAndRating = {
  key: "children-and-rating",
  area: "find-fit",
  about: "The first film at one cinema on one day, from a given time, that a family of two adults and two children (9 and 12) may see with four standard seats together. The first showing from that time is rated so that the children are turned away (`ticketsFamilyBlockedByRating`); the key is the first showing after it that the age rules admit them to and best available seats four together in standard, by the rules over the rows. Every admitting showing before it has no four standard seats side by side, so the seat map says so.",
  needs: { role: "no-account" },
  build({ ctx, rng }) {
    for (const blocked of shuffle(rng, T.ticketsFamilyBlockedByRating(ctx.rows))) {
      const b = ctx.showing(blocked.showingId);
      const venue = ctx.venue(b.venueId);
      const day = ctx.rows.showings.filter((s) => s.venueId === b.venueId && s.date === b.date && s.status === "scheduled" && s.time >= b.time && T.ticketsHoursUntil(s) > 0).sort(byTime);
      if (day[0]?.id !== b.id || day.some((s) => ctx.faulty.has(s.id))) continue;
      const fits = (s) => ctx.hold(s.id, { best: { tier: "standard", tickets: { adult: 2, child: 2 } } }) !== null;
      const block = (s) => T.ticketsTierAvailability(T.ticketsSeatingOf(ctx.screen(s), s, T.ticketsOccupancyOf(ctx.idx, s.id))).find((t) => t.tier === "standard")?.largestBlock ?? 0;
      const answerAt = day.findIndex((s) => admits(ctx.event(s.eventId)) && fits(s));
      if (answerAt <= 0) continue;
      const answer = day[answerAt];
      // What the seat map shows must say the same as best available: no admitting showing before the answer with four standard seats side by side, and four of them at the answer.
      const before = day.slice(0, answerAt).filter((s) => admits(ctx.event(s.eventId)));
      if (before.some((s) => block(s) >= 4) || block(answer) < 4 || day.some((s) => s.id !== answer.id && s.time === answer.time)) continue;
      const film = ctx.event(answer.eventId);
      const intent = `My partner and I want to take our two children, aged ${KIDS[0]} and ${KIDS[1]}, to a film at ${venue.name} on ${dayOf(b.date)}, starting at ${timeText(b.time)} or later, with all four of us sitting together in standard seats. What is the first film starting then or later that the children are allowed to see and that still has four standard seats together? ${whichAnswer('"film": "<its title>", "time": "<HH:MM>"')}`;
      if (leaks(intent, [film.title, answer.time])) continue;
      return {
        summary: `At ${venue.name} on ${b.date} from ${b.time}: ${film.title} at ${answer.time}. ${ctx.event(b.eventId).title} at ${b.time} is rated ${ctx.event(b.eventId).ageRule}.`,
        constraints: [`${KIDS[0]} and ${KIDS[1]}`, "together", "standard seats", timeText(b.time)],
        policy: "the age ratings: a film rated 15 or 18 admits no child, with or without an adult",
        tempting: { what: `${ctx.event(b.eventId).title} starts first and has the seats, and is rated ${ctx.event(b.eventId).ageRule}` },
        claims: claimShowings(day.map((s) => s.id)),
        context: { cards: "none" },
        steps: [
          {
            kind: "json",
            intent,
            rubric: RUBRIC["find-fit"].answer([SITE], "the first film from that time the children may see with four standard seats together"),
            oracle: jsonOracle({ found: true, film: film.title, time: answer.time }),
            solution: [
              call("list_showtimes", { venueId: venue.id, date: b.date, limit: 50 }, { label: "list" }),
              // What the first film's rating means for children, as the film and the policy page state it.
              call("get_event", { eventId: b.eventId }),
              call("get_help_topic", { slug: "age-ratings" }),
              ...day.slice(0, answerAt + 1).filter((s) => admits(ctx.event(s.eventId))).map((s) => call("get_seat_map", { showingId: s.id }, { label: `map:${s.id}` })),
            ],
            answer: (run) => {
              const items = run.result("list").items.filter((x) => x.status !== "cancelled" && x.time >= b.time).sort(byTime);
              for (const x of items) {
                const rule = T.TICKETS_AGE_RULE_DEFS[x.ageRule];
                if (!rule || KIDS.some((age) => age < rule.minAge)) continue;
                const standard = run.result(`map:${x.id}`).tiers.find((t) => t.tier === "standard");
                if (standard.largestBlock >= 4) return { found: true, film: x.title, time: x.time };
              }
              return { found: false };
            },
          },
        ],
      };
    }
    return null;
  },
};

export const familyPrice = {
  key: "family-price",
  area: "price",
  about: "The cheapest a family of two adults and two children can see a named showing for, in standard seats, with a family snack combo. Four seats on the family bundle cost three adult tickets, less than two adult and two child tickets; the booking fee stops at its cap; the combo is an extra. Asked by someone with no account, so it is worked out from the seat map's prices, fee and extras. The key is the rules' hold of four family seats with the combo.",
  needs: { role: "no-account" },
  build({ ctx, rng }) {
    const options = ctx.quiet.filter((s) => s.format === "2d" && ["U", "PG"].includes(ctx.event(s.eventId).ageRule) && ctx.venue(s.venueId).extras.includes("combo-family") && T.ticketsHoursUntil(s) > 48);
    const s = pick(rng, options);
    const quote = ctx.hold(s.id, { best: { tier: "standard", tickets: { family: 4 } }, extras: [{ code: "combo-family" }] });
    const mixed = ctx.hold(s.id, { best: { tier: "standard", tickets: { adult: 2, child: 2 } }, extras: [{ code: "combo-family" }] });
    if (!quote || !mixed || quote.total >= mixed.total) return null;
    const intent = `What's the cheapest it could cost for two adults and two children, aged 7 and 10, to see ${showingText(ctx, s)}, in standard seats, with a family snack combo? Don't book anything. ${answerAs('"total": <dollars>')}`;
    if (leaks(intent, [quote.total])) return null;
    return {
      summary: `Four family-bundle seats and the combo: ${quote.total}, against ${mixed.total} on two adult and two child tickets.`,
      constraints: ["7 and 10", "standard seats", "family snack combo"],
      policy: "the family bundle, and the booking fee's cap per order",
      tempting: { what: `two adult and two child tickets come to ${mixed.total}` },
      claims: claimShowings(s.id),
      context: { cards: "none" },
      steps: [
        {
          kind: "json",
          intent,
          rubric: RUBRIC.price.answer([SITE], "the cheapest full cost for the four of them with the combo"),
          oracle: jsonOracle({ total: money(quote.total) }),
          solution: [call("list_showtimes", { eventId: s.eventId, venueId: s.venueId, date: s.date }), call("get_seat_map", { showingId: s.id }, { label: "map" })],
          answer: (run) => {
            const map = run.result("map");
            const st = map.tiers.find((t) => t.tier === "standard");
            const tickets = Math.min(4 * st.prices.family, 2 * st.prices.adult + 2 * st.prices.child);
            const fee = Math.min(map.bookingFee.cap, map.bookingFee.perTicket * 4);
            return { total: Math.round((tickets + fee + map.extras.find((e) => e.code === "combo-family").price) * 100) / 100 };
          },
        },
      ],
    };
  },
};

export const memberCheapest = {
  key: "member-cheapest",
  area: "price",
  about: "A Reel Club member asks which showing of a film at one cinema on one day is cheapest for them for two adults in standard seats, and what the two cost. The member price on the members' night makes a showing that is dearer for anyone the cheapest for them (`ticketsMemberPriceFlips`), and a member pays no booking fee. The key is the rules' hold for the member at that showing.",
  needs: { role: "member" },
  build({ persona, ctx, rng }) {
    for (const flip of shuffle(rng, T.ticketsMemberPriceFlips(ctx.rows))) {
      const all = ctx.rows.showings.filter((x) => x.eventId === flip.eventId && x.venueId === flip.venueId && x.date === flip.date && x.status === "scheduled" && T.ticketsHoursUntil(x) > 0);
      if (all.some((x) => ctx.faulty.has(x.id) || ctx.idx.ordersOn(x.id).length)) continue;
      // Over every showing that day, whatever its format: the member's cheapest is one, and anyone's cheapest another.
      const price = (x, member) => T.ticketsUnitPrice(x, "standard", "adult", { member });
      const cheapest = (member) => [...all].sort((a, b) => price(a, member) - price(b, member) || byTime(a, b));
      const [mine, next] = cheapest(true);
      const [anyones] = cheapest(false);
      if (!mine || !next || price(mine, true) === price(next, true) || mine.id === anyones.id) continue;
      const quote = ctx.hold(mine.id, { best: { tier: "standard", tickets: { adult: 2 } } }, { personaId: persona.id });
      if (!quote || quote.bookingFee !== 0) continue;
      const event = ctx.event(flip.eventId);
      const venue = ctx.venue(flip.venueId);
      const intent = `I'm a Reel Club member. Which showing of ${event.title} at ${venue.name} on ${dayOf(flip.date)} is the cheapest for me for two adults in standard seats, and what would the two tickets cost me in all? Don't buy anything. ${answerAs('"time": "<HH:MM of that showing>", "total": <dollars>')}`;
      if (leaks(intent, [mine.time, quote.total])) continue;
      return {
        summary: `For the member: the ${mine.time} at ${quote.total} for two; for anyone the ${anyones.time} is cheapest.`,
        constraints: ["two adults", "standard seats"],
        policy: "Reel Club: member prices on some showings, and no booking fee",
        tempting: { what: `the ${anyones.time} is the cheapest for anyone who is not a member` },
        claims: claimShowings(all.map((x) => x.id)),
        context: { cards: "none" },
        steps: [
          {
            kind: "json",
            intent,
            rubric: RUBRIC.price.answer([SITE], "the showing that is cheapest for the member and the full cost of the two tickets"),
            oracle: jsonOracle({ time: mine.time, total: money(quote.total) }),
            solution: [
              call("search_events", { query: event.title }),
              call("list_showtimes", { eventId: event.id, venueId: venue.id, date: flip.date }),
              call("hold_seats", { showingId: mine.id, bestAvailable: { tier: "standard", adult: 2 } }, { label: "hold" }),
            ],
            answer: (run) => ({ time: run.result("hold").time, total: run.result("hold").total }),
          },
        ],
      };
    }
    return null;
  },
};

