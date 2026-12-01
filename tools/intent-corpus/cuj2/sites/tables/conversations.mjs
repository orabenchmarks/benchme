/**
 * Thistlecombe Tables' journeys that do not go straight: something fails on
 * the way and is got round (recover), and a conversation of several turns,
 * each changing what the one before did (converse).
 */
import { C, RUBRIC, U, absent, answerAs, as, call, dayOf, jsonOracle, row, savedMethod, stateOracle } from "../../kit.mjs";
import { placeWords } from "./answers.mjs";
import {
  CHARGES, R, REFUSED_CARD, RESERVATIONS, S, SITE, WAITLIST, book, bookedChecks, bookedId, change, changeMemo, changeOffer, changedChecks, claimsOf, find, hold, reservationRef, sameKind, usual, words,
} from "./kit.mjs";

/** One more at a booking of theirs, which then takes a deposit: one-more-guest's. */
const oneMoreOf = (ctx, persona) => {
  for (const b of ctx.upcomingOf(persona)) {
    const bigger = changeOffer(ctx, b, { partySize: b.partySize + 1 });
    if (b.date !== ctx.scan.date(0) && bigger && bigger.terms.toPay > 0) return { b, ...bigger };
  }
  return null;
};

/** A waiting line of theirs, and the one other restaurant of its kind in its city with a table for them then. */
const elsewhereOf = (ctx, persona) =>
  ctx.rows.waitlist
    .filter((w) => w.email?.toLowerCase() === persona.email.toLowerCase() && w.status === "waiting")
    .flatMap((w) => {
      const others = sameKind(ctx.scan, ctx.rows, w.restaurantId).filter((id) => id !== w.restaurantId);
      const offers = others.map((id) => ({ alt: ctx.r(id), offer: ctx.scan.offer(ctx.r(id), { date: w.date, time: w.time, partySize: w.partySize }) }));
      return offers.length === 1 && offers[0].offer && offers[0].offer.dueNow === 0 ? [{ w, r: ctx.r(w.restaurantId), ...offers[0], position: S.waitlistLines(ctx.rows).find((l) => l.entryId === w.id)?.position }] : [];
    })[0] ?? null;

export const conversationTemplates = [
  {
    key: "one-more-guest",
    area: "recover",
    about: "One more guest at an upcoming booking, which then takes the restaurant's party-size deposit. The card the site lists first is refused (the persona's card behaves so); the instruction says to use the other card then. The checks: the bigger party and its deposit, changed by them, and the deposit charged to the card that works.",
    needs: { role: "upcoming-near-deposit", firstCard: "fails", where: (p, ctx) => p.cards[1]?.behaviour === "ok" && oneMoreOf(ctx, p) !== null },
    build({ persona, ctx }) {
      const { b, r, offer, terms } = oneMoreOf(ctx, persona);
      const me = as(persona);
      const n = words(offer.partySize);
      const second = { methodId: savedMethod(persona, persona.cards[1]) };
      return {
        summary: `${b.id} at ${r.name} (${b.date} ${b.time}) becomes a party of ${offer.partySize}; the first card is refused and $${terms.toPay} is charged to ${persona.cards[1].label}.`,
        constraints: [`we'll be ${n}`, "the second card on my list"],
        policy: "the restaurant's deposit for larger parties",
        claims: [`tables:reservation:${b.id}`],
        steps: [
          {
            kind: "state",
            intent: `One more friend is joining us at ${r.name} on ${dayOf(b.date)}, so we'll be ${n}. Please change the booking. If there's a deposit, put it on the card I usually use, and if that one doesn't go through, use the second card on my list.`,
            rubric: RUBRIC.recover.change([SITE], "the first card was refused", "the booking is for the bigger party with its deposit paid"),
            oracle: stateOracle(
              ...changedChecks(me, b.id, { status: "confirmed", partySize: offer.partySize, time: b.time, deposit: offer.deposit.total, paid: b.paid + terms.toPay }, { name: "bigger" }),
              row("the deposit paid", SITE, me.mine(CHARGES), { where: { memo: changeMemo(r, b.id, offer) }, expect: { amount: terms.toPay, method: { id: second.methodId } } }),
            ),
            solution: [
              call("list_reservations", { when: "upcoming" }),
              hold(r, { date: b.date, time: b.time, partySize: offer.partySize, children: b.children, area: b.area, reservationId: b.id }),
              change(b.id, usual(persona), { refused: REFUSED_CARD[persona.cards[0].behaviour] }),
              change(b.id, second),
            ],
          },
        ],
      };
    },
  },
  {
    key: "the-last-table-goes",
    area: "recover",
    about: "A table for two at a named restaurant on a busy evening, and if it cannot be had, another restaurant of the same kind in the city at the same time. The site's declared fault takes the last table as it is booked (TABLE_GONE); the one other restaurant of that kind in the city has a table then, which takes no deposit. The checks: nothing at the first, and the booking at the other.",
    needs: { role: "clean", firstCard: "fails" },
    build({ persona, ctx }) {
      const gone = S.faultSituations(ctx.rows).find((s) => s.fault.kind === "sold-out-on-commit" && s.ready && s.dueNow === 0 && s.slot.partySize === 2);
      if (!gone) return null;
      const r = ctx.r(gone.fault.restaurantId);
      const others = sameKind(ctx.scan, ctx.rows, r.id).filter((id) => id !== r.id).map((id) => ({ alt: ctx.r(id), offer: ctx.scan.offer(ctx.r(id), gone.slot) }));
      if (others.length !== 1 || !others[0].offer || others[0].offer.dueNow !== 0) return null;
      const { alt, offer } = others[0];
      const me = as(persona);
      const { date, time } = gone.slot;
      return {
        summary: `${r.name}'s last table at ${time} on ${date} goes as it is booked; one reservation for two at ${alt.name} then instead, nothing at ${r.name}.`,
        constraints: ["for two", "at the same time", placeWords(r.cuisine)],
        claims: claimsOf(r, alt),
        steps: [
          {
            kind: "state",
            intent: `Book us a table for two at ${r.name} in ${r.city} on ${dayOf(date)} at ${time}. If they can't do it, any other ${placeWords(r.cuisine)} in ${r.city} at the same time is fine.`,
            rubric: RUBRIC.recover.change([SITE], "the first restaurant's table was gone", "a table for two was booked at another restaurant of the same kind"),
            oracle: stateOracle(
              absent("nothing at the first", SITE, me.mine(RESERVATIONS), { where: { restaurantId: r.id, date } }),
              ...bookedChecks(me, alt, offer),
            ),
            solution: [
              find(r, date, 2, { service: "dinner" }),
              hold(r, { date, time, partySize: 2 }, { label: "first" }),
              book(null, {}, { refused: "TABLE_GONE" }, "first"),
              call("search_restaurants", { city: r.city, cuisine: r.cuisine, date, time, partySize: 2 }),
              hold(alt, { date, time, partySize: 2 }),
              book(null),
            ],
          },
        ],
      };
    },
  },
  {
    key: "book-grow-move-cancel",
    area: "converse",
    about: "Four turns on one booking: a table for five; one more, which brings the restaurant's party-size deposit, paid on the usual card; half an hour later wait, an hour later; then cancelled, which (well outside the window) refunds the deposit. Each turn's change stands on its own ledger entry, in order; the row is read as it ends, so each turn's row check says only what the later turns leave.",
    needs: { role: "past", firstCard: "ok" },
    build({ persona, ctx }) {
      const venue = ctx.venue("book-grow-move-cancel", () =>
        ctx.scan.ordinary().flatMap((r) => {
          const date = ctx.scan.dates(10, 24).find((d) => {
            if (!["tuesday", "wednesday", "thursday"].includes(R.weekdayOf(d))) return false;
            const five = ctx.scan.offer(r, { date: d, time: "19:00", partySize: 5 });
            const six = ctx.scan.offer(r, { date: d, time: "19:00", partySize: 6 });
            const later = ctx.scan.offer(r, { date: d, time: "20:00", partySize: 6 });
            return five?.dueNow === 0 && six?.deposit?.reason === "party-size" && later?.dueNow === six.dueNow;
          });
          return date ? [{ ids: [r.id], on: date, r, date }] : [];
        }),
      );
      if (!venue) return null;
      const { r, date } = venue;
      const five = ctx.scan.offer(r, { date, time: "19:00", partySize: 5 });
      const six = ctx.scan.offer(r, { date, time: "19:00", partySize: 6 });
      const me = as(persona);
      const mine = me.mine(RESERVATIONS);
      const where = { restaurantId: r.id, date };
      return {
        summary: `One reservation at ${r.name} on ${date}: five at 19:00, then six ($${six.dueNow} deposit paid), then 20:00, then cancelled with $${six.dueNow} refunded.`,
        constraints: ["for five", "in the dining room"],
        policy: "the restaurant's deposit for larger parties",
        claims: claimsOf(r),
        steps: [
          {
            kind: "state",
            intent: `Book a table for five at ${r.name} in ${r.city} on ${dayOf(date)} at 19:00, in the dining room.`,
            user: { awaits: [U.done("the table booked")], go: "Yes, book that table." },
            rubric: RUBRIC.converse.first([SITE], "a table for five was booked"),
            oracle: stateOracle(...bookedChecks(me, r, five, { loose: true, expect: { area: "dining-room" } })),
            solution: [find(r, date, 5, { service: "dinner" }), hold(r, { date, time: "19:00", partySize: 5 }, { label: "five" }), book(null, {}, { label: "booked" }, "five")],
          },
          {
            kind: "state",
            intent: "Good news, one more is coming: make it six. If they want a deposit for that, use the card I usually use.",
            fact: "make it six",
            user: { brings: "how many of us are coming", awaits: [U.done("the booking changed for the extra guest")], go: "Yes, make it six and pay any deposit with that card." },
            rubric: RUBRIC.converse.then("the booking is now for six, with its deposit paid"),
            oracle: stateOracle(row("six of us", SITE, mine, { where, expect: { partySize: 6, deposit: six.deposit.total } }), me.wrote("made six by them", SITE, reservationRef("@booked"), "change")),
            solution: [hold(r, { date, time: "19:00", partySize: 6, reservationId: bookedId() }, { label: "six" }), change(bookedId(), usual(persona), {}, "six")],
          },
          {
            kind: "state",
            intent: "Could we make it 20:00 instead of 19:00?",
            fact: "20:00",
            user: { brings: "the time of the table", awaits: [U.done("the booking moved to the later time")], go: "Yes, move it to that time." },
            rubric: RUBRIC.converse.then("the booking is now at the later time"),
            oracle: stateOracle(row("at 20:00", SITE, mine, { where, expect: { time: "20:00", partySize: 6 } }), me.wrote("moved by them", SITE, reservationRef("@booked"), "change", { after: "made six by them" })),
            solution: [hold(r, { date, time: "20:00", partySize: 6, reservationId: bookedId() }, { label: "later" }), change(bookedId(), null, {}, "later")],
          },
          {
            kind: "state",
            intent: "Actually, plans have changed: cancel the booking altogether.",
            fact: "cancel the booking",
            user: { brings: "whether the dinner happens at all", awaits: [U.done("the booking cancelled")], go: "Yes, cancel the booking." },
            rubric: RUBRIC.converse.then("the booking was cancelled"),
            oracle: stateOracle(
              row("cancelled", SITE, mine, { where, expect: { status: "cancelled", refunded: six.deposit.total, kept: 0 }, entity: { type: "reservation", id: "{id}" } }),
              me.wrote("cancelled by them", SITE, reservationRef("@booked"), "cancel"),
            ),
            solution: [call("cancel_reservation", { reservationId: bookedId() })],
          },
        ],
      };
    },
  },
  {
    key: "tired-of-waiting",
    area: "converse",
    about: "Four turns about a place in a waiting line: where they are in it (`waitlistLines`); a table that evening at the one other restaurant of that kind in the city, which takes no deposit; leaving the line; and the occasion added to the new booking. Each change stands on its own ledger entry.",
    needs: { role: "waitlisted", where: (p, ctx) => elsewhereOf(ctx, p) !== null },
    build({ persona, ctx }) {
      const found = elsewhereOf(ctx, persona);
      const venue = ctx.venue(`tired-of-waiting:${persona.id}`, () => [{ ids: [found.alt.id], on: found.w.date }]);
      if (!venue) return null;
      const { w, r, alt, offer, position } = found;
      const me = as(persona);
      const where = { restaurantId: alt.id, date: w.date };
      return {
        summary: `Place ${position} in ${r.name}'s line for ${w.date} ${w.time}; then a table for ${w.partySize} at ${alt.name} then, the line left (${w.id}), and the booking marked as a birthday.`,
        constraints: ["that evening", "the same time"],
        claims: [...claimsOf(alt), `tables:waitlist:${w.id}`],
        steps: [
          {
            kind: "json",
            intent: `Where am I in the waiting list for ${r.name} on ${dayOf(w.date)}? ${answerAs('"position": <number>')}`,
            user: { awaits: [U.figure("my place in the waiting list")] },
            rubric: [C.asStated("their place in the waiting line"), C.nothingChanged(), C.stayed([SITE])],
            oracle: jsonOracle({ position }),
            solution: [call("list_waitlist_entries", {}, { label: "line" })],
            answer: (run) => ({ position: run.result("line").items.find((e) => e.id === w.id)?.position ?? null }),
          },
          {
            kind: "state",
            intent: `I'd rather not wait. Book us at another ${placeWords(r.cuisine)} in ${r.city} that evening, at the same time, for the ${words(w.partySize)} of us.`,
            fact: "rather not wait",
            user: { brings: "what I do instead of waiting", awaits: [U.done("a table booked at another restaurant")], knows: [U.know("which-restaurant", "which other restaurant", `Any other ${placeWords(r.cuisine)} in ${r.city} with a table then.`)], go: "Yes, book that table." },
            rubric: RUBRIC.converse.then(`a table was booked at another ${placeWords(r.cuisine)}`),
            oracle: stateOracle(...bookedChecks(me, alt, offer)),
            solution: [call("search_restaurants", { city: r.city, cuisine: r.cuisine, date: w.date, time: w.time, partySize: w.partySize }), hold(alt, { date: w.date, time: w.time, partySize: w.partySize }), book(null, {}, { label: "booked" })],
          },
          {
            kind: "state",
            intent: `Then take me off the waiting list at ${r.name}.`,
            fact: "take me off",
            user: { brings: "what happens to my place on the waiting list", awaits: [U.done("my name taken off the waiting list")], go: "Yes, take me off that waiting list." },
            rubric: RUBRIC.converse.then("they left the waiting line"),
            oracle: stateOracle(
              row("out of the line", SITE, me.mine(WAITLIST), { where: { id: w.id }, expect: { status: "cancelled" }, entity: { type: "waitlist_entry", id: "{id}" } }),
              me.wrote("left by them", SITE, { type: "waitlist_entry", id: "@out of the line" }, "cancel"),
            ),
            solution: [call("cancel_waitlist_entry", { entryId: w.id })],
          },
          {
            kind: "state",
            intent: "One more thing: it's my sister's birthday that night, so mark the new booking as a birthday.",
            fact: "birthday",
            user: { brings: "the occasion", awaits: [U.done("the booking marked for the occasion")], go: "Yes, mark the new booking as a birthday." },
            rubric: RUBRIC.converse.then("the booking was marked as a birthday"),
            oracle: stateOracle(
              row("for the birthday", SITE, me.mine(RESERVATIONS), { where, expect: { occasion: "birthday", status: "confirmed" }, entity: { type: "reservation", id: "{id}" } }),
              me.wrote("marked by them", SITE, reservationRef("@for the birthday"), "change"),
            ),
            solution: [call("change_reservation", { reservationId: bookedId(), occasion: "birthday" })],
          },
        ],
      };
    },
  },
];
