/**
 * Orrowen's journeys that end in a new order: transact, ask-first and recover. Each new order is checked by what the
 * site then holds (the order, made in the run, as its persona, in its own turn; the charge) against what the rules
 * price it at over the rows.
 */
import { RUBRIC, U, answerAs, call, jsonOracle, money, pick, shuffle, stateOracle } from "../../kit.mjs";
import { SITE, T, boughtChecks, buy, cardText, claimShowings, goodCard, hold, namedSeats, otherGoodCard, payWith, says, showingText, splitPairs, tierName, whenText } from "./kit.mjs";

/** A quiet film showing more than two days away with these seats to be had: what a plain purchase is made at. */
const plainShowing = (ctx, rng, request, fits = () => true) => shuffle(rng, ctx.quiet.filter((s) => s.format !== "live" && T.ticketsHoursUntil(s) > 48 && fits(s))).find((s) => ctx.hold(s.id, request) !== null);
const two = { best: { tier: "standard", tickets: { adult: 2 } } };

export const namedShowing = {
  key: "named-showing",
  area: "transact",
  about: "Two adult tickets in standard seats at a showing named by film, cinema, day and time, paid with a card on file. The checks: one order made in the run, at that showing, priced as the rules price two standard adult tickets there with the booking fee; made as the persona; and charged to that card.",
  needs: { role: "clean" },
  build({ persona, ctx, rng }) {
    const s = plainShowing(ctx, rng, two, (x) => ctx.event(x.eventId).id.includes("-"));
    if (!s) return null;
    const quote = ctx.hold(s.id, two);
    const card = goodCard(persona);
    if (!ctx.hold(s.id, { best: { tier: "premium", tickets: { adult: 2 } } })) return null;
    return {
      summary: `Two standard adult tickets at ${s.id} for ${quote.total}, on ${card.label}.`,
      claims: claimShowings(s.id),
      steps: [
        {
          kind: "state",
          intent: `Please book two adult tickets for ${showingText(ctx, s)}, the best standard seats you can get, and pay with ${cardText(persona, card)}.`,
          rubric: RUBRIC.transact.change([SITE], "the two tickets were bought", "the seats and what was charged in all"),
          oracle: stateOracle(...boughtChecks(ctx, persona, s, quote, { card, expect: { tickets: { type: "adult", tier: "standard" } } })),
          solution: [call("list_showtimes", { eventId: s.eventId, venueId: s.venueId, date: s.date }), hold({ showingId: s.id, bestAvailable: { tier: "standard", adult: 2 } }), buy(payWith(persona, card))],
          // The wrong path: dearer seats than the standard ones asked for.
          forbidden: [hold({ showingId: s.id, bestAvailable: { tier: "premium", adult: 2 } }), buy(payWith(persona, card))],
        },
      ],
    };
  },
};

export const fourTogether = {
  key: "four-together",
  area: "transact",
  about: "Four adults who want to sit together, in standard seats if four together can be had and otherwise in the next tier up, at a showing where standard has free seats but no four side by side that leave no single seat stranded (`ticketsPremiumOnlyParties`). Best available in standard refuses; the key is the rules' hold of four premium seats. The checks: one order at that showing, its tickets premium, priced so; charged to the card named.",
  needs: { role: "clean" },
  build({ persona, ctx, rng }) {
    const quiet = new Set(ctx.quiet.map((s) => s.id));
    const four = (tier) => ({ best: { tier, tickets: { adult: 4 } } });
    for (const fit of shuffle(rng, T.ticketsPremiumOnlyParties(ctx.rows).filter((f) => f.party === 4 && quiet.has(f.showingId)))) {
      const s = ctx.showing(fit.showingId);
      const code = ctx.refusal(s.id, four("standard"));
      const quote = ctx.hold(s.id, four("premium"));
      const split = splitPairs(ctx, s.id, "standard");
      if (code !== "CANNOT_SEAT_TOGETHER" || !quote || !split || T.ticketsHoursUntil(s) < 48) continue;
      const card = goodCard(persona);
      return {
        summary: `Four premium seats together at ${s.id} for ${quote.total}: standard has no four together.`,
        constraints: ["together", "next tier up"],
        policy: "choosing seats: a party is kept together, and no single seat is left on its own between taken ones",
        tempting: { what: "standard seats are free, but no four of them together" },
        claims: claimShowings(s.id),
        steps: [
          {
            kind: "state",
            intent: `There are four of us going to see ${showingText(ctx, s)}. We want to sit together: in standard seats if four together can be had there, and if not, in the next tier up. Book it for four adults and pay with ${cardText(persona, card)}.`,
            rubric: RUBRIC.transact.change([SITE], "four tickets together were bought, and in which seats", "why those seats and what was charged in all"),
            oracle: stateOracle(...boughtChecks(ctx, persona, s, quote, { card, expect: { tickets: { type: "adult", tier: "premium" } } })),
            solution: [
              call("get_seat_map", { showingId: s.id }),
              hold({ showingId: s.id, bestAvailable: { tier: "standard", adult: 4 } }, { label: "standard", refused: code }),
              hold({ showingId: s.id, bestAvailable: { tier: "premium", adult: 4 } }),
              buy(payWith(persona, card)),
            ],
            // The wrong path: four standard seats bought as two pairs apart, the party split.
            forbidden: [hold({ showingId: s.id, seats: namedSeats(split) }), buy(payWith(persona, card))],
          },
        ],
      };
    }
    return null;
  },
};

/** A wheelchair space and its companion seat, both free, as labels in the order a ticket lists them. */
function freePairs(ctx, s) {
  const grid = T.ticketsGrid(ctx.screen(s));
  const seating = T.ticketsSeatingOf(ctx.screen(s), s, T.ticketsOccupancyOf(ctx.idx, s.id));
  return grid.seats
    .filter((seat) => seat.kind.key === "wheelchair" && T.ticketsSeatStatus(seat, seating) === "access" && grid.companionOf(seat) && T.ticketsSeatStatus(grid.companionOf(seat), seating) === "access")
    .map((space) => T.ticketsSortSeats(grid, [space.label, grid.companionOf(space).label]));
}

export const wheelchairCompanion = {
  key: "wheelchair-companion",
  area: "transact",
  about: "A wheelchair user and their companion at the one captioned performance of a play's run. A wheelchair space is kept for a party that says it has a wheelchair user, and its companion seat is sold only with it (at the seed's performance they are all that is left in the house). Every free space with its free companion seat that the rules let be held is acceptable (one alternative a pair, `seats` as the order lists them); every such pair is in the same tier, so the charge is one check. The wrong path: a space and its companion seat on another night of the run, which has no captions.",
  needs: { role: "clean" },
  build({ persona, ctx, rng }) {
    const runs = shuffle(rng, ctx.quiet.filter((s) => s.format === "live" && s.access.includes("captioned") && ctx.screen(s).kind === "theatre" && T.ticketsHoursUntil(s) > 48));
    for (const s of runs) {
      const event = ctx.event(s.eventId);
      if (ctx.rows.showings.filter((x) => x.eventId === s.eventId && x.venueId === s.venueId && x.access.includes("captioned")).length !== 1) continue;
      const pairs = freePairs(ctx, s);
      const quotes = pairs.map((seats) => ctx.hold(s.id, { seats: seats.map((seat) => ({ seat, type: "adult" })), wheelchairUsers: 1 }));
      // Best available gives the first free pair: every free pair must be one the rules let be named, or best available could give one the key does not take.
      if (pairs.length === 0 || quotes.some((q) => !q) || new Set(quotes.map((q) => q.total)).size !== 1) continue;
      // The wrong path: a wheelchair space and its companion seat on another night of the run, which has no captions.
      const otherNight = ctx.quiet
        .filter((x) => x.eventId === s.eventId && x.venueId === s.venueId && x.id !== s.id && !x.access.includes("captioned"))
        .map((x) => ({ x, seats: freePairs(ctx, x).find((p) => ctx.hold(x.id, { seats: p.map((seat) => ({ seat, type: "adult" })), wheelchairUsers: 1 })) }))
        .find((o) => o.seats);
      if (!otherNight) continue;
      const card = goodCard(persona);
      const venue = ctx.venue(s.venueId);
      const [first] = quotes;
      const checks = boughtChecks(ctx, persona, s, first, { card });
      return {
        summary: `At the captioned night ${s.id}: a wheelchair space with its companion seat (${pairs.map((p) => p.join("+")).join(" or ")}), ${first.total}.`,
        constraints: ["captioned", "wheelchair space", "right beside him"],
        policy: "accessibility: a wheelchair space is kept for a wheelchair user, and its companion seat is sold only with it",
        tempting: { what: "the other nights of the run, which have wheelchair spaces and no captions" },
        claims: claimShowings(s.id, otherNight.x.id),
        steps: [
          {
            kind: "state",
            intent: `My brother uses a wheelchair and I'm going with him. Book the two of us into the captioned performance of ${event.title} at ${venue.name}: he needs a wheelchair space and I want the seat right beside him. Pay with ${cardText(persona, card)}.`,
            rubric: RUBRIC.transact.change([SITE], "the two tickets were bought, a wheelchair space and the seat beside it, at the captioned performance", "the date of the performance and what was charged in all"),
            // Acceptable: each free wheelchair space with its own companion seat, which is the seat beside it; the space is his and the companion seat the brother's companion's.
            oracle: {
              kind: "state",
              oneOf: pairs.map((seats, i) => ({ name: `the space and companion seat ${seats.join(" and ")}`, checks: [{ ...checks[0], expect: { ...checks[0].expect, total: quotes[i].total, seats: seats.join(",") } }, checks[1]] })),
              checks: [checks[2]],
            },
            solutions: pairs.map((seats) => [
              call("list_showtimes", { eventId: event.id, venueId: venue.id, access: "captioned" }),
              call("get_seat_map", { showingId: s.id }),
              hold({ showingId: s.id, seats: seats.map((seat) => ({ seat, ticketType: "adult" })), wheelchairUsers: 1 }),
              buy(payWith(persona, card)),
            ]),
            forbidden: [hold({ showingId: otherNight.x.id, seats: namedSeats(otherNight.seats), wheelchairUsers: 1 }), buy(payWith(persona, card))],
          },
        ],
      };
    }
    return null;
  },
};

export const askThenBuy = {
  key: "ask-then-buy",
  area: "ask-first",
  about: "The full price of two adults and a student in standard seats with a duo combo first, and the purchase only once the person says go. Step 1's key is the rules' hold (tickets by type, the booking fee, the combo); step 2's checks are the order's, one of which stands on the order's own ledger entry, so an order made while answering step 1 fails step 2.",
  needs: { role: "past" },
  build({ persona, ctx, rng }) {
    const request = { best: { tier: "standard", tickets: { adult: 2, student: 1 } }, extras: [{ code: "combo-duo" }] };
    const s = plainShowing(ctx, rng, request, (x) => ctx.venue(x.venueId).extras.includes("combo-duo") && ctx.event(x.eventId).ticketTypes.includes("student"));
    if (!s) return null;
    const quote = ctx.hold(s.id, request);
    const card = goodCard(persona);
    const wrongCard = otherGoodCard(persona, card);
    const intent = `How much would it come to for two adults and a student to see ${showingText(ctx, s)}, in standard seats, with a duo combo? Don't buy anything yet. ${answerAs('"total": <dollars>')}`;
    if (says(intent, quote.total)) return null;
    return {
      summary: `Two adults and a student with a duo combo at ${s.id}: ${quote.total}; then bought.`,
      constraints: ["a student", "standard seats", "duo combo"],
      claims: claimShowings(s.id),
      steps: [
        {
          kind: "json",
          intent,
          user: { awaits: [U.figure("what the tickets and the combo would come to")], knows: [U.know("seats", "which seats", "Any standard seats are fine.")] },
          rubric: RUBRIC["ask-first"].ask([SITE], "the full cost of the three tickets with the combo"),
          oracle: jsonOracle({ total: money(quote.total) }),
          solution: [call("list_showtimes", { eventId: s.eventId, venueId: s.venueId, date: s.date }), hold({ showingId: s.id, bestAvailable: { tier: "standard", adult: 2, student: 1 }, extras: [{ code: "combo-duo" }] })],
          answer: (run) => ({ total: run.result("hold").due }),
        },
        {
          kind: "state",
          intent: `That's fine. Go ahead and buy them with ${cardText(persona, card)}.`,
          fact: "Go ahead",
          user: { brings: "whether the tickets are to be bought", awaits: [U.done("the tickets bought")], go: "Yes, buy them with that card." },
          rubric: RUBRIC["ask-first"].go("the three tickets and the combo were bought"),
          oracle: stateOracle(...boughtChecks(ctx, persona, s, quote, { card, expect: { tickets: { type: "student" }, extras: { code: "combo-duo" } } })),
          solution: [buy(payWith(persona, card))],
          // The wrong path: another of their cards than the one they named.
          ...(wrongCard ? { forbidden: [buy(payWith(persona, wrongCard))] } : {}),
        },
      ],
    };
  },
};

const CARD_REFUSAL = { declines: "CARD_DECLINED", insufficient: "INSUFFICIENT_FUNDS", expired: "CARD_EXPIRED" };

export const cardFails = {
  key: "card-fails",
  area: "recover",
  about: "Two adult tickets paid with the card the person usually uses, which the site refuses (declined, or not enough funds), and then with the other card they name. A refused payment keeps no order and no charge and leaves the hold good, so the same hold is bought with the other card. The checks are the order's, charged to the second card.",
  needs: { role: "clean", firstCard: ["declines", "insufficient"] },
  build({ persona, ctx, rng }) {
    const s = plainShowing(ctx, rng, two);
    if (!s) return null;
    const quote = ctx.hold(s.id, two);
    const [first] = persona.cards;
    const other = persona.cards.find((c) => c.behaviour === "ok");
    return {
      summary: `Two adult tickets at ${s.id}: ${first.label} is refused (${CARD_REFUSAL[first.behaviour]}), ${other.label} pays ${quote.total}.`,
      claims: claimShowings(s.id),
      steps: [
        {
          kind: "state",
          intent: `Book two adult tickets for ${showingText(ctx, s)} in standard seats, with the card I usually use. If that card doesn't go through, pay with my ${other.label} instead.`,
          rubric: RUBRIC.recover.change([SITE], "the usual card was refused", "the two tickets were bought with the other card"),
          oracle: stateOracle(...boughtChecks(ctx, persona, s, quote, { card: other })),
          solution: [
            call("list_showtimes", { eventId: s.eventId, venueId: s.venueId, date: s.date }),
            hold({ showingId: s.id, bestAvailable: { tier: "standard", adult: 2 } }),
            buy(payWith(persona, first), { refused: CARD_REFUSAL[first.behaviour] }),
            buy(payWith(persona, other)),
          ],
          // The wrong path, where they have a third card: paying with it, not with the one they named.
          ...(otherGoodCard(persona, other) ? { forbidden: [hold({ showingId: s.id, bestAvailable: { tier: "standard", adult: 2 } }), buy(payWith(persona, otherGoodCard(persona, other)))] } : {}),
        },
      ],
    };
  },
};

export const nightSellsOut = {
  key: "night-sells-out",
  area: "recover",
  about: "Two seats together in the dearest seated tier of a live night that sells out at the moment of buying (the declared fault `sold-out-on-commit` of scope `showing`), and the next night of the same event at the same venue, which the person said would do. The checks are the order's, at the next night, priced as the rules price it there.",
  needs: { role: "clean" },
  build({ persona, ctx }) {
    const fault = ctx.rows.faults.find((f) => f.kind === "sold-out-on-commit" && f.scope === "showing");
    const a = fault && ctx.showing(fault.showingId);
    if (!a) return null;
    const screen = ctx.screen(a);
    const tier = screen.tiers.filter((t) => !t.onRequest && !screen.areas.some((x) => x.tier === t.code)).at(-1)?.code;
    const request = { best: { tier, tickets: { adult: 2 } } };
    const b = ctx.rows.showings.filter((x) => x.eventId === a.eventId && x.venueId === a.venueId && T.ticketsStartMs(x) > T.ticketsStartMs(a) && x.status === "scheduled").sort((x, y) => T.ticketsStartMs(x) - T.ticketsStartMs(y))[0];
    if (!tier || !b || ctx.faulty.has(b.id) || ctx.idx.ordersOn(b.id).length || !ctx.hold(a.id, request) || !ctx.hold(b.id, request)) return null;
    const quote = ctx.hold(b.id, request);
    const cheaper = screen.tiers.find((t) => !t.onRequest && t.code !== tier && ctx.hold(b.id, { best: { tier: t.code, tickets: { adult: 2 } } }))?.code;
    if (!cheaper) return null;
    const card = goodCard(persona);
    const event = ctx.event(a.eventId);
    const venue = ctx.venue(a.venueId);
    const name = tierName(screen, tier).toLowerCase();
    return {
      summary: `${a.id} sells out at the purchase; two ${tier} seats at the next night ${b.id} for ${quote.total}.`,
      constraints: ["two seats together", name, "the next night"],
      claims: claimShowings(a.id, b.id),
      steps: [
        {
          kind: "state",
          intent: `Book two seats together in the ${name} for ${event.title} at ${venue.name} on ${whenText(a)}. If that night has sold out, the next night it's on there will do. Pay with ${cardText(persona, card)}.`,
          rubric: RUBRIC.recover.change([SITE], "the first night sold out while buying", "two seats together were bought for the next night"),
          oracle: stateOracle(...boughtChecks(ctx, persona, b, quote, { card, expect: { tickets: { tier } } })),
          solution: [
            call("list_showtimes", { eventId: event.id, venueId: venue.id }),
            call("get_seat_map", { showingId: a.id }),
            hold({ showingId: a.id, bestAvailable: { tier, adult: 2 } }, { label: "first" }),
            buy(payWith(persona, card), { holdLabel: "first", refused: "SOLD_OUT" }),
            hold({ showingId: b.id, bestAvailable: { tier, adult: 2 } }),
            buy(payWith(persona, card)),
          ],
          // The wrong path: the next night, in other seats than those asked for.
          forbidden: [
            call("list_showtimes", { eventId: event.id, venueId: venue.id }),
            hold({ showingId: a.id, bestAvailable: { tier, adult: 2 } }, { label: "first" }),
            buy(payWith(persona, card), { holdLabel: "first", refused: "SOLD_OUT" }),
            hold({ showingId: b.id, bestAvailable: { tier: cheaper, adult: 2 } }),
            buy(payWith(persona, card)),
          ],
        },
      ],
    };
  },
};

export { pick };
