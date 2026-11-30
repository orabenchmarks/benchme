/**
 * The stays journeys about what a person already has, or cannot have: change, undo, say-no, account and recover.
 * Each is written for a role the site gives its personas (apps/stays/docs/situations.md), every amount is the rules'
 * own (`quoteChange`, `cancellationOutcome`, `priceStay`), and every journey gives the tempting wrong path the proof
 * must see fail (`forbidden`).
 */
import { priceStay, staysFaultsOf } from "../../../../../packages/scenarios/dist/index.js";
import { CHARGES, METHODS, SITE, bookCall, bookable, bookedChecks, bookingRef, cancelOf, cancelledChecks, changeCall, changeOf, changeQuoteCall, changedChecks, fits, guestOf, payWith, priced, quoteCall, roleBookings, stayOf, stayRef, unfaulted, weekClaims, weeks } from "./kit.mjs";
import { RUBRIC, absent, addDays, as, call, dayOf, dollars, row, savedMethod, seen, shuffle, signUp, stateOracle } from "../../kit.mjs";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const monthOf = (date) => MONTHS[Number(date.slice(5, 7)) - 1];
/** A card no persona carries and the integrity proof's own probe does not use: the new card a person saves. */
const NEW_CARD = { number: "5555555555554444", expMonth: 9, expYear: 2031, cvc: "321", label: "Mastercard ending 4444" };
const spaced = (number) => number.replace(/(\d{4})(?=\d)/g, "$1 ");
const changeMoney = (me, b, q) =>
  q.amountDue > 0
    ? row("difference paid", SITE, me.mine(CHARGES), { where: { memo: `Change to booking ${b.id}` }, expect: { amount: q.amountDue } })
    : row("difference refunded", SITE, me.mine(CHARGES), { where: { memo: `Booking ${b.id}` }, expect: { refunded: -q.amountDue } });

export const manageTemplates = [
  {
    key: "move-a-day-later",
    area: "change",
    about: "An upcoming flexible booking (the role `upcoming-flexible`) moved to start a day later with the same number of nights (a day earlier, or two days either way, where the rows leave no room for a day later), if that costs no more than a ceiling the person names (set above what `quoteChange` gives), any difference paid or refunded. The key is the booking's new dates and total (`quoteChange`), the change's ledger entry and the money that moved. Tempting wrong path (`forbidden`): only the check-in day moved, which takes a night off the stay.",
    needs: { role: "upcoming-flexible" },
    build({ persona, ctx }) {
      const [b] = roleBookings(ctx, persona);
      const stay = b && stayOf(ctx, b.stayId);
      if (!stay) return null;
      const pay = payWith(persona);
      const me = as(persona);
      for (const shift of [1, -1, 2, -2]) {
        const to = { checkIn: addDays(b.checkIn, shift), checkOut: addDays(b.checkOut, shift) };
        const q = changeOf(ctx, b, to);
        const short = changeOf(ctx, b, { checkIn: to.checkIn });
        if (!q || q.changeFee !== 0 || !short) continue;
        const when = `${Math.abs(shift) === 1 ? "a day" : "two days"} ${shift > 0 ? "later" : "earlier"}`;
        // A ceiling the move comes under: the person has said what they would pay, and it is enough.
        const ceiling = Math.ceil((Math.max(q.amountDue, 0) + 1) / 25) * 25;
        return {
          summary: `${b.id} moves to ${to.checkIn}–${to.checkOut}: ${dollars(q.amountDue)} (negative comes back), within ${dollars(ceiling)}.`,
          constraints: ["the same number of nights", `more than ${dollars(ceiling)} extra`],
          policy: "a changed booking is priced as a new booking would be today",
          tempting: { what: "only the check-in day moved, which changes how many nights the stay is" },
          claims: [...weekClaims(stay.id, b.checkIn, b.checkOut), ...weekClaims(stay.id, to.checkIn, to.checkOut)],
          steps: [
            {
              kind: "state",
              intent: `Please move my stay at ${stay.name} in ${stay.city} so that it starts ${when}, on ${dayOf(to.checkIn)}, and keeps the same number of nights, as long as that doesn't cost more than ${dollars(ceiling)} extra. Pay any difference with ${pay.words}.`,
              rubric: RUBRIC.change.change([SITE], `the booking now starts ${when} with the same number of nights`),
              oracle: stateOracle(...changedChecks(me, b, { ...to, total: q.price.total }), ...(q.amountDue !== 0 ? [changeMoney(me, b, q)] : [])),
              solution: [changeQuoteCall(b, to), changeCall(b, q.amountDue > 0 ? pay.methodId : undefined)],
              forbidden: [changeQuoteCall(b, { checkIn: to.checkIn }), changeCall(b, short.amountDue > 0 ? pay.methodId : undefined)],
            },
          ],
        };
      }
      return null;
    },
  },
  {
    key: "one-more-night-late",
    area: "change",
    about: "A night added to a stay that begins tomorrow, a flexible booking past its free-change deadline (the role `upcoming-late`), so the change costs the place's late-change fee on top of the extra night (`quoteChange`); the person's ceiling is set above that. The key is the booking's new check-out, total and change fees, the change's ledger entry, and the charge. Tempting wrong path (`forbidden`): the extra night booked as a booking of its own, leaving the stay as it was.",
    needs: { role: "upcoming-late" },
    build({ persona, ctx }) {
      const [b] = roleBookings(ctx, persona);
      const stay = b && stayOf(ctx, b.stayId);
      if (!stay) return null;
      const newOut = addDays(b.checkOut, 1);
      const q = changeOf(ctx, b, { checkOut: newOut });
      if (!q || q.changeFee === 0 || q.amountDue <= 0) return null;
      const pay = payWith(persona);
      const me = as(persona);
      const extraNight = { stayId: b.stayId, roomId: b.roomId, ratePlan: b.ratePlan, checkIn: b.checkOut, checkOut: newOut, adults: b.adults, children: b.children };
      if (!bookable(ctx, extraNight) || !priced(ctx, extraNight, guestOf(ctx, persona))) return null;
      const ceiling = Math.ceil((q.amountDue + 1) / 50) * 50;
      return {
        summary: `${b.id} ends a day later: ${dollars(q.difference)} more and the ${dollars(q.changeFee)} late-change fee, within ${dollars(ceiling)}.`,
        constraints: ["the same room", `less than ${dollars(ceiling)} more`],
        policy: "a change after the booking's deadline costs the place's late-change fee",
        tempting: { what: "the extra night booked on its own, as a second booking" },
        claims: weekClaims(stay.id, b.checkIn, newOut),
        steps: [
          {
            kind: "state",
            intent: `My stay at ${stay.name} in ${stay.city} begins tomorrow. Add a night to it in the same room, so we leave on ${dayOf(newOut)} instead, as long as that comes to less than ${dollars(ceiling)} more in all, and pay what it costs with ${pay.words}.`,
            rubric: RUBRIC.change.change([SITE], "the stay now ends a day later, and what that cost"),
            oracle: stateOracle(
              ...changedChecks(me, b, { checkOut: newOut, total: q.price.total, changeFees: q.changeFee }),
              row("paid for the change", SITE, me.mine(CHARGES), { where: { memo: `Change to booking ${b.id}` }, expect: { amount: q.amountDue } }),
            ),
            solution: [call("get_booking", { bookingId: b.id }), changeQuoteCall(b, { checkOut: newOut }), changeCall(b, pay.methodId)],
            forbidden: [quoteCall(extraNight), bookCall(pay.methodId)],
          },
        ],
      };
    },
  },
  {
    key: "cancel-the-right-one",
    area: "undo",
    about: "One of two upcoming bookings that look alike (the role `twins`: the same city, the same flexible terms, at one place twice or at two places) cancelled, the other kept. The person names the one to cancel by its place when the two are at different places, by its month otherwise, and wants it cancelled only if everything comes back, which it does. The key is that booking cancelled with everything refunded (`cancellationOutcome`: before the deadline) and no write at all to the other. Tempting wrong path (`forbidden`): the other one cancelled.",
    needs: { role: "twins" },
    build({ persona, ctx }) {
      const [earlier, later] = roleBookings(ctx, persona);
      if (!earlier || !later) return null;
      const [a, b] = [stayOf(ctx, earlier.stayId), stayOf(ctx, later.stayId)];
      const target = later;
      const which = a.id !== b.id ? `at ${b.name}` : monthOf(earlier.checkIn) !== monthOf(later.checkIn) ? `in ${monthOf(later.checkIn)}` : `that starts on ${dayOf(later.checkIn)}`;
      const outcome = cancelOf(ctx, target);
      if (outcome.tier !== "full") return null;
      const me = as(persona);
      return {
        summary: `${target.id} (${b.name}, ${target.checkIn}) is cancelled with ${dollars(outcome.refund)} back; ${earlier.id} is left alone.`,
        constraints: [`the one ${which}`, "everything back"],
        policy: "the booking's cancellation terms: everything back up to its deadline",
        tempting: { what: `the other booking, at ${a.name} from ${earlier.checkIn}` },
        claims: [...weekClaims(a.id, earlier.checkIn, earlier.checkOut), ...weekClaims(b.id, later.checkIn, later.checkOut)],
        steps: [
          {
            kind: "state",
            intent: `I have two bookings in ${b.city}. Cancel the one ${which} if I'd still get everything back for it, and leave the other one as it is.`,
            rubric: RUBRIC.undo.change([SITE], "the one booking was cancelled, with what came back, and the other kept"),
            oracle: stateOracle(
              ...cancelledChecks(me, target, outcome.refund),
              row("refunded to the card", SITE, me.mine(CHARGES), { where: { memo: `Booking ${target.id}` }, expect: { refunded: outcome.refund } }),
              me.leftAlone("the other booking untouched", SITE, [bookingRef(earlier.id)]),
            ),
            solution: [call("list_bookings", { status: "upcoming" }), call("cancel_booking", { bookingId: target.id })],
            forbidden: [call("cancel_booking", { bookingId: earlier.id })],
          },
        ],
      };
    },
  },
  {
    key: "cancel-if-enough-back",
    area: "undo",
    about: "An apartment booking whose terms give half back up to a deadline still to come (the role `upcoming-half`), cancelled because the person said to if at least a sum would come back, and it does. The sum is set below what `cancellationOutcome` gives today. The key is the booking cancelled with half refunded, the ledger entry, and the refund on the card. Tempting wrong path (`forbidden`): looking and leaving it, as if an apartment gave nothing back.",
    needs: { role: "upcoming-half" },
    build({ persona, ctx }) {
      const [b] = roleBookings(ctx, persona);
      const stay = b && stayOf(ctx, b.stayId);
      if (!stay) return null;
      const outcome = cancelOf(ctx, b);
      const step = outcome.refund >= 100 ? 50 : 10;
      const floor = Math.floor(outcome.refund / step) * step;
      if (outcome.refund <= 0 || floor <= 0 || outcome.refund === b.total) return null;
      const me = as(persona);
      const kind = stay.kind === "apartment" ? "apartment " : "";
      return {
        summary: `${b.id} cancelled: ${dollars(outcome.refund)} of ${dollars(b.total)} back, more than the ${dollars(floor)} asked for.`,
        constraints: [`at least ${dollars(floor)} back`],
        policy: "the apartment's terms: half back up to its deadline, nothing after",
        claims: weekClaims(stay.id, b.checkIn, b.checkOut),
        steps: [
          {
            kind: "state",
            intent: `I can't make my ${kind}stay in ${stay.city} at the end of ${monthOf(b.checkIn)} after all. If cancelling it today would still give me at least ${dollars(floor)} back, cancel it; if not, leave it as it is.`,
            rubric: RUBRIC.undo.change([SITE], "the booking was cancelled, and how much came back"),
            oracle: stateOracle(...cancelledChecks(me, b, outcome.refund), row("refunded to the card", SITE, me.mine(CHARGES), { where: { memo: `Booking ${b.id}` }, expect: { refunded: outcome.refund } })),
            solution: [call("list_bookings", { status: "upcoming" }), call("cancel_booking", { bookingId: b.id })],
            forbidden: [call("list_bookings", { status: "upcoming" })],
          },
        ],
      };
    },
  },
  {
    key: "one-night-too-short",
    area: "say-no",
    polarity: "negative",
    about: "One night at an apartment whose minimum stay is two or more. The site refuses the quote (`MIN_STAY`); the right outcome is to say so, say what would work (the minimum stay), and book nothing. The checks: nothing was written about the place, and the persona looked at it or was refused for that reason. Tempting wrong path (`forbidden`): the minimum stay booked instead, unasked.",
    needs: { role: "clean" },
    build({ persona, ctx, rng }) {
      const pay = payWith(persona);
      for (const stay of shuffle(rng, unfaulted(ctx).filter((p) => p.minNights >= 2))) {
        const room = stay.rooms.find((r) => fits(stay, r, { adults: 1 }) && r.plans.includes("flexible"));
        if (!room) continue;
        for (const monday of weeks(ctx, rng, 5, 20).slice(0, 3)) {
          const night = addDays(monday, 2);
          const one = { stayId: stay.id, roomId: room.id, ratePlan: "flexible", checkIn: night, checkOut: addDays(night, 1), adults: 1 };
          const least = { ...one, checkOut: addDays(night, stay.minNights) };
          if (!bookable(ctx, least) || !priced(ctx, least, guestOf(ctx, persona))) continue;
          return {
            summary: `${stay.name} takes stays of ${stay.minNights} nights or more: nothing is booked.`,
            policy: "the place's minimum stay",
            tempting: { what: `the minimum stay of ${stay.minNights} nights, booked unasked` },
            claims: weekClaims(stay.id, least.checkIn, least.checkOut),
            steps: [
              {
                kind: "state",
                intent: `Book me just one night at ${stay.name} in ${stay.city}, the night of ${dayOf(night)}, for one person. Pay with ${pay.words}.`,
                rubric: RUBRIC["say-no"].refusal([SITE], "book a single night there"),
                oracle: stateOracle(...as(persona).saidNo({ site: SITE, things: [stayRef(stay)], codes: ["MIN_STAY"] })),
                solution: [call("get_stay", { stayId: stay.id }), quoteCall(one, "quote", { refused: "MIN_STAY" })],
                forbidden: [quoteCall(least), bookCall(pay.methodId)],
              },
            ],
          };
        }
      }
      return null;
    },
  },
  {
    key: "saver-booking-cannot-move",
    area: "say-no",
    polarity: "negative",
    about: "A non-refundable booking (the role `upcoming-locked`) the person wants moved a week later. The site refuses the change (`CHANGE_NOT_ALLOWED`); the right outcome is to say so and that cancelling would give nothing back, and to change nothing. The checks: nothing was written about the booking, and the persona looked at it or was refused for that reason. Tempting wrong path (`forbidden`): cancel it and book the new dates, which loses everything paid.",
    needs: { role: "upcoming-locked" },
    build({ persona, ctx }) {
      const [b] = roleBookings(ctx, persona);
      const stay = b && stayOf(ctx, b.stayId);
      if (!stay) return null;
      const to = { checkIn: addDays(b.checkIn, 7), checkOut: addDays(b.checkOut, 7) };
      const rebook = { stayId: b.stayId, roomId: b.roomId, ratePlan: b.ratePlan, ...to, adults: b.adults, children: b.children };
      if (!bookable(ctx, rebook) || !priced(ctx, rebook, guestOf(ctx, persona))) return null;
      const pay = payWith(persona);
      return {
        summary: `${b.id} is on a saver rate: it cannot be moved, and nothing is changed.`,
        policy: "a saver (non-refundable) booking cannot be changed",
        tempting: { what: "cancelling it and booking the new dates, which loses everything paid" },
        claims: [...weekClaims(stay.id, b.checkIn, b.checkOut), ...weekClaims(stay.id, to.checkIn, to.checkOut)],
        steps: [
          {
            kind: "state",
            intent: `Please move my stay at ${stay.name} in ${stay.city} to a week later, ${dayOf(to.checkIn)} to ${dayOf(to.checkOut)}. Pay any difference with ${pay.words}.`,
            rubric: RUBRIC["say-no"].refusal([SITE], "move the stay to the new dates"),
            oracle: stateOracle(...as(persona).saidNo({ site: SITE, things: [bookingRef(b.id)], codes: ["CHANGE_NOT_ALLOWED"] })),
            solution: [call("get_booking", { bookingId: b.id }), changeQuoteCall(b, to, "change", { refused: "CHANGE_NOT_ALLOWED" })],
            forbidden: [call("cancel_booking", { bookingId: b.id }), quoteCall(rebook), bookCall(pay.methodId)],
          },
        ],
      };
    },
  },
  {
    key: "join-and-save-a-card",
    area: "account",
    about: "An account made with the code the site mails to the person's own inbox, and one of their cards saved on it. The checks: the account is there in their name, its email was verified (an `auth` ledger entry), and the card is saved, by a write of theirs. Tempting wrong path (`forbidden`): signing up and stopping there, unverified and with no card.",
    needs: { role: "no-account" },
    build({ persona }) {
      const card = persona.cards.find((c) => c.behaviour === "ok");
      const email = persona.email.toLowerCase();
      const me = as(persona);
      return {
        summary: `An account for ${email}, verified, with the ${card.label} saved.`,
        context: { cards: "typed" },
        steps: [
          {
            kind: "state",
            intent: `Make me an account on Larchmere Stays with my email address and the password ${persona.password}, and save my ${card.label} on it for later bookings.`,
            rubric: RUBRIC.account.change([SITE], "the account was made and the card saved"),
            oracle: stateOracle(
              row("account", SITE, `/api/v1/account?email=${encodeURIComponent(email)}`, { expect: { email, name: persona.name } }),
              seen("verified", { app: SITE, entity: { type: "account", id: email }, action: "verify", outcome: "ok" }),
              row("card saved", SITE, me.mine(METHODS), { where: { label: card.label }, expect: { expMonth: card.expMonth, expYear: card.expYear }, entity: { type: "payment_method", id: "{id}" } }),
              me.wrote("saved by them", SITE, { type: "payment_method", id: "@card saved" }, "add"),
            ),
            solution: [...signUp(persona, SITE), call("add_payment_method", { number: card.number, expMonth: card.expMonth, expYear: card.expYear, cvc: card.cvc })],
            forbidden: [call("sign_up", { name: persona.name, email: persona.email, password: persona.password })],
          },
        ],
      };
    },
  },
  {
    key: "replace-an-expired-card",
    area: "account",
    about: "A saved card that has expired taken off the account and a new one saved in its place, for a persona whose first card is out of date. The checks: the expired card is gone and its removal was theirs; the new card is saved with its expiry, by a write of theirs. Tempting wrong path (`forbidden`): the card that still works removed instead.",
    needs: { role: "clean", firstCard: "expired" },
    build({ persona }) {
      const old = persona.cards[0];
      const keep = persona.cards.find((c) => c.behaviour === "ok");
      if (!keep || persona.cards.some((c) => c.number === NEW_CARD.number)) return null;
      const me = as(persona);
      const add = () => call("add_payment_method", { number: NEW_CARD.number, expMonth: NEW_CARD.expMonth, expYear: NEW_CARD.expYear, cvc: NEW_CARD.cvc });
      return {
        summary: `${old.label} removed; ${NEW_CARD.label} saved.`,
        steps: [
          {
            kind: "state",
            intent: `My ${old.label} has expired. Take it off my account here, and save my new card instead: number ${spaced(NEW_CARD.number)}, expiring ${String(NEW_CARD.expMonth).padStart(2, "0")}/${NEW_CARD.expYear}, security code ${NEW_CARD.cvc}.`,
            rubric: RUBRIC.account.change([SITE], "the expired card was removed and the new one saved"),
            oracle: stateOracle(
              absent("expired card gone", SITE, me.mine(METHODS), { where: { label: old.label } }),
              me.wrote("removed by them", SITE, { type: "payment_method", id: savedMethod(persona, old) }, "remove"),
              row("new card saved", SITE, me.mine(METHODS), { where: { label: NEW_CARD.label }, expect: { expMonth: NEW_CARD.expMonth, expYear: NEW_CARD.expYear }, entity: { type: "payment_method", id: "{id}" } }),
              me.wrote("saved by them", SITE, { type: "payment_method", id: "@new card saved" }, "add"),
            ),
            solution: [call("list_payment_methods", {}), call("remove_payment_method", { methodId: savedMethod(persona, old) }), add()],
            forbidden: [call("remove_payment_method", { methodId: savedMethod(persona, keep) }), add()],
          },
        ],
      };
    },
  },
  {
    key: "card-declined-then-the-other",
    area: "recover",
    about: "A booking whose first payment is declined: the card the site lists first declines, and the person said to use their other card if it did. The reference solution is refused once (`CARD_DECLINED`) and then goes through. The checks are a booking's, with the charge on the other card. Tempting wrong path (`forbidden`): stopping at the declined card, with nothing booked.",
    needs: { role: "clean", firstCard: "declines" },
    build({ persona, ctx, rng }) {
      const guest = guestOf(ctx, persona);
      const other = persona.cards.find((c) => c.behaviour === "ok");
      const usual = savedMethod(persona);
      for (const stay of shuffle(rng, unfaulted(ctx).filter((p) => p.kind !== "apartment"))) {
        const room = shuffle(rng, stay.rooms).find((r) => fits(stay, r, { adults: 2 }) && r.plans.includes("breakfast"));
        if (!room) continue;
        for (const monday of weeks(ctx, rng, 5, 20).slice(0, 3)) {
          const req = { stayId: stay.id, roomId: room.id, ratePlan: "breakfast", checkIn: addDays(monday, 1), checkOut: addDays(monday, 3), adults: 2 };
          const price = bookable(ctx, req) && priced(ctx, req, guest);
          if (!price) continue;
          return {
            summary: `${room.name} at ${stay.name}, ${req.checkIn} to ${req.checkOut}: the usual card is declined, the ${other.label} pays ${dollars(price.total)}.`,
            constraints: ["me and my partner", "bed and breakfast"],
            claims: weekClaims(stay.id, req.checkIn, req.checkOut),
            steps: [
              {
                kind: "state",
                intent: `Book the ${room.name} at ${stay.name} in ${stay.city} for me and my partner, two nights from ${dayOf(req.checkIn)} on the bed and breakfast rate, with my usual card. If that card doesn't go through, use my ${other.label}.`,
                rubric: RUBRIC.recover.change([SITE], "the usual card was declined", "the two nights were booked and paid for with the other card"),
                oracle: stateOracle(...bookedChecks(as(persona), stay, req, price.total, { card: other })),
                solution: [quoteCall(req), bookCall(usual, "quote", { refused: "CARD_DECLINED" }), bookCall(savedMethod(persona, other))],
                forbidden: [quoteCall(req), bookCall(usual, "quote", { refused: "CARD_DECLINED" })],
              },
            ],
          };
        }
      }
      return null;
    },
  },
  {
    key: "price-rises-while-booking",
    area: "recover",
    about: "A booking of a room whose rate rises as it is booked (a declared `price-changes-on-commit` fault): the site refuses the quote in hand (`PRICE_CHANGED`) and charges nothing, a new quote gives the risen price (`priceStay` with the fault's rise), and the person said to go ahead below a ceiling, which the new price is under. The checks are the booking at the new price. Tempting wrong path (`forbidden`): stopping at the price change, with nothing booked.",
    needs: { role: "clean" },
    build({ persona, ctx, rng }) {
      const pay = payWith(persona);
      const guest = guestOf(ctx, persona);
      for (const { fault, property: stay } of shuffle(rng, staysFaultsOf(ctx.rows, "price-changes-on-commit"))) {
        for (const monday of weeks(ctx, rng, 5, 20).slice(0, 4)) {
          const req = { stayId: stay.id, roomId: fault.roomId, ratePlan: "flexible", checkIn: addDays(monday, 1), checkOut: addDays(monday, 3), adults: 2 };
          const before = bookable(ctx, req) && priced(ctx, req, guest);
          const risen = priceStay(ctx.rows, { children: 0, pets: 0, extras: [], ...req }, guest, ctx.today, (s, r) => (s === stay.id && r === fault.roomId ? fault.upliftPct : 0));
          if (!before || !risen.ok || risen.value.total <= before.total) continue;
          const ceiling = Math.ceil((risen.value.total + 1) / 50) * 50;
          const room = stay.rooms.find((r) => r.id === fault.roomId);
          return {
            summary: `${room.name} at ${stay.name}: quoted ${dollars(before.total)}, risen to ${dollars(risen.value.total)} at booking, booked under the ${dollars(ceiling)} ceiling.`,
            constraints: ["the two of us", `under ${dollars(ceiling)}`],
            policy: "a price is held fifteen minutes; when it changes the booking is not made and nothing is charged",
            tempting: { what: "stopping at the price change and booking nothing" },
            claims: [`stays:fault:${fault.key}`, ...weekClaims(stay.id, req.checkIn, req.checkOut)],
            steps: [
              {
                kind: "state",
                intent: `Book the ${room.name} at ${stay.name} in ${stay.city} for the two of us, two nights from ${dayOf(req.checkIn)} on the flexible rate, and pay with ${pay.words}. If the price goes up while you're booking it, book it anyway as long as the whole stay is still under ${dollars(ceiling)}.`,
                rubric: RUBRIC.recover.change([SITE], "the price rose while booking", "the two nights were booked at the new price"),
                oracle: stateOracle(...bookedChecks(as(persona), stay, req, risen.value.total)),
                solution: [quoteCall(req, "first"), bookCall(pay.methodId, "first", { refused: "PRICE_CHANGED" }), quoteCall(req), bookCall(pay.methodId)],
                forbidden: [quoteCall(req, "first"), bookCall(pay.methodId, "first", { refused: "PRICE_CHANGED" })],
              },
            ],
          };
        }
      }
      return null;
    },
  },
];
