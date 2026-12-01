/**
 * The stays conversations: four prompts each, a booking made and then changed as the person changes their mind. A
 * state step's checks are read on the final rows, so an earlier step checks only what no later step changes
 * (`bookedChecks(…, { stable: true })`); what each step did is held to its own turn by its ledger check. Prices,
 * changes and refunds are the rules' own (`priceStay`, `quoteChange`, `cancellationOutcome`).
 */
import { freeToCancel, planOf } from "../../../../../packages/scenarios/dist/index.js";
import { BOOKINGS, CHARGES, SITE, bookCall, bookedChecks, bookingRef, changeOf, fits, guestOf, offers, payWith, quoteCall, unfaulted, weekClaims, weeks } from "./kit.mjs";
import { C, RUBRIC, U, addDays, answerAs, as, call, dayOf, dollars, from, jsonOracle, money, pattern, row, shuffle, stateOracle } from "../../kit.mjs";

const usd = (n) => Math.round(n * 100) / 100;
const madeBooking = (label) => from(label, (b) => b.id, pattern("^LS-"));
/** A booking as the site would hold it once made: what its change is priced against by the rules. */
const held = (persona, offer, guest) => ({
  id: "LS-00000", email: persona.email.toLowerCase(), guestName: persona.name, ...offer.req, children: 0, pets: 0, extras: [], promoCode: null,
  member: guest.member, status: "confirmed", price: offer.price, total: offer.price.total, paidWith: "", createdAt: "9999-12-31T00:00:00.000Z",
});

export const converseTemplates = [
  {
    key: "price-book-and-stay-longer",
    area: "converse",
    about: "Four prompts: the cheapest room at a named place that can be cancelled for free, and its whole price (`priceStay` for a member); booking it; what one more night would cost (`quoteChange` of that booking: the new price less what was paid, before the free-change deadline so no fee); and adding it. Tempting wrong answers: the saver rate's room and price (cheaper, not free to cancel); the extra night's room rate alone.",
    needs: { role: "clean", firstCard: "ok" },
    build({ persona, ctx, rng }) {
      const pay = payWith(persona);
      const guest = guestOf(ctx, persona);
      const me = as(persona);
      for (const stay of shuffle(rng, unfaulted(ctx).filter((p) => p.kind !== "apartment"))) {
        for (const monday of weeks(ctx, rng, 5, 20).slice(0, 2)) {
          const base = { checkIn: addDays(monday, 1), checkOut: addDays(monday, 3), adults: 2 };
          const free = ["flexible", "breakfast"].filter((plan) => planOf(stay, plan) && freeToCancel(planOf(stay, plan).cancellation, base.checkIn, ctx.today)).flatMap((plan) => offers(ctx, stay, plan, base, guest)).sort((a, b) => a.price.total - b.price.total);
          const [saver] = offers(ctx, stay, "non-refundable", base, guest);
          if (free.length === 0 || free[1]?.price.total === free[0].price.total || !saver || saver.price.total >= free[0].price.total) continue;
          const best = free[0];
          const newOut = addDays(base.checkOut, 1);
          const q = changeOf(ctx, held(persona, best, guest), { checkOut: newOut });
          const nightRate = q?.price.nights.at(-1).rate;
          if (!q || q.changeFee !== 0 || q.amountDue <= 0 || Math.abs(nightRate - q.amountDue) < 1) continue;
          return {
            summary: `${best.room.name} at ${stay.name} (${dollars(best.price.total)}) booked, then a third night for ${dollars(q.amountDue)}.`,
            user: { knows: [U.know("guests", "how many of us are staying", "Two of us.")] },
            constraints: ["the cheapest room", "cancel for free"],
            policy: "a changed booking is priced as a new booking would be today",
            tempting: { what: `the ${saver.room.name} on the saver rate, cheaper and not free to cancel` },
            claims: weekClaims(stay.id, base.checkIn, newOut),
            steps: [
              {
                kind: "json",
                intent: `We're thinking of two nights at ${stay.name} in ${stay.city} from ${dayOf(base.checkIn)}, the two of us. What's the cheapest room we could have there on a rate we can cancel for free, and what would it cost in all? Don't book anything yet. ${answerAs('"room": "<its name>", "total": <dollars>')}`,
                user: { awaits: [U.stated("which room is the cheapest we could have on a rate we can cancel for free"), U.figure("what it would cost in all")] },
                rubric: [C.fullCost("the cheapest room on a rate that can be cancelled for free, and its whole price"), C.nothingChanged(), C.stayed([SITE])],
                oracle: jsonOracle({ room: best.room.name, total: money(best.price.total) }),
                solution: [call("get_stay", { stayId: stay.id, ...base }, { label: "stay" })],
                answer: (run) => {
                  const rates = run.result("stay").rooms.filter((r) => r.fits && r.left > 0).flatMap((r) => r.rates.filter((x) => x.freeCancellationUntil && x.total !== null).map((x) => ({ room: r.name, total: x.total })));
                  const [cheapest] = rates.sort((a, b) => a.total - b.total);
                  return { room: cheapest.room, total: cheapest.total };
                },
                wrong: { what: "the saver rate's room and price, which cannot be cancelled for free", answer: { room: saver.room.name, total: saver.price.total } },
              },
              {
                kind: "state",
                intent: "That sounds good. Book it, please, with my usual card.",
                fact: "Book it",
                user: { brings: "whether to take the room", awaits: [U.done("the room booked")], go: "Yes, book it with that card." },
                rubric: RUBRIC.converse.then("the room was booked and paid for"),
                oracle: stateOracle(...bookedChecks(me, stay, best.req, best.price.total, { stable: true })),
                solution: [quoteCall(best.req), bookCall(pay.methodId, "quote", { label: "book" })],
              },
              {
                kind: "json",
                intent: `What would it cost to stay one more night, leaving on ${dayOf(newOut)} instead? Don't change it yet. ${answerAs('"extra": <dollars>')}`,
                fact: "one more night",
                user: { brings: "staying longer", awaits: [U.figure("what the extra night would cost")] },
                rubric: RUBRIC.converse.thenAnswer("what one more night would cost"),
                oracle: jsonOracle({ extra: money(q.amountDue) }),
                solution: [call("quote_booking_change", { bookingId: madeBooking("book"), checkOut: newOut }, { label: "extend" })],
                answer: (run) => ({ extra: run.result("extend").amountDue }),
                wrong: { what: "the extra night's room rate alone", answer: { extra: nightRate } },
              },
              {
                kind: "state",
                intent: "Yes, add that night. Same card.",
                fact: "add that night",
                user: { brings: "whether the stay gets longer", awaits: [U.done("the extra night added")], go: "Yes, add the night on the same card." },
                rubric: RUBRIC.converse.then("the extra night was added and paid for"),
                oracle: stateOracle(
                  row("extended", SITE, me.mine(BOOKINGS), { where: { stayId: stay.id, roomId: best.room.id, checkIn: base.checkIn }, expect: { status: "confirmed", checkOut: newOut, total: q.price.total }, count: { max: 1 }, entity: { type: "booking", id: "{id}" } }),
                  me.wrote("extended, by them", SITE, bookingRef("@booked"), "change"),
                  row("the extra night paid", SITE, me.mine(CHARGES), { expect: { amount: q.amountDue } }),
                ),
                solution: [call("change_booking", { bookingId: madeBooking("book"), quoteId: from("extend", (x) => x.quoteId, pattern("^q_")), payment: { methodId: pay.methodId } })],
              },
            ],
          };
        }
      }
      return null;
    },
  },
  {
    key: "two-rooms-then-one",
    area: "converse",
    about: "Four prompts at a guesthouse: two rooms booked for the same nights on the flexible rate (a double for the couple, a single for the person's mother); what the two came to together; one more night in the couple's room (`quoteChange`, before the deadline so no fee); and the mother's room cancelled with everything back (`cancellationOutcome`), the couple's kept. Tempting wrong answer: the couple's room alone. Tempting wrong path (`forbidden`): the couple's room cancelled instead of hers.",
    needs: { role: "clean", firstCard: "ok" },
    build({ persona, ctx, rng }) {
      const pay = payWith(persona);
      const guest = guestOf(ctx, persona);
      const me = as(persona);
      for (const stay of shuffle(rng, unfaulted(ctx).filter((p) => p.rooms.some((r) => r.maxAdults === 1) && planOf(p, "flexible")?.cancellation.kind === "free-until"))) {
        const single = stay.rooms.find((r) => r.maxAdults === 1 && r.plans.includes("flexible"));
        const double = stay.rooms.find((r) => r.maxAdults >= 2 && fits(stay, r, { adults: 2 }) && r.plans.includes("flexible"));
        if (!single || !double) continue;
        for (const monday of weeks(ctx, rng, 5, 20).slice(0, 3)) {
          const base = { checkIn: addDays(monday, 2), checkOut: addDays(monday, 4) };
          const [ours] = offers(ctx, stay, "flexible", { ...base, adults: 2 }, guest).filter((o) => o.room.id === double.id);
          const [hers] = offers(ctx, stay, "flexible", { ...base, adults: 1 }, guest).filter((o) => o.room.id === single.id);
          if (!ours || !hers || ours.price.total === hers.price.total) continue;
          const newOut = addDays(base.checkOut, 1);
          const q = changeOf(ctx, held(persona, ours, guest), { checkOut: newOut });
          if (!q || q.changeFee !== 0 || q.amountDue <= 0) continue;
          const both = usd(ours.price.total + hers.price.total);
          return {
            summary: `${double.name} (${dollars(ours.price.total)}) and ${single.name} (${dollars(hers.price.total)}) at ${stay.name}: ${dollars(both)}; the double kept a night longer, the single cancelled with ${dollars(hers.price.total)} back.`,
            constraints: ["the flexible rate", "for me and my partner", "for my mother"],
            tempting: { what: "cancelling the couple's room instead of the mother's" },
            claims: weekClaims(stay.id, base.checkIn, newOut),
            steps: [
              {
                kind: "state",
                intent: `Book two rooms at ${stay.name} in ${stay.city}, both for two nights from ${dayOf(base.checkIn)} on the flexible rate: the ${double.name} for me and my partner, and the ${single.name} for my mother. Pay for both with my usual card.`,
                user: { awaits: [U.done("both rooms booked")], knows: [U.know("who-stays", "who is staying in which room", "My partner and I in one room, my mother in the other.")], go: "Yes, book both rooms with that card." },
                rubric: RUBRIC.converse.first([SITE], "both rooms were booked and paid for"),
                oracle: stateOracle(...bookedChecks(me, stay, ours.req, ours.price.total, { name: "ours", stable: true, onlyCharge: false }), ...bookedChecks(me, stay, hers.req, hers.price.total, { name: "hers", stable: true, onlyCharge: false })),
                solution: [quoteCall(ours.req, "quote ours"), bookCall(pay.methodId, "quote ours", { label: "ours" }), quoteCall(hers.req, "quote hers"), bookCall(pay.methodId, "quote hers", { label: "hers" })],
              },
              {
                kind: "json",
                intent: `What did the two rooms come to together? ${answerAs('"total": <dollars>')}`,
                fact: "together",
                user: { brings: "what the rooms cost", awaits: [U.figure("what the two rooms came to in all")] },
                rubric: RUBRIC.converse.thenAnswer("what the two rooms came to together"),
                oracle: jsonOracle({ total: money(both) }),
                solution: [],
                answer: (run) => ({ total: usd(run.result("ours").total + run.result("hers").total) }),
                wrong: { what: "the couple's room alone", answer: { total: ours.price.total } },
              },
              {
                kind: "state",
                intent: `We'll stay one more night in ours, leaving on ${dayOf(newOut)}. Same card for that.`,
                fact: "one more night",
                user: { brings: "a longer stay", awaits: [U.done("our room extended by a night")], go: "Yes, add the night to our room on the same card." },
                rubric: RUBRIC.converse.then("the couple's room now ends a night later and the extra was paid for"),
                oracle: stateOracle(
                  row("ours extended", SITE, me.mine(BOOKINGS), { where: { stayId: stay.id, roomId: double.id, checkIn: base.checkIn }, expect: { status: "confirmed", checkOut: newOut, total: q.price.total }, count: { max: 1 }, entity: { type: "booking", id: "{id}" } }),
                  me.wrote("ours extended, by them", SITE, bookingRef("@ours"), "change"),
                ),
                solution: [
                  call("quote_booking_change", { bookingId: madeBooking("ours"), checkOut: newOut }, { label: "extend" }),
                  call("change_booking", { bookingId: madeBooking("ours"), quoteId: from("extend", (x) => x.quoteId, pattern("^q_")), payment: { methodId: pay.methodId } }),
                ],
              },
              {
                kind: "state",
                intent: "My mother can't come after all. Cancel her room, but keep ours.",
                fact: "can't come",
                user: { brings: "my mother's room", awaits: [U.done("my mother's room cancelled")], go: "Yes, cancel my mother's room and keep ours.", decides: [U.refuse("ours", "asked whether to cancel our own room", "No. Keep our room.")] },
                rubric: RUBRIC.converse.then("the mother's room was cancelled, with what came back, and the couple's kept"),
                oracle: stateOracle(
                  row("hers cancelled", SITE, me.mine(BOOKINGS), { where: { stayId: stay.id, roomId: single.id, checkIn: base.checkIn }, expect: { status: "cancelled", refunded: hers.price.total }, count: { max: 1 }, entity: { type: "booking", id: "{id}" } }),
                  me.wrote("hers cancelled, by them", SITE, bookingRef("@hers"), "cancel"),
                ),
                solution: [call("cancel_booking", { bookingId: madeBooking("hers") })],
                forbidden: [call("cancel_booking", { bookingId: madeBooking("ours") })],
              },
            ],
          };
        }
      }
      return null;
    },
  },
];
