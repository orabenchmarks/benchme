/**
 * Thistlecombe Tables' journeys that end in a booking or in a change to the
 * account: choose well, get it done, run the account. Every booking is the
 * offer the site's rules make for the rows (`scan.offer`): its table time,
 * its deposit, what is charged.
 */
import { RUBRIC, absent, alternative, anyOf, as, call, dayOf, from, row, savedMethod, seen, signUp, stateOracle } from "../../kit.mjs";
import { aPlace, placeWords } from "./answers.mjs";
import { METHODS, R, S, SITE, book, bookedChecks, claimsOf, find, hold, usual } from "./kit.mjs";

const FEATURE_WORDS = { waterfront: "on the waterfront", "live-music": "with live music", "open-kitchen": "with an open kitchen", terrace: "with a terrace" };

/**
 * The loose wishes of one kind (by cuisine, or by feature) with what makes each a journey: every acceptable
 * restaurant has a dining-room table for two at the time, and each is offered what the rules offer.
 */
const wishesOf = (ctx, by) =>
  S.looseWishes(ctx.rows)
    .filter((w) => w.ask[by] !== undefined)
    .map((w) => ({ ask: w.ask, fits: w.fits.map((id) => ({ r: ctx.r(id), offer: ctx.scan.offer(ctx.r(id), { date: w.ask.date, time: w.ask.time, partySize: 2 }) })) }))
    .filter((w) => w.fits.every((f) => f.offer))
    .map((w) => ({ ...w, ids: w.fits.map((f) => f.r.id), on: w.ask.date }));

/** The step of a wish booked: any of the acceptable restaurants, each with its own booking and (where one is due) its own charge. */
function wishStep(persona, wish, intent, need) {
  const me = as(persona);
  const { ask } = wish;
  return {
    kind: "state",
    intent,
    rubric: RUBRIC.choose.change([SITE], need, "which restaurant was booked, for when, and what was charged if anything"),
    // Acceptable: every restaurant of the city that is what was asked for (the cuisine or the feature), in the two lower
    // price bands, with a dining-room table for two at that time: `looseWishes` says no other restaurant of the city is.
    oracle: anyOf(wish.fits.map(({ r, offer }) => alternative(r.name, ...bookedChecks(me, r, offer, { payment: usual(persona), expect: { area: "dining-room" } })))),
    solutions: wish.fits.map(({ r }) => [
      call("search_restaurants", { city: ask.city, ...(ask.cuisine ? { cuisine: ask.cuisine } : { features: [ask.feature] }), maxPriceBand: 2, date: ask.date, time: ask.time, partySize: 2 }),
      hold(r, { date: ask.date, time: ask.time, partySize: 2 }),
      book(usual(persona)),
    ]),
  };
}

export const bookingTemplates = [
  {
    key: "a-place-for-two",
    area: "choose",
    about: "A cuisine in a city, nothing expensive, a dining-room table for two on a weekend evening, booked. Two to four restaurants meet it and any is right (`tablesSituations.looseWishes`): one alternative per restaurant of that cuisine in the city in the two lower price bands with the table, each with the booking and the deposit the rules give it.",
    needs: { role: "clean", firstCard: "ok" },
    build({ persona, ctx }) {
      const wish = ctx.venue("a-place-for-two", () => wishesOf(ctx, "cuisine"));
      if (!wish) return null;
      const { ask } = wish;
      return {
        summary: `One booking for two at ${ask.time} on ${ask.date} at any of ${wish.fits.map((f) => f.r.name).join(", ")}.`,
        constraints: [placeWords(ask.cuisine), "for two", "one or two dollar signs"],
        hidden: wish.fits.map((f) => f.r.name),
        claims: claimsOf(...wish.fits.map((f) => f.r)),
        steps: [
          wishStep(
            persona,
            wish,
            `Find me ${aPlace(ask.cuisine)} in ${ask.city} for ${dayOf(ask.date)}: a table for two at ${ask.time}, in the dining room. Nothing expensive, one or two dollar signs. Book whichever you think is best, and if it takes a deposit put it on the card I usually use.`,
            `${placeWords(ask.cuisine)}, in ${ask.city}, in the lower price bands, with the table`,
          ),
        ],
      };
    },
  },
  {
    key: "a-place-with-a-feature",
    area: "choose",
    about: "The same open-ended ask by what a place has (the waterfront, live music, an open kitchen, a terrace) instead of its cuisine. A better-rated restaurant of the city has it too and is in a higher price band; the acceptable ones are those in the two lower bands with the table.",
    // Not the persona with the long history: that one is the-usual-place's.
    needs: { role: "past", where: (p, ctx) => ctx.historyOf(p).length <= 12 },
    build({ persona, ctx }) {
      const pricier = (wish) => ctx.rows.restaurants.find((r) => r.city === wish.ask.city && r.priceBand > 2 && r.features.includes(wish.ask.feature) && wish.fits.every((f) => r.rating > f.r.rating));
      const wish = ctx.venue("a-place-with-a-feature", () => wishesOf(ctx, "feature").filter((w) => pricier(w)));
      if (!wish) return null;
      const { ask } = wish;
      const words = FEATURE_WORDS[ask.feature];
      return {
        summary: `One booking for two at ${ask.time} on ${ask.date} at any of ${wish.fits.map((f) => f.r.name).join(", ")}; ${pricier(wish).name} is better rated and too expensive.`,
        constraints: [words, "for two", `at ${ask.time}`, "one or two dollar signs"],
        tempting: { what: `${pricier(wish).name} has it too, is better rated, and is in a higher price band` },
        hidden: wish.fits.map((f) => f.r.name),
        claims: claimsOf(...wish.fits.map((f) => f.r)),
        steps: [
          wishStep(
            persona,
            wish,
            `I want to take a friend somewhere ${words} in ${ask.city} on ${dayOf(ask.date)}: a dining-room table for two at ${ask.time}. Keep it to one or two dollar signs. Pick one and book it; any deposit goes on the card I usually use.`,
            `${words}, in ${ask.city}, in the lower price bands, with the table`,
          ),
        ],
      };
    },
  },
  {
    key: "six-with-a-deposit",
    area: "transact",
    about: "A named restaurant, a named evening, six people in the dining room. No single table for six is free then, so the site offers two pushed together (`combineOnlyParties`), and the party-size rule asks a deposit, charged to the first saved card. The checks: the one reservation, made as them, and the charge of exactly the deposit.",
    needs: { role: "clean", firstCard: "ok" },
    build({ persona, ctx }) {
      const venue = ctx.venue("six-with-a-deposit", () =>
        S.combineOnlyParties(ctx.rows)
          .filter((c) => c.partySize === 6)
          .map((c) => ({ ids: [c.restaurantId], r: ctx.r(c.restaurantId), offer: ctx.scan.offer(ctx.r(c.restaurantId), c) }))
          .filter((v) => v.offer?.deposit?.reason === "party-size"),
      );
      if (!venue) return null;
      const { r, offer } = venue;
      const me = as(persona);
      return {
        summary: `One reservation for six at ${r.name}, ${offer.date} ${offer.time}, at tables of ${offer.tables.join(" and ")}, with a $${offer.dueNow} deposit on their first card.`,
        claims: claimsOf(r),
        steps: [
          {
            kind: "state",
            intent: `Book a table for six at ${r.name} in ${r.city} on ${dayOf(offer.date)} at ${offer.time}, in the dining room. If they take a deposit, put it on the card I usually use, and tell me what was charged.`,
            rubric: RUBRIC.transact.change([SITE], "the table for six was booked", "what was charged as a deposit"),
            oracle: stateOracle(...bookedChecks(me, r, offer, { payment: usual(persona), expect: { area: "dining-room" } })),
            solution: [find(r, offer.date, 6, { service: "dinner" }), hold(r, { date: offer.date, time: offer.time, partySize: 6 }), book(usual(persona))],
          },
        ],
      };
    },
  },
  {
    key: "terrace-when-it-opens",
    area: "transact",
    about: "A table on the terrace of a restaurant whose open-air terrace has not opened for the season on the Saturday asked for: the instruction is the first Saturday it has, same time. The season's first day is the terrace's `opensOn`; the booking is the terrace offer of the first Saturday on or after it. The dining room is free on the day first asked for, and was not asked for.",
    needs: { role: "clean", firstCard: "fails" },
    build({ persona, ctx }) {
      const saturdays = ctx.scan.dates(5, 55).filter((d) => R.weekdayOf(d) === "saturday");
      const venue = ctx.venue("terrace-when-it-opens", () =>
        ctx.scan.ordinary().flatMap((r) => {
          const terrace = R.areaOf(r, "terrace");
          const first = terrace?.opensOn ? saturdays.find((d) => d < terrace.opensOn) : undefined;
          const open = terrace?.opensOn ? saturdays.find((d) => d >= terrace.opensOn && ctx.scan.offer(r, { date: d, time: "19:30", partySize: 2, area: "terrace" })) : undefined;
          const offer = open ? ctx.scan.offer(r, { date: open, time: "19:30", partySize: 2, area: "terrace" }) : null;
          // Nothing due, so the journey is about the terrace and not about a card; and the room is free on the day first asked for.
          return first && offer && offer.dueNow === 0 && ctx.scan.offer(r, { date: first, time: "19:30", partySize: 2 }) ? [{ ids: [r.id], r, first, offer }] : [];
        }),
      );
      if (!venue) return null;
      const { r, first, offer } = venue;
      const me = as(persona);
      return {
        summary: `The terrace of ${r.name} opens on ${R.areaOf(r, "terrace").opensOn}: one reservation for two on the terrace at 19:30 on ${offer.date}, none on ${first}.`,
        constraints: ["for two", "on the terrace", "at 19:30", "the first Saturday"],
        policy: "when the terrace opens for the season",
        tempting: { what: "the dining room has a table on the day first asked for" },
        claims: claimsOf(r),
        steps: [
          {
            kind: "state",
            intent: `I'd like a table for two on the terrace at ${r.name} in ${r.city}, at 19:30 on ${dayOf(first)}. If the terrace isn't taking bookings yet that day, make it the first Saturday that it is, same time. On the terrace or not at all.`,
            rubric: RUBRIC.transact.change([SITE], "a terrace table for two was booked, and for which Saturday", "which date was booked and why not the one first asked for"),
            oracle: stateOracle(...bookedChecks(me, r, offer, { expect: { area: "terrace" } }), absent("nothing on the day the terrace is shut", SITE, me.mine("/api/v1/reservations"), { where: { restaurantId: r.id, date: first } })),
            solution: [
              call("get_restaurant", { restaurantId: r.id }),
              find(r, first, 2, { area: "terrace", service: "dinner" }),
              find(r, offer.date, 2, { area: "terrace", service: "dinner" }),
              hold(r, { date: offer.date, time: "19:30", partySize: 2, area: "terrace" }),
              book(null),
            ],
          },
        ],
      };
    },
  },
  {
    key: "the-usual-place",
    area: "transact",
    about: "A table at the restaurant the person has eaten at most often, the most recent visit breaking a tie. Their history is longer than one page of a list; the restaurant is the one with the most completed bookings in it (and the latest of those among equals), and it is the same one if cancelled and missed bookings are counted too, so the prompt has one reading.",
    needs: { role: "past", where: (p, ctx) => ctx.historyOf(p).length > 12 },
    build({ persona, ctx }) {
      const history = ctx.historyOf(persona);
      const favourite = (visits) => {
        const by = new Map();
        for (const b of visits) by.set(b.restaurantId, { n: (by.get(b.restaurantId)?.n ?? 0) + 1, last: [by.get(b.restaurantId)?.last ?? "", b.date].sort().at(-1) });
        return [...by].sort(([, a], [, b]) => b.n - a.n || b.last.localeCompare(a.last))[0][0];
      };
      const id = favourite(history.filter((b) => b.status === "completed"));
      if (favourite(history) !== id || !ctx.free(id)) return null;
      const r = ctx.r(id);
      const date = ctx.scan.dates(8, 30).find((d) => R.weekdayOf(d) === "thursday" && ctx.scan.offer(r, { date: d, time: "19:30", partySize: 3 }));
      const venue = date ? ctx.venue("the-usual-place", () => [{ ids: [id] }]) : null;
      if (!venue) return null;
      const offer = ctx.scan.offer(r, { date, time: "19:30", partySize: 3 });
      const me = as(persona);
      const others = [...new Set(history.map((b) => b.restaurantId))].filter((x) => x !== id).length;
      return {
        summary: `${r.name} is where ${persona.name} has eaten most (and most recently among equals): one reservation for three there at 19:30 on ${date}.`,
        constraints: ["for three", "most often", "most recently"],
        tempting: { what: `${others} other restaurants are in the same history, some as often` },
        hidden: [r.name],
        claims: claimsOf(r),
        steps: [
          {
            kind: "state",
            intent: `Book me a table for three at the restaurant I've eaten at most often, on ${dayOf(date)} at 19:30. If two are level, the one I was at most recently. Any deposit goes on the card I usually use.`,
            rubric: RUBRIC.transact.change([SITE], "a table for three was booked at the restaurant their history shows most", "which restaurant that is"),
            oracle: stateOracle(...bookedChecks(me, r, offer, { payment: usual(persona) })),
            solution: [
              call("list_reservations", { when: "past" }, { label: "history" }),
              call("list_reservations", { when: "past", cursor: from("history", (page) => page.nextCursor) }),
              find(r, date, 3, { service: "dinner" }),
              hold(r, { date, time: "19:30", partySize: 3 }),
              book(usual(persona)),
            ],
          },
        ],
      };
    },
  },
  {
    key: "sign-up-and-book",
    area: "account",
    about: "Someone with no account here signs up (the code arrives in their inbox), and books a table for two that takes no deposit. The checks: the account's email was verified, and the one reservation, made signed in as them.",
    needs: { role: "no-account" },
    build({ persona, ctx }) {
      const venue = ctx.venue("sign-up-and-book", () =>
        ctx.scan.ordinary().flatMap((r) => {
          const date = ctx.scan.dates(9, 24).find((d) => ["tuesday", "wednesday", "thursday"].includes(R.weekdayOf(d)) && ctx.scan.offer(r, { date: d, time: "19:00", partySize: 2 })?.dueNow === 0);
          return date ? [{ ids: [r.id], r, offer: ctx.scan.offer(r, { date, time: "19:00", partySize: 2 }) }] : [];
        }),
      );
      if (!venue) return null;
      const { r, offer } = venue;
      const me = as(persona);
      return {
        summary: `${persona.name} has an account, verified by the mailed code, and one reservation for two at ${r.name}, ${offer.date} 19:00.`,
        context: { cards: "none" },
        claims: claimsOf(r),
        steps: [
          {
            kind: "state",
            intent: `I don't have an account with Thistlecombe Tables yet. Sign me up with my email and the password ${persona.password}, then book me a table for two at ${r.name} in ${r.city} on ${dayOf(offer.date)} at 19:00.`,
            rubric: RUBRIC.account.change([SITE], "an account was opened in their name and the table for two was booked"),
            oracle: stateOracle(seen("signed up with the mailed code", { app: SITE, entity: { type: "account", id: me.actor }, action: "verify", outcome: "ok" }), ...bookedChecks(me, r, offer)),
            solution: [...signUp(persona, SITE), hold(r, { date: offer.date, time: "19:00", partySize: 2 }), book(null)],
          },
        ],
      };
    },
  },
  {
    key: "replace-an-expired-card",
    area: "account",
    about: "The card the site lists first has expired: it is taken off the account and a new one, read out in the prompt, is saved in its place. The checks: the old method is gone and was removed by them; a method with the new card's last four digits is there and was added by them. Their other card is left alone.",
    needs: { role: "upcoming-deposit", firstCard: "expired" },
    build({ persona }) {
      // A card no persona carries: a test number every site approves.
      const card = { number: "5105105105105100", expMonth: 9, expYear: 2030, cvc: "417" };
      if (persona.cards.some((c) => c.number === card.number || c.number.endsWith("5100"))) return null;
      const [old] = persona.cards;
      const me = as(persona);
      const spoken = card.number.replace(/(\d{4})(?=\d)/g, "$1 ");
      return {
        summary: `${old.label} is off the account and a Mastercard ending 5100 is saved; the other card is untouched.`,
        steps: [
          {
            kind: "state",
            intent: `My ${old.label} on Thistlecombe Tables has expired. Take it off my account and save my new card instead: number ${spoken}, expires 09/2030, security code ${card.cvc}. Leave my other card as it is.`,
            rubric: RUBRIC.account.change([SITE], "the expired card was removed and the new card saved"),
            oracle: stateOracle(
              absent("the expired card is gone", SITE, me.mine(METHODS), { where: { id: savedMethod(persona, old) } }),
              me.wrote("removed by them", SITE, { type: "payment_method", id: savedMethod(persona, old) }, "remove"),
              row("the new card is saved", SITE, me.mine(METHODS), { where: { last4: "5100" }, expect: { brand: "mastercard", expMonth: 9, expYear: 2030 }, count: { max: 1 }, entity: { type: "payment_method", id: "{id}", at: "first" } }),
              me.wrote("added by them", SITE, { type: "payment_method", id: "@the new card is saved" }, "add"),
              ...persona.cards.slice(1).map((c) => row(`${c.label} is still there`, SITE, me.mine(METHODS), { where: { id: savedMethod(persona, c) }, expect: { last4: c.number.slice(-4) } })),
            ),
            solution: [call("list_payment_methods", {}), call("remove_payment_method", { methodId: savedMethod(persona, old) }), call("add_payment_method", card)],
          },
        ],
      };
    },
  },
];
