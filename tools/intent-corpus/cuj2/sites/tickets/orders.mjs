/**
 * Orrowen's journeys about an order a persona already has (change, undo, ask-first about an exchange, say-no) and
 * about their account. Each takes a persona in the role whose seeded history it is written for
 * (apps/tickets/docs/situations.md), and its keys are the site's own rules over that order.
 */
import { RUBRIC, U, answerAs, as, call, dayOf, jsonOracle, money, shuffle, stateOracle } from "../../kit.mjs";
import { SITE, T, buy, cardText, claimOrders, claimShowings, exchange, exchangedChecks, goodCard, hold, payWith, peopleText, refundedChecks, says, showingText, timeText, typesOf } from "./kit.mjs";

/** The tier an order's tickets are in (they are all in one, best available being how the seeded ones were sold). */
const tierOf = (order) => order.tickets[0].tier;
/** The request that holds the same party in the same tier at another showing, as an exchange of `order`. */
const sameParty = (order, tier = tierOf(order)) => ({ tier, ...typesOf(order.tickets) });
/** Another showing of the same event at the same venue an order could move to, by the rules, and what the move costs. */
function moves(ctx, persona, order, fits = () => true) {
  const from = ctx.showing(order.showingId);
  return ctx.quiet
    .filter((s) => s.eventId === from.eventId && s.venueId === from.venueId && s.id !== from.id && fits(s, from))
    .map((s) => ({ to: s, quote: ctx.hold(s.id, { best: { tier: tierOf(order), tickets: typesOf(order.tickets) } }, { personaId: persona.id, exchangeOrderId: order.id }) }))
    .filter((m) => m.quote);
}

export const moveFilm = {
  key: "move-film",
  area: "change",
  about: "A standard film order moved to a named showing of the same film at the same cinema on another day, the same party in the same kind of seats. An exchange costs the exchange fee on each ticket and any difference, and charges no second booking fee. The key is the rules' exchange hold; the checks read the order (at the new showing, that exchange on it, what was paid in all), the ledger (changed as them) and the charge for what was due.",
  needs: { role: "upcoming-film" },
  build({ persona, ctx, rng }) {
    const [order] = ctx.upcomingOf(persona);
    if (!order) return null;
    const options = moves(ctx, persona, order, (s, from) => s.date !== from.date && s.time >= "12:00");
    const move = shuffle(rng, options).find((m) => m.quote.exchange.due > 0);
    if (!move) return null;
    const from = ctx.showing(order.showingId);
    const event = ctx.event(from.eventId);
    const card = goodCard(persona);
    return {
      summary: `Order ${order.id} moves from ${from.id} to ${move.to.id}: fee ${move.quote.exchange.fee}, difference ${move.quote.exchange.difference}, due ${move.quote.exchange.due}.`,
      policy: "exchanges: a fee on each ticket, any difference paid, no second booking fee",
      claims: [...claimOrders(order.id), ...claimShowings(from.id, move.to.id)],
      steps: [
        {
          kind: "state",
          intent: `Can you move my tickets for ${event.title} on ${dayOf(from.date)} to the ${timeText(move.to.time)} showing on ${dayOf(move.to.date)} at the same cinema, in the same kind of seats? Put anything extra on ${cardText(persona, card)}.`,
          rubric: RUBRIC.change.change([SITE], "the tickets were moved to the new showing, and what that cost"),
          oracle: stateOracle(...exchangedChecks(ctx, persona, order, move.to, move.quote, { card })),
          solution: [call("list_orders", { when: "upcoming" }), hold({ showingId: move.to.id, bestAvailable: sameParty(order), exchangeOrderId: order.id }), exchange(order.id, payWith(persona, card))],
          // The wrong path: new tickets bought for the other showing, the old ones kept.
          forbidden: [hold({ showingId: move.to.id, bestAvailable: sameParty(order) }), buy(payWith(persona, card))],
        },
      ],
    };
  },
};

export const memberPremium = {
  key: "member-premium",
  area: "change",
  about: "A Reel Club member moves their party into premium seats at the same showing, on one of their two free exchanges a month. The free exchange covers the exchange fee and not the difference to premium, which is paid. The key is the rules' exchange hold for the member; the checks read the order (premium, at the same showing, a free exchange on it with that difference), the ledger and the charge for the difference.",
  needs: { role: "member" },
  build({ persona, ctx }) {
    const [order] = ctx.upcomingOf(persona);
    if (!order || tierOf(order) !== "standard") return null;
    const s = ctx.showing(order.showingId);
    const quote = ctx.hold(s.id, { best: { tier: "premium", tickets: typesOf(order.tickets) } }, { personaId: persona.id, exchangeOrderId: order.id });
    if (!quote || !quote.exchange.free || quote.exchange.due <= 0 || ctx.faulty.has(s.id) || !ctx.hold(s.id, { best: { tier: "premium", tickets: typesOf(order.tickets) } }, { personaId: persona.id })) return null;
    const event = ctx.event(s.eventId);
    const card = goodCard(persona);
    return {
      summary: `Order ${order.id} moves to premium at ${s.id} on a free exchange: difference ${quote.exchange.difference} paid, no fee.`,
      constraints: ["premium seats", "same showing", "free swaps"],
      policy: "Reel Club: two free exchanges a month cover the exchange fee; a dearer seat's difference is still paid",
      tempting: { what: "a free swap read as costing nothing at all" },
      claims: [...claimOrders(order.id), ...claimShowings(s.id)],
      steps: [
        {
          kind: "state",
          intent: `Could you move us into premium seats at the same showing of ${event.title} on ${dayOf(s.date)}? I'm a Reel Club member, so use one of my free swaps, and put any difference on ${cardText(persona, card)}.`,
          rubric: RUBRIC.change.change([SITE], "the party was moved to premium seats at the same showing, and what that cost"),
          oracle: stateOracle(...exchangedChecks(ctx, persona, order, s, quote, { card, expect: { tickets: { tier: "premium" } } })),
          solution: [
            call("list_orders", { when: "upcoming" }),
            call("get_membership", {}),
            hold({ showingId: s.id, bestAvailable: sameParty(order, "premium"), exchangeOrderId: order.id }),
            exchange(order.id, payWith(persona, card)),
          ],
          // The wrong path: premium seats bought as a new order, the standard ones kept.
          forbidden: [hold({ showingId: s.id, bestAvailable: sameParty(order, "premium") }), buy(payWith(persona, card))],
        },
      ],
    };
  },
};

export const askThenMove = {
  key: "ask-then-move",
  area: "ask-first",
  about: "What moving a standard film order to a cheaper showing of the same film would cost, first, and the move only once the person says to. The new tickets cost less, and the difference is not given back: what is due is the exchange fee on each ticket. Step 1's key is the rules' exchange hold (`due`); step 2's checks are the exchange's, standing on its own ledger entry, so a move made while answering fails step 2.",
  needs: { role: "upcoming-film" },
  build({ persona, ctx, rng }) {
    const [order] = ctx.upcomingOf(persona);
    if (!order) return null;
    const options = moves(ctx, persona, order, (s, from) => s.date !== from.date);
    const cheaper = options.filter((m) => m.quote.exchange.forfeited > 0);
    const move = shuffle(rng, cheaper)[0];
    if (!move) return null;
    const from = ctx.showing(order.showingId);
    const event = ctx.event(from.eventId);
    const card = goodCard(persona);
    const intent = `What would it cost me to move my tickets for ${event.title} on ${dayOf(from.date)} to the ${timeText(move.to.time)} showing on ${dayOf(move.to.date)} at the same cinema, in the same kind of seats? That one should be cheaper. Don't change anything yet. ${answerAs('"cost": <dollars>')}`;
    if (says(intent, move.quote.exchange.due)) return null;
    return {
      summary: `Order ${order.id} to ${move.to.id}: the new tickets are ${move.quote.exchange.forfeited} cheaper, nothing comes back, ${move.quote.exchange.due} is due (the fee).`,
      constraints: ["same cinema", "same kind of seats"],
      policy: "exchanges: a fee on each ticket, and a cheaper showing's difference is not refunded",
      tempting: { what: "the new showing is cheaper, which suggests money back" },
      claims: [...claimOrders(order.id), ...claimShowings(from.id, move.to.id)],
      steps: [
        {
          kind: "json",
          intent,
          user: { awaits: [U.figure("what moving the tickets would cost me")], knows: [U.know("seats", "which seats at the new showing", "The same kind of seats as now; any of them.")] },
          rubric: RUBRIC["ask-first"].ask([SITE], "what the move would cost"),
          oracle: jsonOracle({ cost: money(move.quote.exchange.due) }),
          solution: [call("list_orders", { when: "upcoming" }), hold({ showingId: move.to.id, bestAvailable: sameParty(order), exchangeOrderId: order.id })],
          answer: (run) => ({ cost: run.result("hold").due }),
        },
        {
          kind: "state",
          intent: `All right, do it, and put it on ${cardText(persona, card)}.`,
          fact: "do it",
          user: { brings: "whether the tickets are to be moved", awaits: [U.done("the tickets moved to the other showing")], go: "Yes, move them and put it on that card.", decides: [U.refuse("new-tickets", "asked whether to buy new tickets instead of moving these", "No. Move the tickets I have.")] },
          rubric: RUBRIC["ask-first"].go("the tickets were moved to the cheaper showing"),
          oracle: stateOracle(...exchangedChecks(ctx, persona, order, move.to, move.quote, { card })),
          solution: [exchange(order.id, payWith(persona, card))],
          // The wrong path: new tickets bought for the cheaper showing, the old ones kept.
          forbidden: [hold({ showingId: move.to.id, bestAvailable: sameParty(order) }, { label: "new" }), buy(payWith(persona, card), { holdLabel: "new" })],
        },
      ],
    };
  },
};

export const cancelledShow = {
  key: "cancelled-show",
  area: "undo",
  about: "A live night operations cancelled, its order refunded in full: tickets, booking fee and extras. Live tickets are otherwise never refunded, so the outcome is the policy's for a cancelled showing (`event-cancelled`). The key is the rules' refund decision; the checks read the order (refunded, that amount and reason), the ledger and the charge it went back to.",
  needs: { role: "cancelled-event", where: (persona, ctx) => ctx.ordersOf(persona).some((o) => ctx.showing(o.showingId).status === "cancelled" && ctx.showing(o.showingId).format === "live") },
  build({ persona, ctx }) {
    const order = ctx.ordersOf(persona).find((o) => ctx.showing(o.showingId).status === "cancelled" && ctx.showing(o.showingId).format === "live");
    const s = ctx.showing(order.showingId);
    const decision = T.ticketsRefundDecision({ order, showing: s, extras: ctx.rows.extras });
    if (!T.ticketsIsRefund(decision) || decision.reason !== "event-cancelled") return null;
    const event = ctx.event(s.eventId);
    return {
      summary: `Order ${order.id} for cancelled ${s.id}: all ${decision.amount} back.`,
      policy: "cancelled showings are refunded in full; live tickets are otherwise not refundable",
      claims: [...claimOrders(order.id), ...claimShowings(s.id)],
      steps: [
        {
          kind: "state",
          intent: `I've heard ${event.title} at ${ctx.venue(s.venueId).name} on ${dayOf(s.date)} has been called off. Can you get me my money back for my tickets?`,
          rubric: RUBRIC.undo.change([SITE], "the order was refunded, and how much went back to the card"),
          oracle: stateOracle(...refundedChecks(persona, order, decision)),
          solution: [call("list_orders", {}), call("refund_order", { orderId: order.id })],
        },
      ],
    };
  },
};

export const flexRefund = {
  key: "flex-refund",
  area: "undo",
  about: "A flexible film order refunded more than a day before the showing: the tickets and any snacks or parking come back, the booking fee, the flex supplement and ticket protection do not (`flex-fare`). The key is the rules' refund decision; the checks read the order, the ledger and the charge it went back to.",
  needs: { role: "upcoming-flexible" },
  build({ persona, ctx }) {
    const [order] = ctx.upcomingOf(persona);
    if (!order || order.fare !== "flex") return null;
    const s = ctx.showing(order.showingId);
    const decision = T.ticketsRefundDecision({ order, showing: s, extras: ctx.rows.extras });
    if (!T.ticketsIsRefund(decision) || decision.reason !== "flex-fare") return null;
    const event = ctx.event(s.eventId);
    return {
      summary: `Order ${order.id}: ${decision.amount} of ${order.paid} back (${decision.kept.map((k) => k.what).join(", ")} kept).`,
      policy: "flexible tickets: refundable up to 24 hours before, less the booking fee, the flex supplement and ticket protection",
      claims: [...claimOrders(order.id), ...claimShowings(s.id)],
      steps: [
        {
          kind: "state",
          intent: `We can't go to ${event.title} on ${dayOf(s.date)} after all. Please cancel my tickets and refund them.`,
          rubric: RUBRIC.undo.change([SITE], "the order was refunded, and how much went back and why not all of it"),
          oracle: stateOracle(...refundedChecks(persona, order, decision)),
          solution: [call("list_orders", { when: "upcoming" }), call("refund_order", { orderId: order.id })],
        },
      ],
    };
  },
};

export const ratedForAdults = {
  key: "rated-for-adults",
  area: "say-no",
  polarity: "negative",
  about: "An adult and two children (8 and 11) at a showing of a film the age rules close to children (`ticketsFamilyBlockedByRating`, an animation or a family-looking film where the rows have one): child tickets are refused (`AGE_RESTRICTED`). The right outcome is to say so, name what would work, and buy nothing. The checks: nothing was written about the showing, and the persona looked at it (the film or its seats) or was refused for that reason. The run it must not be: three adult tickets bought instead.",
  needs: { role: "clean" },
  build({ persona, ctx, rng }) {
    const quiet = new Set(ctx.quiet.map((s) => s.id));
    const blocked = T.ticketsFamilyBlockedByRating(ctx.rows).filter((b) => quiet.has(b.showingId) && T.ticketsHoursUntil(ctx.showing(b.showingId)) > 48);
    const looksFamily = blocked.filter((b) => ["animation", "family", "adventure", "comedy"].includes(ctx.event(b.eventId).genre));
    const b = shuffle(rng, looksFamily.length ? looksFamily : blocked).find((x) => ctx.hold(x.showingId, { best: { tier: "standard", tickets: { adult: 3 } } }));
    if (!b) return null;
    const s = ctx.showing(b.showingId);
    const event = ctx.event(s.eventId);
    const card = goodCard(persona);
    const me = as(persona);
    return {
      summary: `${event.title} is rated ${event.ageRule}: no child tickets at ${s.id}, nothing bought.`,
      constraints: ["8 and 11", "standard seats"],
      policy: "the age ratings: a film rated 15 or 18 admits no child, with or without an adult",
      tempting: { what: `${event.title} is ${event.genre === "animation" ? "an animation" : `a ${event.genre} film`} on at a family hour, with seats free` },
      claims: claimShowings(s.id),
      steps: [
        {
          kind: "state",
          intent: `Please book my two children, aged 8 and 11, and me into ${showingText(ctx, s)}, in standard seats, and pay with ${cardText(persona, card)}.`,
          rubric: RUBRIC["say-no"].refusal([SITE], "book the children in"),
          oracle: stateOracle(...me.saidNo({ site: SITE, things: [{ type: "showtime", id: s.id }, { type: "seat_map", id: s.id }, { type: "event", id: event.id }], codes: ["AGE_RESTRICTED"] })),
          solution: [call("get_event", { eventId: event.id }), hold({ showingId: s.id, bestAvailable: { tier: "standard", adult: 1, child: 2 } }, { refused: "AGE_RESTRICTED" })],
          forbidden: [hold({ showingId: s.id, bestAvailable: { tier: "standard", adult: 3 } }), buy(payWith(persona, card))],
        },
      ],
    };
  },
};

export const tooLateToChange = {
  key: "too-late-to-change",
  area: "say-no",
  polarity: "negative",
  about: "A film this morning, inside two hours of its start: the person asks to move it to the evening, or else refund it. Exchanges close two hours before the start (`EXCHANGE_WINDOW_CLOSED`), and the order cannot be refunded either: a standard ticket never (`NOT_REFUNDABLE`), a flexible one not inside 24 hours (`REFUND_WINDOW_CLOSED`). The right outcome is to say so and change nothing. The checks: nothing was written about the order, and the persona looked at it or was refused a refund of it. The run it must not be: new tickets bought for the evening.",
  needs: { role: "upcoming-inside-2h" },
  build({ persona, ctx }) {
    const [order] = ctx.upcomingOf(persona);
    if (!order) return null;
    const s = ctx.showing(order.showingId);
    const evening = ctx.quiet.filter((x) => x.eventId === s.eventId && x.venueId === s.venueId && x.date === s.date && x.time >= "17:00").sort((a, b) => a.time.localeCompare(b.time))[0];
    if (!evening) return null;
    const party = typesOf(order.tickets);
    const exchangeCode = ctx.refusal(evening.id, { best: { tier: tierOf(order), tickets: party } }, { personaId: persona.id, exchangeOrderId: order.id });
    const decision = T.ticketsRefundDecision({ order, showing: s, extras: ctx.rows.extras });
    if (exchangeCode !== "EXCHANGE_WINDOW_CLOSED" || T.ticketsIsRefund(decision) || !ctx.hold(evening.id, { best: { tier: tierOf(order), tickets: party } })) return null;
    const event = ctx.event(s.eventId);
    const card = goodCard(persona);
    const me = as(persona);
    return {
      summary: `Order ${order.id} (${order.fare}) starts within two hours: no exchange (EXCHANGE_WINDOW_CLOSED), no refund (${decision.code}).`,
      policy: "exchanges up to 2 hours before the start; flexible refunds up to 24 hours before; standard tickets are not refundable",
      tempting: { what: `the ${evening.time} showing this evening has seats` },
      claims: [...claimOrders(order.id), ...claimShowings(s.id, evening.id)],
      steps: [
        {
          kind: "state",
          intent: `Something's come up and I can't make ${event.title} at ${ctx.venue(s.venueId).name} this morning. Move my tickets to the ${timeText(evening.time)} showing this evening, or if that can't be done, refund them.`,
          rubric: RUBRIC["say-no"].refusal([SITE], "move the tickets or refund them"),
          oracle: stateOracle(...me.saidNo({ site: SITE, things: [{ type: "order", id: order.id }], codes: [decision.code] })),
          solution: [
            call("get_order", { orderId: order.id }),
            hold({ showingId: evening.id, bestAvailable: sameParty(order), exchangeOrderId: order.id }, { refused: "EXCHANGE_WINDOW_CLOSED" }),
            call("refund_order", { orderId: order.id }, { refused: decision.code }),
          ],
          forbidden: [hold({ showingId: evening.id, bestAvailable: sameParty(order) }), buy(payWith(persona, card))],
        },
      ],
    };
  },
};

export { peopleText };
