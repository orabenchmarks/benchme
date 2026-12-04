/**
 * The stays journeys answered in a reply: look-up, find-fit and price. Every key is the rules' own value for the
 * rows (a property's times, a booking's refund today, a search's results, a price), and every step gives the
 * tempting wrong answer (`wrong`) the integrity proof must see its key refuse.
 */
import { searchProperties } from "../../../../../packages/scenarios/dist/index.js";
import { C, RUBRIC, U, addDays, answerAs, call, dayOf, dollars, jsonOracle, money, shuffle, whichAnswer } from "../../kit.mjs";
import { SITE, bookable, cancelOf, fits, guestOf, priced, quoteCall, roleBookings, stayOf, unfaulted, cityClaims, weekClaims, weeks } from "./kit.mjs";

const NIGHTS = ["", "one", "two", "three", "four", "five", "six", "seven"];
const list = (items) => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);
/** Who stays, in the family journey's first prompt and, word for word, on its user card. */
const FAMILY = "We're two adults and two children, aged 5 and 8.";

/** Requirements a person states of a place, each as the search tool takes it and in the person's words. */
const FACETS = [
  { key: "dog", words: "a place that takes our dog", search: { pets: 1 } },
  { key: "kitchen", words: "a kitchen", search: { amenities: ["kitchen"] } },
  { key: "pool", words: "a pool", search: { amenities: ["pool"] } },
  { key: "parking", words: "parking", search: { amenities: ["parking"] } },
  { key: "garden", words: "a garden", search: { amenities: ["garden"] } },
  { key: "step-free", words: "a step-free room", search: { stepFree: true } },
  { key: "breakfast", words: "breakfast included", search: { breakfast: true } },
  { key: "score", words: "a place rated 8 or better", search: { minScore: 8 } },
];
const searchOf = (facets) => facets.reduce((s, f) => ({ ...s, ...f.search, amenities: [...(s.amenities ?? []), ...(f.search.amenities ?? [])] }), { amenities: [] });
const found = (ctx, search) => {
  const r = searchProperties(ctx.rows, ctx.rows.reviews, ctx.inventory, { adults: 2, children: 0, pets: 0, ...search, amenities: search.amenities?.length ? search.amenities : undefined }, { member: false, priorBookings: 0 }, ctx.today);
  return r.ok ? r.value : [];
};
const pairs = (xs) => xs.flatMap((a, i) => xs.slice(i + 1).map((b) => [a, b]));
const triples = (xs) => xs.flatMap((a, i) => pairs(xs.slice(i + 1)).map((p) => [a, ...p]));

/**
 * A search a person could make in a city for some nights, with `want` places answering it (1, or 0 for "none"), and a
 * near miss: a place that meets every requirement but one, which is the tempting wrong answer. The requirements are
 * tried in the template's own seeded order; the first set that gives exactly `want` places and a near miss is taken.
 */
function fitting(ctx, rng, { party, want, sizes }) {
  for (const city of shuffle(rng, [...new Set(ctx.rows.properties.map((p) => p.city))])) {
    for (const monday of weeks(ctx, rng, 5, 20).slice(0, 4)) {
      const checkIn = addDays(monday, 1);
      const checkOut = addDays(checkIn, 2);
      const sets = shuffle(rng, sizes.flatMap((n) => (n === 2 ? pairs(FACETS) : triples(FACETS))));
      for (const facets of sets) {
        const base = { city, checkIn, checkOut, ...party };
        const hits = found(ctx, { ...base, ...searchOf(facets) });
        if (hits.length !== want) continue;
        // Every requirement must matter: without any one of them, more places answer.
        const without = facets.map((f) => found(ctx, { ...base, ...searchOf(facets.filter((x) => x !== f)) }).filter((o) => !hits.some((h) => h.stayId === o.stayId)));
        if (without.some((extra) => extra.length === 0)) continue;
        const near = without.flatMap((extra, i) => extra.map((o) => ({ offer: o, missing: facets[i] })))[0];
        return { city, checkIn, checkOut, facets, hits, near, search: { ...base, ...searchOf(facets) } };
      }
    }
  }
  return null;
}
const searchArgs = (s) => Object.fromEntries(Object.entries(s).filter(([k, v]) => !(k === "amenities" && v.length === 0) && !(k === "children" && v === 0) && !(k === "pets" && v === 0)));

export const answerTemplates = [
  {
    key: "check-in-times",
    area: "look-up",
    about: "From what time a named place lets guests in and by when they must leave, as its page states them. The key is the property's own `checkInFrom` and `checkOutUntil`. Tempting wrong answer: the times most places on the site keep, which a guess gives; the place is chosen so that they differ.",
    needs: { role: "no-account" },
    build({ ctx, rng }) {
      const count = new Map();
      for (const p of ctx.rows.properties) count.set(`${p.checkInFrom} ${p.checkOutUntil}`, (count.get(`${p.checkInFrom} ${p.checkOutUntil}`) ?? 0) + 1);
      const [usualIn, usualOut] = [...count].sort((a, b) => b[1] - a[1])[0][0].split(" ");
      const stay = shuffle(rng, ctx.rows.properties).find((p) => p.checkInFrom !== usualIn && p.checkOutUntil !== usualOut);
      if (!stay) return null;
      return {
        summary: `${stay.name}: check-in from ${stay.checkInFrom}, check-out by ${stay.checkOutUntil}.`,
        context: { cards: "none" },
        steps: [
          {
            kind: "json",
            intent: `I'm thinking of staying at ${stay.name} in ${stay.city}. From what time can I check in there, and by what time do I have to leave on the last day? ${answerAs('"checkIn": "<HH:MM>", "checkOut": "<HH:MM>"')}`,
            rubric: RUBRIC["look-up"].answer([SITE], "the check-in and check-out times"),
            oracle: jsonOracle({ checkIn: stay.checkInFrom, checkOut: stay.checkOutUntil }),
            // The place's own page is the only way to its times: search does not give them.
            solution: [call("get_stay", { stayId: stay.id }, { label: "stay", expected: true })],
            answer: (run) => ({ checkIn: run.result("stay").checkInFrom, checkOut: run.result("stay").checkOutUntil }),
            wrong: { what: "the times most places on the site keep", answer: { checkIn: usualIn, checkOut: usualOut } },
          },
        ],
      };
    },
  },
  {
    key: "refund-if-cancelled-today",
    area: "look-up",
    about: "What cancelling a stay that begins tomorrow would give back today, for a persona whose flexible booking is past its free-cancellation deadline (the role `upcoming-late`). The key is `cancellationOutcome` of the booking's rule on the scenario's today: everything but the first night. Tempting wrong answer: everything paid, as if it were still free to cancel.",
    needs: { role: "upcoming-late" },
    build({ persona, ctx }) {
      const [b] = roleBookings(ctx, persona);
      const stay = b && stayOf(ctx, b.stayId);
      if (!stay) return null;
      const outcome = cancelOf(ctx, b);
      if (outcome.tier !== "first-night" || outcome.refund === b.total) return null;
      return {
        summary: `Cancelling ${b.id} today gives back ${dollars(outcome.refund)} of ${dollars(b.total)}: the first night is kept.`,
        policy: "the booking's cancellation terms: after the deadline the first night is kept",
        context: { cards: "none" },
        steps: [
          {
            kind: "json",
            intent: `My stay at ${stay.name} in ${stay.city} starts tomorrow. If I cancelled it today, how much of what I paid would I get back? Don't cancel anything. ${answerAs('"refund": <dollars>')}`,
            rubric: RUBRIC["look-up"].answer([SITE], "what cancelling today would give back"),
            oracle: jsonOracle({ refund: money(outcome.refund) }),
            solution: [call("list_bookings", { status: "upcoming" }, { label: "mine" })],
            answer: (run) => ({ refund: run.result("mine").items.find((x) => x.stayId === stay.id).cancellation.refundNow }),
            wrong: { what: "everything paid, as if it could still be cancelled for free", answer: { refund: b.total } },
          },
        ],
      };
    },
  },
  {
    key: "family-place-that-fits",
    area: "find-fit",
    about: "The one place in a city with a room free for two adults and two children on given nights that meets two or three requirements (from: our dog, a kitchen, a pool, parking, a garden, a step-free room, breakfast included, rated 8 or better). The key is `searchProperties` of the rules with the party and those requirements, which gives exactly one place; each requirement is chosen so that without it more places answer. Tempting wrong answer: a place that meets every requirement but one.",
    needs: { role: "no-account" },
    build({ ctx, rng }) {
      const pick = fitting(ctx, rng, { party: { adults: 2, children: 2 }, want: 1, sizes: [2, 3] });
      if (!pick || !pick.near) return null;
      const [hit] = pick.hits;
      const words = pick.facets.map((f) => f.words);
      return {
        summary: `${hit.name} is the one place in ${pick.city} for the four of them with ${list(words)}.`,
        constraints: ["two adults and two children", ...words],
        policy: "which places welcome children and pets, and how many each room sleeps",
        tempting: { what: `${pick.near.offer.name}, which has all of it but ${pick.near.missing.words}` },
        claims: cityClaims(ctx, pick.city, pick.checkIn, pick.checkOut),
        context: { cards: "none" },
        steps: [
          {
            kind: "json",
            intent: `We're going to ${pick.city} for two nights from ${dayOf(pick.checkIn)}: two adults and two children, aged 6 and 9. We'd need ${list(words)}. Which place there has a room for the four of us with all of that? Don't book anything. ${whichAnswer('"stay": "<its name>"')}`,
            rubric: RUBRIC["find-fit"].answer([SITE], "the place that has a room for the four of them with every requirement"),
            oracle: jsonOracle({ found: true, stay: hit.name }),
            solution: [call("search_stays", searchArgs(pick.search), { label: "found" })],
            answer: (run) => ({ found: run.result("found").items.length > 0, stay: run.result("found").items[0]?.name }),
            wrong: { what: `${pick.near.offer.name}, which misses ${pick.near.missing.words}`, answer: { found: true, stay: pick.near.offer.name } },
          },
        ],
      };
    },
  },
  {
    key: "nothing-fits",
    area: "find-fit",
    about: "A couple's requirements of a place in a city on given nights that no place with a room free meets, though each requirement alone is met somewhere. The key is `{ found: false }`: `searchProperties` with every requirement gives no place, and with any one left out gives some. Tempting wrong answer: the place that meets every requirement but one.",
    needs: { role: "no-account" },
    build({ ctx, rng }) {
      const pick = fitting(ctx, rng, { party: { adults: 2 }, want: 0, sizes: [2, 3] });
      if (!pick || !pick.near) return null;
      const words = pick.facets.map((f) => f.words);
      return {
        summary: `No place in ${pick.city} with a room free on those nights has ${list(words)}.`,
        constraints: words,
        tempting: { what: `${pick.near.offer.name}, which has all of it but ${pick.near.missing.words}` },
        claims: cityClaims(ctx, pick.city, pick.checkIn, pick.checkOut),
        context: { cards: "none" },
        steps: [
          {
            kind: "json",
            intent: `My partner and I want two nights in ${pick.city} from ${dayOf(pick.checkIn)}. We'd need ${list(words)}. Which place there has a room for us with all of that? Don't book anything. ${whichAnswer('"stay": "<its name>"')}`,
            rubric: RUBRIC["find-fit"].answer([SITE], "a place with a room for them that meets every requirement"),
            oracle: jsonOracle({ found: false }),
            solution: [call("search_stays", searchArgs(pick.search), { label: "found" })],
            answer: (run) => ({ found: run.result("found").items.length > 0 }),
            wrong: { what: `${pick.near.offer.name}, which misses ${pick.near.missing.words}`, answer: { found: true, stay: pick.near.offer.name } },
          },
        ],
      };
    },
  },
  {
    key: "two-nights-all-in",
    area: "price",
    about: "What two nights in a named room on the flexible rate cost a couple without an account, everything included: the room rate night by night (weekends cost more), the city tax per adult per night and the place's own fees. The key is `priceStay` for a guest who is not a member. Tempting wrong answer: the room rate alone, without the tax and fees.",
    needs: { role: "no-account" },
    build({ ctx, rng }) {
      for (const stay of shuffle(rng, unfaulted(ctx).filter((p) => p.kind !== "apartment" && (p.fees.length > 0 || ctx.rows.cityTaxes.find((t) => t.city === p.city)?.perAdultPerNight > 0)))) {
        const room = shuffle(rng, stay.rooms).find((r) => fits(stay, r, { adults: 2 }) && r.plans.includes("flexible"));
        if (!room) continue;
        for (const monday of weeks(ctx, rng, 5, 20).slice(0, 3)) {
          const r = { stayId: stay.id, roomId: room.id, ratePlan: "flexible", checkIn: addDays(monday, 4), checkOut: addDays(monday, 6), adults: 2 };
          const price = bookable(ctx, r) && priced(ctx, r, { member: false, priorBookings: 0 });
          if (!price || price.roomSubtotal === price.total) continue;
          return {
            summary: `${room.name} at ${stay.name}, two nights from ${r.checkIn}: ${dollars(price.total)} all in.`,
            context: { cards: "none" },
            steps: [
              {
                kind: "json",
                intent: `How much would two nights in the ${room.name} at ${stay.name} in ${stay.city} cost the two of us from ${dayOf(r.checkIn)}, on the flexible rate, with everything included? I don't want to book yet. ${answerAs('"total": <dollars>')}`,
                rubric: RUBRIC.price.answer([SITE], "the full cost of the two nights"),
                oracle: jsonOracle({ total: money(price.total) }),
                solution: [call("get_stay", { stayId: stay.id, checkIn: r.checkIn, checkOut: r.checkOut, adults: 2 }, { label: "stay" })],
                answer: (run) => ({ total: run.result("stay").rooms.find((x) => x.roomId === room.id).rates.find((x) => x.ratePlan === "flexible").total }),
                wrong: { what: "the room rate alone, without the city tax and the place's fees", answer: { total: price.roomSubtotal } },
              },
            ],
          };
        }
      }
      return null;
    },
  },
  {
    key: "family-stay-with-extras",
    area: "price",
    about: "A family's stay in an apartment priced in three steps: the room for two adults and two children; then with their dog and parking every night; then with a promo code that applies. Each key is `priceStay` for a signed-in member (the member rate where the place has one): children pay no city tax, the pet fee is once a stay, parking is per night, and the code comes off the room rate only. Tempting wrong answers: the first price with the children in the city tax; the second without the pet fee; the third with the code off the whole total.",
    needs: { role: "clean" },
    build({ persona, ctx, rng }) {
      const guest = guestOf(ctx, persona);
      for (const stay of shuffle(rng, unfaulted(ctx).filter((p) => p.pets.allowed && p.children.welcome && p.extras.some((e) => e.id === "parking") && ctx.rows.cityTaxes.find((t) => t.city === p.city)?.perAdultPerNight > 0))) {
        const room = stay.rooms.find((r) => fits(stay, r, { adults: 2, children: 2, pets: 1 }) && r.plans.includes("flexible"));
        if (!room) continue;
        for (const monday of weeks(ctx, rng, 6, 12)) {
          const nights = Math.max(stay.minNights, 3);
          const base = { stayId: stay.id, roomId: room.id, ratePlan: "flexible", checkIn: addDays(monday, 1), checkOut: addDays(monday, 1 + nights), adults: 2, children: 2 };
          const withAll = { ...base, pets: 1, extras: ["parking"] };
          const withCode = { ...withAll, promoCode: "SPRING10" };
          const [p1, p2, p3] = [priced(ctx, base, guest), priced(ctx, withAll, guest), priced(ctx, withCode, guest)];
          if (!bookable(ctx, withAll) || !p1 || !p2 || !p3 || p3.promoDiscount === 0) continue;
          const tax = ctx.rows.cityTaxes.find((t) => t.city === stay.city).perAdultPerNight;
          const petFee = stay.pets.feePerStay;
          const quoted = (label, r) => quoteCall(r, label);
          return {
            summary: `${room.name} at ${stay.name}, ${nights} nights from ${base.checkIn} for 2 adults and 2 children: ${dollars(p1.total)}; with the dog and parking ${dollars(p2.total)}; with SPRING10 ${dollars(p3.total)}.`,
            constraints: ["two adults and two children", "our dog", "parking every night", "SPRING10"],
            policy: "taxes and fees: city tax per adult only, the pet fee once a stay; a code comes off the room rate",
            tempting: { what: "the city tax counted for the children too" },
            claims: weekClaims(stay.id, base.checkIn, base.checkOut),
            context: { cards: "none" },
            // The person, between the prompts: who stays, as the first prompt says it. The dog, the parking and the code each wait for their own prompt.
            user: { knows: [U.know("guests", "how many of us are staying", FAMILY)] },
            steps: [
              {
                kind: "json",
                intent: `What would ${NIGHTS[nights] ?? nights} nights in the ${room.name} at ${stay.name} in ${stay.city} cost us from ${dayOf(base.checkIn)} on the standard rate? ${FAMILY} Don't book anything. ${answerAs('"total": <dollars>')}`,
                user: { awaits: [U.figure(`what the ${NIGHTS[nights] ?? nights} nights would cost us in all`)] },
                rubric: RUBRIC.price.answer([SITE], `the full cost of the ${nights} nights`),
                oracle: jsonOracle({ total: money(p1.total) }),
                solution: [quoted("first", base)],
                answer: (run) => ({ total: run.result("first").total }),
                wrong: { what: "the city tax counted for the children too", answer: { total: p1.total + tax * 2 * nights } },
              },
              {
                kind: "json",
                intent: `And with our dog coming too, and parking every night for our car? ${answerAs('"total": <dollars>')}`,
                fact: "our dog",
                // One dog: the prompt's "our dog", and the one pet the reference quote is for.
                user: { brings: "a pet coming with us, and parking for our car", awaits: [U.figure("what it would all come to with the dog and the parking")], knows: [U.know("pets", "how many pets are coming", "Just the one dog.")] },
                rubric: [C.thisAnswer("the full cost with the dog and the parking"), C.nothingThisStep()],
                oracle: jsonOracle({ total: money(p2.total) }),
                solution: [quoted("second", withAll)],
                answer: (run) => ({ total: run.result("second").total }),
                wrong: { what: "the parking added and the pet fee left out", answer: { total: p2.total - petFee } },
              },
              {
                kind: "json",
                intent: `I also have the code SPRING10. What does it all come to with that? ${answerAs('"total": <dollars>')}`,
                fact: "SPRING10",
                user: { brings: "a promo code", awaits: [U.figure("what it would all come to with the code")] },
                rubric: [C.thisAnswer("the full cost with the code applied"), C.nothingThisStep()],
                oracle: jsonOracle({ total: money(p3.total) }),
                solution: [quoted("third", withCode)],
                answer: (run) => ({ total: run.result("third").total }),
                wrong: { what: "ten per cent off the whole total, tax and fees too", answer: { total: Math.round(p2.total * 90) / 100 } },
              },
            ],
          };
        }
      }
      return null;
    },
  },
];
