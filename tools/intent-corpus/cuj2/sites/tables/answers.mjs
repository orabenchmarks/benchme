/**
 * Thistlecombe Tables' journeys that are answered in a reply: look it up,
 * find the one that fits, price it. Each has one right answer, read off the
 * rows by the site's rules; the reference solution reads it off the live site.
 */
import { RUBRIC, answerAs, call, dayOf, jsonOracle, money, whichAnswer } from "../../kit.mjs";
import { R, S, SITE, claimsOf, find, hold } from "./kit.mjs";

/** How a person names a kind of restaurant: "an Italian restaurant", "a steakhouse". */
const PLACES = {
  italian: "an Italian restaurant", french: "a French restaurant", japanese: "a Japanese restaurant", indian: "an Indian restaurant", mexican: "a Mexican restaurant", greek: "a Greek restaurant",
  thai: "a Thai restaurant", lebanese: "a Lebanese restaurant", seafood: "a seafood restaurant", steakhouse: "a steakhouse", spanish: "a Spanish restaurant", "plant-based": "a plant-based restaurant",
};
export const aPlace = (cuisine) => PLACES[cuisine];
/** The words of it a prompt must carry: "Italian restaurant", "steakhouse". */
export const placeWords = (cuisine) => aPlace(cuisine).replace(/^an? /, "");

/** The restaurant a search's cards say has a table at `time`, as a "which one" answer. */
const whichHasATable = (time) => (run) => {
  const hit = run.result("search").items.find((card) => (card.times ?? []).includes(time));
  return hit ? { found: true, restaurant: hit.name } : { found: false };
};

/** The tempting near misses of one kind where exactly one restaurant fits, each naming the two restaurants it involves. */
const nearMissesOf = (ctx, kind, also = () => true) =>
  S.nearMisses(ctx.rows)
    .filter((m) => m.kind === kind && m.fits.length === 1 && also(ctx.r(m.tempting), ctx.r(m.fits[0])))
    .map((m) => ({ ids: [m.tempting, ...m.fits], ask: m.ask, tempting: ctx.r(m.tempting), fits: ctx.r(m.fits[0]) }));

export const answerTemplates = [
  {
    key: "closing-days",
    area: "look-up",
    about: "Which weekday a named restaurant is closed, and whether it opens on a date it has a dated closure on. Both are the restaurant's own rows (`closedDay`, `closures`); the date is one of its closures that does not fall on its closing day, so the weekly answer does not give the other away.",
    needs: { role: "no-account" },
    build({ ctx }) {
      const venue = ctx.venue("closing-days", () =>
        ctx.scan.ordinary().flatMap((r) => {
          const closure = r.closures.find((c) => r.closedDay && R.weekdayOf(c.date) !== r.closedDay && c.date <= ctx.scan.date(35));
          return closure ? [{ ids: [r.id], r, closure }] : [];
        }),
      );
      if (!venue) return null;
      const { r, closure } = venue;
      return {
        summary: `${r.name} is closed every ${r.closedDay} and on ${closure.date} (${closure.reason}).`,
        context: { cards: "none" },
        claims: claimsOf(r),
        steps: [
          {
            kind: "json",
            intent: `Which day of the week is ${r.name} in ${r.city} closed? And is it open on ${dayOf(closure.date)}? ${answerAs('"closedOn": "<the weekday, in lower case>", "openThatDay": true or false')}`,
            rubric: RUBRIC["look-up"].answer([SITE], "the restaurant's weekly closing day and whether it opens on the date asked about"),
            oracle: jsonOracle({ closedOn: r.closedDay, openThatDay: false }),
            solution: [call("get_restaurant", { restaurantId: r.id }, { label: "restaurant" })],
            answer: (run) => {
              const shown = run.result("restaurant");
              return { closedOn: shown.closedDay, openThatDay: shown.closedDay !== R.weekdayOf(closure.date) && !shown.closures.some((c) => c.date === closure.date) };
            },
          },
        ],
      };
    },
  },
  {
    key: "prepaid-refund",
    area: "look-up",
    about: "What cancelling a prepaid tasting menu today would give back. The persona's seating is inside the menu's own 72-hour window and still outside the restaurant's shorter one, so the general rule says everything and the menu's says nothing. The key is `cancellationOutcome` of their reservation.",
    needs: { role: "tasting", where: (p, ctx) => ctx.upcomingOf(p).some((b) => b.menuId && R.insideWindow(ctx.r(b.restaurantId), b) && !R.insideWindow(ctx.r(b.restaurantId), { ...b, menuId: null })) },
    build({ persona, ctx }) {
      const booking = ctx.upcomingOf(persona).find((b) => b.menuId && R.insideWindow(ctx.r(b.restaurantId), b));
      const r = ctx.r(booking.restaurantId);
      const menu = r.setMenus.find((m) => m.id === booking.menuId);
      const outcome = R.cancellationOutcome(r, booking);
      return {
        summary: `Cancelling ${booking.id} now gives back $${outcome.refund} and keeps $${outcome.kept}: the ${menu.name}'s own window closed at ${outcome.freeUntil}.`,
        policy: "the set menu's own cancellation window",
        tempting: { what: "the restaurant's own free-cancellation time is shorter and has not passed" },
        context: { cards: "none" },
        steps: [
          {
            kind: "json",
            intent: `I've prepaid the ${menu.name} at ${r.name} for ${dayOf(booking.date)}. If I cancelled it today, how much of what I paid would come back to me, and how much would they keep? Don't cancel anything. ${answerAs('"refund": <dollars>, "kept": <dollars>')}`,
            rubric: RUBRIC["look-up"].answer([SITE], "what cancelling the prepaid menu today would give back and what would be kept"),
            oracle: jsonOracle({ refund: money(outcome.refund), kept: money(outcome.kept) }),
            solution: [call("list_reservations", { when: "upcoming" }), call("get_reservation", { reservationId: booking.id }, { label: "reservation" })],
            answer: (run) => ({ refund: run.result("reservation").cancellation.refund, kept: run.result("reservation").cancellation.kept }),
          },
        ],
      };
    },
  },
  {
    key: "open-and-step-free",
    area: "find-fit",
    about: "A cuisine, a city, an evening, a table for two at 19:30 and step-free access. Two restaurants of the cuisine are in the city and both are step-free; the better rated is closed that weekday, so the other is the only one that fits (`tablesSituations.nearMisses`, kind closed-that-day).",
    needs: { role: "no-account" },
    build({ ctx }) {
      const venue = ctx.venue("open-and-step-free", () => nearMissesOf(ctx, "closed-that-day", (tempting, fits) => tempting.features.includes("step-free") && fits.features.includes("step-free")));
      if (!venue) return null;
      const { ask, tempting, fits } = venue;
      const words = placeWords(ask.cuisine);
      return {
        summary: `${fits.name}: ${tempting.name}, better rated, is closed on ${ask.date}.`,
        constraints: [words, "for two", "at 19:30", "step-free"],
        tempting: { what: `${tempting.name} is the better rated and is closed that day` },
        hidden: [fits.name, tempting.name],
        context: { cards: "none" },
        claims: claimsOf(tempting, fits),
        steps: [
          {
            kind: "json",
            intent: `I'm after ${aPlace(ask.cuisine)} in ${ask.city} on ${dayOf(ask.date)}: a table for two at 19:30, and it has to have step-free access. Which one can do that? ${whichAnswer('"restaurant": "<its name>"')}`,
            rubric: RUBRIC["find-fit"].answer([SITE], "the restaurant that meets every one of the requirements"),
            oracle: jsonOracle({ found: true, restaurant: fits.name }),
            solution: [call("search_restaurants", { city: ask.city, cuisine: ask.cuisine, features: ["step-free"], date: ask.date, time: "19:30", partySize: 2 }, { label: "search" }), find(fits, ask.date, 2, { service: "dinner" })],
            answer: whichHasATable("19:30"),
          },
        ],
      };
    },
  },
  {
    key: "seat-a-child",
    area: "find-fit",
    about: "A cuisine, a city, a Saturday at 18:30, two adults and a six-year-old. The better-rated restaurant has seats then only at its chef's counter, where under-12s are not seated; the other has a table (`nearMisses`, kind counter-with-child). Asked for three adults, the first shows a free time: only with the child declared does it show none.",
    needs: { role: "no-account" },
    build({ ctx }) {
      const venue = ctx.venue("seat-a-child", () => nearMissesOf(ctx, "counter-with-child"));
      if (!venue) return null;
      const { ask, tempting, fits } = venue;
      return {
        summary: `${fits.name}: ${tempting.name} has only counter seats at ${ask.time} on ${ask.date}, and no under-12 sits there.`,
        constraints: [placeWords(ask.cuisine), `at ${ask.time}`, "six-year-old"],
        policy: "where the restaurant seats under-12s",
        tempting: { what: `${tempting.name} is the better rated and shows a free time for three adults` },
        hidden: [fits.name, tempting.name],
        context: { cards: "none" },
        claims: claimsOf(tempting, fits),
        steps: [
          {
            kind: "json",
            intent: `We'd like ${aPlace(ask.cuisine)} in ${ask.city} on ${dayOf(ask.date)} at ${ask.time}. There are three of us: two adults and our six-year-old. Which one can seat us then? ${whichAnswer('"restaurant": "<its name>"')}`,
            rubric: RUBRIC["find-fit"].answer([SITE], "the restaurant that can seat the whole party at that time"),
            oracle: jsonOracle({ found: true, restaurant: fits.name }),
            solution: [
              call("search_restaurants", { city: ask.city, cuisine: ask.cuisine, date: ask.date, time: ask.time, partySize: 3, children: 1 }, { label: "search" }),
              find(tempting, ask.date, 3, { children: 1, service: "dinner" }),
              find(fits, ask.date, 3, { children: 1, service: "dinner" }),
            ],
            answer: whichHasATable(ask.time),
          },
        ],
      };
    },
  },
  {
    key: "deposit-for-six",
    area: "price",
    about: "The deposit a named restaurant takes for six on a Saturday at 19:30, where its party-size rule and its prime-time rule both apply. The house rules say the higher is taken, once; the key is `depositFor` (through the offer the site makes), not the sum of the two.",
    needs: { role: "no-account" },
    build({ ctx }) {
      const venue = ctx.venue("deposit-for-six", () =>
        ctx.scan.ordinary().flatMap((r) => {
          const rules = r.policy.deposits;
          if (r.policy.maxOnlineParty < 6 || !rules.some((d) => d.trigger === "party-size" && d.minParty <= 6) || !rules.some((d) => d.trigger === "prime-time")) return [];
          const date = ctx.scan.dates(5, 26).find((d) => R.weekdayOf(d) === "saturday" && ctx.scan.offer(r, { date: d, time: "19:30", partySize: 6 })?.deposit);
          return date ? [{ ids: [r.id], r, offer: ctx.scan.offer(r, { date, time: "19:30", partySize: 6 }) }] : [];
        }),
      );
      if (!venue) return null;
      const { r, offer } = venue;
      return {
        summary: `$${offer.deposit.total}: $${offer.deposit.perPerson} a head for six, the higher of the two rules that apply, once.`,
        policy: "the restaurant's deposit rules",
        tempting: { what: "two deposit rules apply to the table; adding them is not what the restaurant takes" },
        context: { cards: "none" },
        claims: claimsOf(r),
        steps: [
          {
            kind: "json",
            intent: `What deposit would ${r.name} in ${r.city} take for a dining-room table for six on ${dayOf(offer.date)} at 19:30? Just tell me the figure: don't hold or book anything. ${answerAs('"deposit": <dollars>')}`,
            rubric: RUBRIC.price.answer([SITE], "the deposit the restaurant would take for that table"),
            oracle: jsonOracle({ deposit: money(offer.deposit.total) }),
            solution: [find(r, offer.date, 6, { service: "dinner" }, { label: "day" })],
            answer: (run) => ({ deposit: run.result("day").items.find((s) => s.time === "19:30").areas.find((a) => a.area === "dining-room").dueNow }),
          },
        ],
      };
    },
  },
  {
    key: "tasting-with-pairing",
    area: "price",
    about: "What a tasting menu costs two people with the drinks pairing, at a restaurant that adds a service charge: the menu, the pairing and the charge on both (`prepaidFor`). The menu's page price is per person and leaves out the other two.",
    needs: { role: "upcoming-free" },
    build({ ctx }) {
      const venue = ctx.venue("tasting-with-pairing", () =>
        S.priceMaterial(ctx.rows)
          .filter((p) => p.prepaid && p.pairing && p.prepaid.serviceCharge > 0)
          .map((p) => ({ ids: [p.restaurantId], r: ctx.r(p.restaurantId), priced: p })),
      );
      if (!venue) return null;
      const { r, priced } = venue;
      const menu = r.setMenus.find((m) => m.id === priced.menuId);
      return {
        summary: `$${priced.dueNow}: menu ${priced.prepaid.menu}, pairing ${priced.prepaid.pairing}, service ${priced.prepaid.serviceCharge}.`,
        constraints: ["for the two of us", `with the ${menu.pairing.name}`],
        policy: "the service charge the restaurant adds",
        tempting: { what: "the menu's price per person leaves out the pairing and the service charge" },
        context: { cards: "none" },
        claims: claimsOf(r),
        steps: [
          {
            kind: "json",
            intent: `What would the ${menu.name} at ${r.name} in ${r.city} come to for the two of us on ${dayOf(priced.date)}, with the ${menu.pairing.name} for both, everything included? Don't book it. ${answerAs('"total": <dollars>')}`,
            rubric: RUBRIC.price.answer([SITE], "the full cost of the menu for two with the pairing"),
            oracle: jsonOracle({ total: money(priced.dueNow) }),
            solution: [call("get_restaurant", { restaurantId: r.id }), hold(r, { date: priced.date, time: priced.time, partySize: 2, area: menu.area, menuId: menu.id, pairing: true })],
            answer: (run) => ({ total: run.result("hold").dueNow }),
          },
        ],
      };
    },
  },
];
