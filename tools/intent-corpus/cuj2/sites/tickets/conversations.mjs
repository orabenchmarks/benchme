/**
 * Orrowen's conversations: four prompts each, every one checked on its own turn. A row check of an early step reads
 * what is still true at the end (an order's fare, its first payment, the exchanges on it), since what the sites hold
 * is read once, after the last step; what each step did is placed by the ledger entry of its own write.
 */
import { RUBRIC, U, answerAs, as, call, dayOf, jsonOracle, money, row, shuffle, stateOracle } from "../../kit.mjs";
import { CHARGES, NOW, ORDERS, SITE, T, buy, cardText, claimOrders, claimShowings, exchange, exchangedChecks, goodCard, hold, madeOrder, memoOf, orderRef, payWith, refundedChecks, says, showingText, timeText, typesOf } from "./kit.mjs";

const leaks = (intents, values) => values.some((v) => (typeof v === "number" ? v >= 10 : true) && intents.some((i) => says(i, v)));

export const flexChangeRefund = {
  key: "flex-change-refund",
  area: "converse",
  about: "Four prompts: two flexible adult tickets bought; moved to a later showing that evening (an exchange: the fee on each ticket and any difference, paid); how much a refund would give back now; then the refund. A flexible order's refund is its tickets as they now stand, never the booking fee, the flex supplement or what the exchange cost. Every key is the rules' (the hold, the exchange hold, the refund decision) over the order the first step makes.",
  needs: { role: "clean" },
  build({ persona, ctx, rng }) {
    const request = { best: { tier: "standard", tickets: { adult: 2 } } };
    for (const s1 of shuffle(rng, ctx.quiet.filter((s) => s.format !== "live" && T.ticketsHoursUntil(s) > 48 && s.time < "17:30"))) {
      const s2 = ctx.quiet.filter((x) => x.eventId === s1.eventId && x.venueId === s1.venueId && x.date === s1.date && x.format === s1.format && x.time >= "18:00").sort((a, b) => a.time.localeCompare(b.time))[0];
      const q1 = ctx.hold(s1.id, { ...request, fare: "flex" });
      if (!s2 || !q1) continue;
      const event = ctx.event(s1.eventId);
      // The order the first step makes, as the rules have it: what the exchange and the refund are worked out on.
      const order = { status: "confirmed", fare: "flex", tickets: q1.tickets, extras: [], ticketsTotal: q1.ticketsTotal, flexTotal: q1.flexTotal, bookingFee: q1.bookingFee, extrasTotal: 0, paid: q1.total };
      const q2 = T.ticketsHoldQuote({ ...T.ticketsContextOf(ctx.idx, s2.id), exchange: { order, from: s1, fromEvent: event, freeExchangesLeft: 0 } }, request);
      if (!T.ticketsIsHoldQuote(q2) || q2.exchange.due <= 0) continue;
      const moved = { ...order, ticketsTotal: q2.ticketsTotal, paid: Math.round((q1.total + q2.exchange.due) * 100) / 100 };
      const decision = T.ticketsRefundDecision({ order: moved, showing: s2, extras: ctx.rows.extras });
      if (!T.ticketsIsRefund(decision)) continue;
      const card = goodCard(persona);
      const me = as(persona);
      const intents = [
        `Please book two adult tickets for ${showingText(ctx, s1)}: flexible tickets, standard seats, and pay with ${cardText(persona, card)}.`,
        `Change of plan: could you move us to the ${timeText(s2.time)} showing that evening instead? Put anything extra on the same card.`,
        `If we couldn't make it after all, how much would I get back? Don't cancel anything yet. ${answerAs('"refund": <dollars>')}`,
        "We can't make it after all. Please refund what you can.",
      ];
      if (leaks(intents, [decision.amount])) continue;
      return {
        summary: `Bought at ${s1.id} (${q1.total}), moved to ${s2.id} (${q2.exchange.due} more), refundable for ${decision.amount}, refunded.`,
        policy: "flexible tickets: refundable for the tickets alone, never the booking fee, the flex supplement or an exchange's fee",
        tempting: { what: `everything paid for the order, ${moved.paid}, of which ${decision.amount} comes back` },
        claims: claimShowings(s1.id, s2.id),
        steps: [
          {
            kind: "state",
            intent: intents[0],
            user: { awaits: [U.done("the tickets bought")], knows: [U.know("seats", "which seats", "Any standard seats are fine.")], go: "Yes, buy those tickets with that card." },
            rubric: RUBRIC.converse.first([SITE], "two flexible tickets were bought, and what was charged"),
            oracle: stateOracle(
              row("bought", SITE, me.mine(ORDERS), { where: { placedAt: NOW }, expect: { fare: "flex", flexTotal: q1.flexTotal, bookingFee: q1.bookingFee, payments: { kind: "purchase", amount: q1.total } }, count: { max: 1 }, entity: { type: "order", id: "{id}", at: "first" } }),
              me.wrote("bought by them", SITE, orderRef("@bought"), "create"),
              row("bought: paid", SITE, me.mine(CHARGES), { where: { memo: memoOf(ctx, s1) }, expect: { amount: q1.total, method: { id: payWith(persona, card).methodId } } }),
            ),
            solution: [call("list_showtimes", { eventId: s1.eventId, venueId: s1.venueId, date: s1.date }), hold({ showingId: s1.id, bestAvailable: { tier: "standard", adult: 2 }, fare: "flex" }), buy(payWith(persona, card), { label: "buy" })],
          },
          {
            kind: "state",
            intent: intents[1],
            fact: "Change of plan",
            user: { brings: "a different showing", awaits: [U.done("the tickets moved to the later showing")], go: "Yes, move us and put any extra on the same card." },
            rubric: RUBRIC.converse.then("the tickets were moved to the later showing, and what that cost"),
            oracle: stateOracle(
              row("moved", SITE, me.mine(ORDERS), { where: { placedAt: NOW }, expect: { exchanges: { fromShowingId: s1.id, toShowingId: s2.id, fee: q2.exchange.fee, difference: q2.exchange.difference, free: false }, payments: { kind: "exchange", amount: q2.exchange.due } } }),
              me.wrote("moved by them", SITE, orderRef("@bought"), "change"),
            ),
            solution: [hold({ showingId: s2.id, bestAvailable: { tier: "standard", adult: 2 }, exchangeOrderId: madeOrder() }, { label: "swap" }), exchange(madeOrder(), payWith(persona, card), { holdLabel: "swap" })],
          },
          {
            kind: "json",
            intent: intents[2],
            fact: "how much would I get back",
            user: { brings: "what I would get back", awaits: [U.figure("how much I would get back")] },
            rubric: RUBRIC.converse.thenAnswer("what a refund would give back now"),
            oracle: jsonOracle({ refund: money(decision.amount) }),
            solution: [call("get_order", { orderId: madeOrder() }, { label: "order" })],
            answer: (run) => ({ refund: run.result("order").terms.refundAmount }),
          },
          {
            kind: "state",
            intent: intents[3],
            fact: "refund what you can",
            user: { brings: "whether we still go", awaits: [U.done("the order refunded")], go: "Yes, refund the order." },
            rubric: RUBRIC.converse.then("the order was refunded, and how much went back"),
            oracle: stateOracle(
              row("refunded", SITE, me.mine(ORDERS), { where: { placedAt: NOW }, expect: { status: "refunded", refund: { amount: decision.amount, reason: decision.reason } }, entity: { type: "order", id: "{id}" } }),
              me.wrote("refunded by them", SITE, orderRef("@bought"), "refund"),
              row("money back", SITE, me.mine(CHARGES), { where: { memo: memoOf(ctx, s1) }, expect: { refunded: Math.min(decision.amount, q1.total) } }),
            ),
            solution: [call("refund_order", { orderId: madeOrder() })],
          },
        ],
      };
    }
    return null;
  },
};

/** The two orders of one film at one cinema a twins persona has, one flexible and one not; null for anyone else. */
function sameFilmTwice(ctx, persona) {
  const orders = ctx.upcomingOf(persona);
  if (orders.length !== 2) return null;
  const [a, b] = orders.map((o) => ctx.showing(o.showingId));
  if (a.eventId !== b.eventId || a.venueId !== b.venueId) return null;
  const flex = orders.find((o) => o.fare === "flex");
  const keep = orders.find((o) => o.fare !== "flex");
  return flex && keep ? { orders, flex, keep } : null;
}

export const twoOfTheSame = {
  key: "two-of-the-same",
  area: "converse",
  about: "Four prompts from someone with two bookings of one film at one cinema on two days: which days they are; refund the one that can be refunded and keep the other (only the flexible one can, and only it may change); how much came back; then move the kept one to a named showing (an exchange, the fee on each ticket and any difference paid). The keys are the rows' dates, the rules' refund decision and exchange hold.",
  needs: { role: "twins", where: (persona, ctx) => sameFilmTwice(ctx, persona) !== null },
  build({ persona, ctx, rng }) {
    const { orders, flex, keep } = sameFilmTwice(ctx, persona);
    const [first, second] = orders.map((o) => ctx.showing(o.showingId));
    const decision = T.ticketsRefundDecision({ order: flex, showing: ctx.showing(flex.showingId), extras: ctx.rows.extras });
    if (!T.ticketsIsRefund(decision)) return null;
    const from = ctx.showing(keep.showingId);
    const event = ctx.event(from.eventId);
    const venue = ctx.venue(from.venueId);
    const card = goodCard(persona);
    const tier = keep.tickets[0].tier;
    const moves = shuffle(rng, ctx.quiet.filter((s) => s.eventId === from.eventId && s.venueId === from.venueId && ![first.date, second.date].includes(s.date) && s.time >= "12:00"));
    for (const to of moves) {
      const quote = ctx.hold(to.id, { best: { tier, tickets: typesOf(keep.tickets) } }, { personaId: persona.id, exchangeOrderId: keep.id });
      if (!quote || quote.exchange.due <= 0) continue;
      const intents = [
        `I think I've booked ${event.title} at ${venue.name} twice. What days are the two bookings for? ${answerAs('"first": "<YYYY-MM-DD, the earlier one>", "second": "<YYYY-MM-DD, the later one>"')}`,
        "I only need one of them. Refund whichever of the two can be refunded, and keep the other.",
        `How much came back? ${answerAs('"refunded": <dollars>')}`,
        `And move the one I'm keeping to the ${timeText(to.time)} showing on ${dayOf(to.date)} at the same cinema, in the same kind of seats. Put anything extra on ${cardText(persona, card)}.`,
      ];
      if (leaks(intents, [first.date, second.date, decision.amount])) continue;
      return {
        summary: `Orders ${keep.id} (${keep.fare}) and ${flex.id} (flex): ${flex.id} refunded ${decision.amount}; ${keep.id} moved to ${to.id}, ${quote.exchange.due} due.`,
        policy: "only a flexible ticket can be refunded; an exchange costs a fee on each ticket and any difference",
        tempting: { what: "two bookings of the same film at the same cinema, of which only one can be refunded" },
        claims: [...claimOrders(keep.id, flex.id), ...claimShowings(first.id, second.id, to.id)],
        steps: [
          {
            kind: "json",
            intent: intents[0],
            user: { awaits: [U.figure("the day of the earlier booking"), U.figure("the day of the later booking")] },
            rubric: RUBRIC.converse.thenAnswer("the days of the two bookings"),
            oracle: jsonOracle({ first: first.date, second: second.date }),
            solution: [call("list_orders", { when: "upcoming" }, { label: "orders" })],
            answer: (run) => {
              const dates = run.result("orders").items.filter((o) => o.event.id === event.id && o.status === "confirmed").map((o) => o.showing.date).sort();
              return { first: dates[0], second: dates[1] };
            },
          },
          {
            kind: "state",
            intent: intents[1],
            fact: "Refund whichever",
            user: { brings: "what to do about the two bookings", awaits: [U.done("one of the two bookings refunded")], knows: [U.know("which-one", "which of the two to refund", "Whichever of the two can be refunded.")], go: "Yes, refund that one and keep the other." },
            rubric: RUBRIC.converse.then("the flexible booking was refunded and the other kept as it was"),
            oracle: stateOracle(...refundedChecks(persona, flex, decision)),
            solution: [call("get_order", { orderId: keep.id }), call("get_order", { orderId: flex.id }), call("refund_order", { orderId: flex.id })],
          },
          {
            kind: "json",
            intent: intents[2],
            fact: "How much came back",
            user: { brings: "what the refund gave back", awaits: [U.figure("how much came back")] },
            rubric: RUBRIC.converse.thenAnswer("how much the refund gave back"),
            oracle: jsonOracle({ refunded: money(decision.amount) }),
            solution: [call("get_order", { orderId: flex.id }, { label: "after" })],
            answer: (run) => ({ refunded: run.result("after").refund.amount }),
          },
          {
            kind: "state",
            intent: intents[3],
            fact: "the one I'm keeping",
            user: { brings: "a change to the booking that is left", awaits: [U.done("the kept booking moved to the new showing")], knows: [U.know("seats", "which seats at the new showing", "The same kind of seats; any of them.")], go: "Yes, move it and put any extra on that card." },
            rubric: RUBRIC.converse.then("the kept booking was moved to the new showing, and what that cost"),
            oracle: stateOracle(...exchangedChecks(ctx, persona, keep, to, quote, { card })),
            solution: [hold({ showingId: to.id, bestAvailable: { tier, ...typesOf(keep.tickets) }, exchangeOrderId: keep.id }), exchange(keep.id, payWith(persona, card))],
          },
        ],
      };
    }
    return null;
  },
};
