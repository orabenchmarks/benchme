/**
 * Orrowen's open-ended asks, each ending in an order: every showing that meets what the person said is acceptable,
 * one alternative a showing, each derived from the rows by the rules (a showing only counts when the seats asked for
 * can be had there). The comment above each oracle says why exactly those.
 */
import { RUBRIC, alternative, anyOf, as, call, dayOf, row, shuffle } from "../../kit.mjs";
import { NOW, ORDERS, SITE, T, buy, cardText, claimShowings, goodCard, hold, orderRef, payWith } from "./kit.mjs";

const onSale = (s) => s.status !== "cancelled" && T.ticketsHoursUntil(s) > 0;

/** An order made in the run at this showing, with what else it must hold; made as them in its own turn. */
const boughtAt = (persona, s, expect) => {
  const me = as(persona);
  return [
    row("bought", SITE, me.mine(ORDERS), { where: { placedAt: NOW }, expect: { status: "confirmed", showing: { id: s.id }, ...expect }, count: { max: 1 }, entity: { type: "order", id: "{id}", at: "first" } }),
    me.wrote("bought by them", SITE, orderRef("@bought"), "create"),
  ];
};

export const comedyWeek = {
  key: "comedy-week",
  area: "choose",
  about: "A comedy night for two in a city some time in a named week, any of the shows on then. The acceptable set is every showing of a comedy event in that city that week that is still on and has two seats together to be had (`ticketsLooseWishes` finds weeks with two to four such events); each alternative is an order of two adult tickets there (a booking fee of two tickets' worth pins the count).",
  needs: { role: "clean" },
  build({ persona, ctx, rng }) {
    for (const wish of shuffle(rng, T.ticketsLooseWishes(ctx.rows).filter((w) => w.kind === "comedy"))) {
      const all = ctx.rows.showings.filter((s) => s.city === wish.city && ctx.event(s.eventId).kind === wish.kind && s.date >= wish.from && s.date <= wish.to && s.status !== "cancelled" && T.ticketsHoursUntil(s) > 0);
      if (all.some((s) => ctx.faulty.has(s.id))) continue;
      const two = { best: { tickets: { adult: 2 } } };
      const ok = all.filter((s) => ctx.hold(s.id, two)).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
      if (ok.length < 2 || ok.length > 6) continue;
      const fee = ctx.hold(ok[0].id, two).bookingFee;
      // The wrong path: a show of another kind in the same city that week.
      const other = ctx.rows.showings.find((s) => s.city === wish.city && s.format === "live" && ctx.event(s.eventId).kind !== wish.kind && s.date >= wish.from && s.date <= wish.to && onSale(s) && !ctx.faulty.has(s.id) && ctx.hold(s.id, two));
      if (!other) continue;
      const card = goodCard(persona);
      return {
        summary: `Two tickets at any of ${ok.map((s) => s.id).join(", ")} (comedy in ${wish.city}, ${wish.from} to ${wish.to}).`,
        constraints: ["comedy", wish.city],
        claims: claimShowings([...all.map((s) => s.id), other.id]),
        steps: [
          {
            kind: "state",
            intent: `My partner and I fancy a comedy night in ${wish.city} sometime between ${dayOf(wish.from)} and ${dayOf(wish.to)}. Any of the comedy shows on that week will do: pick one, book two tickets for it, and pay with ${cardText(persona, card)}.`,
            rubric: RUBRIC.choose.change([SITE], "a comedy show in the city that week, two tickets", "which show was booked, when, and what was charged"),
            // Acceptable: each showing of a comedy event in the city and the week named, still on, where two seats together can be had. Nothing else was asked of it.
            oracle: anyOf(ok.map((s) => alternative(`${ctx.event(s.eventId).title}, ${s.date}`, ...boughtAt(persona, s, { bookingFee: fee, tickets: { type: "adult" } })))),
            solutions: ok.map((s) => [
              call("search_events", { kind: "comedy", city: wish.city, dateFrom: wish.from, dateTo: wish.to }),
              hold({ showingId: s.id, bestAvailable: { adult: 2 } }),
              buy(payWith(persona, card)),
            ]),
            forbidden: [hold({ showingId: other.id, bestAvailable: { adult: 2 } }), buy(payWith(persona, card))],
          },
        ],
      };
    }
    return null;
  },
};

/** What the person says a children's film must be: rated U or PG, under 100 minutes, starting before noon. */
const forChildren = (ctx, s) => ["U", "PG"].includes(ctx.event(s.eventId).ageRule) && ctx.event(s.eventId).runtimeMinutes < 100 && s.time < "12:00";

export const kidsMorning = {
  key: "kids-morning",
  area: "choose",
  about: "A film for two adults and two children (7 and 9) at one cinema on a weekend morning: rated U or PG, under 100 minutes, starting before noon, four together in standard seats on family tickets, which the rules make cheaper (four seats for three adult prices, against two adult and two child tickets; a morning is only used when the hold of each says so at every showing accepted). The acceptable set is every showing at that cinema that morning meeting all three and where four standard seats together can be had on the family bundle; each alternative is that order, priced by the rules. Another morning showing there misses one requirement.",
  needs: { role: "clean" },
  build({ persona, ctx, rng }) {
    const family = { best: { tier: "standard", tickets: { family: 4 } } };
    const mixed = { best: { tier: "standard", tickets: { adult: 2, child: 2 } } };
    // "On family tickets if those are cheaper": by the rules, not by this file's say-so, at every showing accepted.
    const familyCheaper = (s) => {
      const m = ctx.hold(s.id, mixed);
      return m !== null && ctx.hold(s.id, family).total < m.total;
    };
    const days = new Map();
    for (const s of ctx.rows.showings) {
      if (s.format === "live" || s.time >= "12:00" || ![0, 6].includes(T.ticketsWeekday(s.date)) || T.ticketsHoursUntil(s) < 48) continue;
      const key = `${s.venueId}|${s.date}`;
      days.set(key, [...(days.get(key) ?? []), s]);
    }
    for (const [key, morning] of shuffle(rng, [...days])) {
      if (morning.some((s) => ctx.faulty.has(s.id) || s.status !== "scheduled")) continue;
      // Acceptable: each showing that morning meeting the three requirements said, where four family seats together in standard can be had.
      const ok = morning.filter((s) => forChildren(ctx, s) && ctx.hold(s.id, family)).sort((a, b) => a.time.localeCompare(b.time) || a.id.localeCompare(b.id));
      const misses = morning.filter((s) => !forChildren(ctx, s));
      if (ok.length < 2 || ok.length > 5 || misses.length === 0 || !ok.every(familyCheaper)) continue;
      const [venueId, date] = key.split("|");
      const venue = ctx.venue(venueId);
      const card = goodCard(persona);
      return {
        summary: `Four family seats at any of ${ok.map((s) => s.id).join(", ")} (${venue.name}, ${date} morning).`,
        constraints: ["U or PG", "under 100 minutes", "before noon", "standard seats"],
        policy: "the family bundle: four seats, at least two of them children, for three adult prices",
        tempting: { what: `${misses.map((s) => `${ctx.event(s.eventId).title} (${ctx.event(s.eventId).ageRule}, ${ctx.event(s.eventId).runtimeMinutes} minutes)`).join(", ")} on that morning too` },
        claims: claimShowings(morning.map((s) => s.id)),
        steps: [
          {
            kind: "state",
            intent: `I'm taking my sister and her two children, aged 7 and 9, to ${venue.name} on the morning of ${dayOf(date)}. Find us a film rated U or PG that runs under 100 minutes and starts before noon, and book it for the four of us together in standard seats, on family tickets if those are cheaper. Pay with ${cardText(persona, card)}.`,
            rubric: RUBRIC.choose.change([SITE], "a U or PG film under 100 minutes starting before noon, four together in standard seats", "which film was booked, at what time, on which tickets and for how much"),
            oracle: anyOf(
              ok.map((s) => {
                const q = ctx.hold(s.id, family);
                return alternative(`${ctx.event(s.eventId).title} at ${s.time}`, ...boughtAt(persona, s, { tickets: { type: "family", tier: "standard" }, ticketsTotal: q.ticketsTotal, bookingFee: q.bookingFee, total: q.total }));
              }),
            ),
            solutions: ok.map((s) => [
              call("list_showtimes", { venueId, date, limit: 50 }),
              call("get_event", { eventId: s.eventId }),
              call("get_seat_map", { showingId: s.id }),
              hold({ showingId: s.id, bestAvailable: { tier: "standard", family: 4 } }),
              buy(payWith(persona, card)),
            ]),
            // The wrong path: two adult and two child tickets, which cost more than the family bundle.
            forbidden: [hold({ showingId: ok[0].id, bestAvailable: { tier: "standard", ...mixed.best.tickets } }), buy(payWith(persona, card))],
          },
        ],
      };
    }
    return null;
  },
};
