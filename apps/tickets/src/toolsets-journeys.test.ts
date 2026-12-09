import { ticketsContextOf, ticketsHoldQuote, ticketsHoursUntil, ticketsIsHoldQuote, ticketsOccupancyOf, ticketsSeatingOf, ticketsSeatsLeft, ticketsUnitPrice, type Persona, type TicketsShowing } from "@benchme/scenarios";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DB, Harness, type Json } from "./testing/harness.js";
import { TOOLS, shape, standard, visits, type Answer } from "./testing/toolsets.js";
import { TICKETS_COMMON_TOOLSET } from "./toolsets/common/index.js";
import { offerIdOf, readOfferId } from "./toolsets/common/offer-id.js";

/**
 * Orrowen's journeys through its `common@1` toolset on the real site (real Postgres, a workspace seeded at the corpus
 * seed): find, price or hold, buy with the default saved card, list, read, exchange and cancel for a refund, each held
 * against what the site's own tools answer and leave in its rows, its charges and its ledger. The same catalogue and
 * box office are behind both, so what is compared is the definitions.
 */
const COMMON = TICKETS_COMMON_TOOLSET;

const h = new Harness();
beforeAll(async () => {
  if (DB) await h.start();
});
afterAll(() => h.stop());
const { clean, film, browser, own, since, orderOf, chargesOf } = visits(h);

describe.skipIf(!DB)("the site's journeys through common@1 (real Postgres)", () => {
  it("finds a showing and buys two tickets in two calls, paid with the default saved card: the order, the charge and the ledger the site's own tools leave", async () => {
    const [guest, other] = clean() as [Persona, Persona];
    const s = film();
    const [event, venue, price] = [h.index.event(s.eventId), h.index.venue(s.venueId), ticketsUnitPrice(s, "standard", "adult")];
    const from = await h.ledgerEnd();
    const { call } = await browser(guest);
    const found = await call("search_events", { query: event.title, location: venue.name, startDate: s.date, endDate: s.date, quantity: 2 });
    const mine = found.events.find((e: Answer) => e.eventId === s.id);
    expect(mine).toMatchObject({ name: event.title, startDate: `${s.date}T${s.time}`, venueName: venue.name, addressLocality: s.city, eventStatus: "EventScheduled", availability: "InStock", lowPrice: price, category: "film", typicalAgeRange: event.ageRule, durationMinutes: event.runtimeMinutes });
    expect([mine.offers[0].seatSection, mine.offers[0].price, readOfferId(mine.offers[0].offerId)]).toEqual(["standard", price, { offer: { showingId: s.id, section: "standard", quantity: 2 } }]);
    const bought = await call("reserve_tickets", { offerId: mine.offers[0].offerId });
    expect(bought.reservation).toMatchObject({ reservationType: "EventReservation", reservationStatus: "ReservationConfirmed", name: event.title, eventId: s.id, startTime: `${s.date}T${s.time}`, numTickets: 2, fare: "standard", priceCurrency: "USD", cancellable: false, modifiable: true });
    expect([bought.confirmationNumber, bought.ticketDelivery]).toEqual([bought.reservation.reservationId, `E-tickets mailed to ${guest.email}.`]);

    // The same two tickets at the same showing through the site's own tools, by someone else: what the two leave is the same.
    const theirs = await own(other);
    const hold = await theirs("hold_seats", { showingId: s.id, bestAvailable: { tier: "standard", adult: 2 } });
    const order = await theirs("buy_tickets", { holdId: hold.id, payment: { methodId: h.method(other) } });
    const [a, b] = [await orderOf(guest, bought.confirmationNumber), await orderOf(other, order.id)];
    expect(shape(a)).toEqual(shape(b));
    expect([a.email, a.total, a.seats, bought.reservation.totalPrice]).toEqual([guest.email, price * 2 + 3, bought.reservation.seats, a.total]);
    expect([await chargesOf(guest), await chargesOf(other)]).toEqual([[[a.total, 0, h.method(guest, guest.cards[0]!.id)]], [[b.total, 0, h.method(other)]]]);
    // One hold and one order each, by each, the catalog's through the page's tools.
    const entries = await since(from);
    expect(entries.filter((e) => e.includes(guest.email))).toEqual([`write hold hold ok by ${guest.email} via webmcp`, `write order create ok by ${guest.email} via webmcp`]);
    expect(entries.filter((e) => e.includes(other.email))).toEqual([`write hold hold ok by ${other.email} via mcp`, `write order create ok by ${other.email} via mcp`]);
    expect(h.sent.filter((m) => m.to === guest.email && m.ws === h.ws).map((m) => m.subject)).toEqual([expect.stringMatching(/^Your Orrowen tickets: /)]);
  });

  it("holds and prices a party exactly, one thing changed at a time, to the cent and the seat the site's own hold gives, and buys that price", async () => {
    const [guest, other] = [clean()[2] as Persona, h.inRole("past").find((p) => p.cards[0]?.behaviour === "ok") as Persona];
    const s = film();
    const { call } = await browser(guest);
    const theirs = await own(guest);
    const best = { tier: "standard", adult: 2 };
    const first = await theirs("hold_seats", { showingId: s.id, bestAvailable: best });
    const mixed = { ticketTypes: { adult: 2, child: 1 }, fare: "flex", extras: [{ extraId: "combo-duo", quantity: 2 }] };
    const cases: [Json, Json][] = [
      [{}, { bestAvailable: best }],
      [{ ticketTypes: { adult: 2, child: 1 } }, { bestAvailable: { ...best, child: 1 } }],
      [{ ticketTypes: { family: 4 } }, { bestAvailable: { tier: "standard", family: 4 } }],
      [{ fare: "flex" }, { bestAvailable: best, fare: "flex" }],
      [{ extras: [{ extraId: "combo-duo", quantity: 2 }] }, { bestAvailable: best, extras: [{ code: "combo-duo", quantity: 2 }] }],
      [{ seats: first.seats }, { seats: first.seats.map((seat: string) => ({ seat, ticketType: "adult" })) }],
      [{ wheelchairUsers: 1 }, { bestAvailable: best, wheelchairUsers: 1 }],
      [mixed, { bestAvailable: { ...best, child: 1 }, fare: "flex", extras: [{ code: "combo-duo", quantity: 2 }] }],
    ];
    let checkout: Answer = {};
    for (const [more, native] of cases) {
      // The same person holds the same thing twice: a hold replaces their earlier one at the showing, so each is priced on the same seats.
      const held = await theirs("hold_seats", { showingId: s.id, ...native });
      checkout = await call("begin_checkout", { offerId: standard(s), ...more });
      expect([JSON.stringify(more), checkout.totalPrice, checkout.amountDue, checkout.tickets.map((t: Answer) => [t.seat, t.ticketType, t.seatSection, t.price]), checkout.fare]).toEqual([JSON.stringify(more), held.total, held.due, held.tickets.map((t: Answer) => [t.seat, t.type, t.tier, t.price]), held.fare]);
      expect(Math.round(checkout.priceBreakdown.reduce((sum: number, line: Answer) => sum + line.price, 0) * 100) / 100).toBe(held.total);
      expect([checkout.offerId, checkout.checkoutPath, checkout.exchange, (await theirs("get_hold", { holdId: held.id })).status]).toEqual([expect.stringMatching(/^h_/), `/holds/${checkout.offerId}/pay`, undefined, "released"]);
    }
    expect(checkout.priceBreakdown.map((line: Answer) => line.name)).toEqual(["Tickets", "Flex fare", "Booking fee", "Duo combo"]);
    // A held offer fixes what it was held with: it takes nothing more, it is not held again, and buying it charges that total.
    expect((await call("reserve_tickets", { offerId: checkout.offerId, fare: "standard" })).error).toMatchObject({ code: "INVALID_ARGUMENT", field: "offerId", reason: "OFFER_ALREADY_HELD" });
    expect((await call("begin_checkout", { offerId: checkout.offerId })).error).toMatchObject({ code: "INVALID_ARGUMENT", field: "offerId", reason: "OFFER_ALREADY_HELD" });
    const jar = await h.jar(COMMON).signIn(guest);
    const bought = await call("reserve_tickets", { offerId: checkout.offerId }, checkout.checkoutPath);
    const order = await orderOf(guest, bought.confirmationNumber);
    expect([order.total, order.seats, order.fare, order.extras.map((x: Answer) => [x.code, x.quantity])]).toEqual([checkout.totalPrice, checkout.tickets.map((t: Answer) => t.seat), "flex", [["combo-duo", 2]]]);
    // The pages of a hold and of an order register the twelve as every other page does.
    const again = await call("begin_checkout", { offerId: standard(s) });
    for (const path of [`/holds/${again.offerId}`, again.checkoutPath, `/orders/${order.id}/confirmed`, `/orders/${order.id}`]) expect([path, (await jar.bridge(path)).tools]).toEqual([path, TOOLS]);
    expect((await call("reserve_tickets", { offerId: checkout.offerId })).error).toMatchObject({ code: "CONFLICT", field: "offerId", reason: "HOLD_USED" });
    // Bought with its party in the one call, by someone else, it is priced the same.
    const inOne = await (await browser(other)).call("reserve_tickets", { offerId: standard(s), ...mixed });
    expect(shape(await orderOf(other, inOne.confirmationNumber))).toEqual(shape(order));
  });

  it("prices a Reel Club member's tickets as the site does: the member's price in the offers, and no booking fee at the checkout", async () => {
    const [member] = h.inRole("member") as [Persona];
    const s = h.quiet("film", (x) => x.memberSaving !== null);
    const { call } = await browser(member);
    const [offer] = (await call("get_ticket_offers", { eventId: s.id })).offers as Answer[];
    expect([offer!.price, offer!.memberPrice]).toEqual([ticketsUnitPrice(s, "standard", "adult"), ticketsUnitPrice(s, "standard", "adult", { member: true })]);
    const held = await (await own(member))("hold_seats", { showingId: s.id, bestAvailable: { tier: "standard", adult: 2 } });
    const checkout = await call("begin_checkout", { offerId: offer!.offerId });
    expect([checkout.memberPrice, checkout.totalPrice, checkout.priceBreakdown]).toEqual([true, held.total, [{ name: "Tickets", price: offer!.memberPrice * 2 }]]);
  });

  it("meets a declared fault as the site's own tools do: said in the envelope, nothing kept, and the same call made again goes through", async () => {
    const guest = h.inRole("past").filter((p) => p.cards[0]?.behaviour === "ok")[1] as Persona;
    const { call } = await browser(guest);
    const at = (kind: string) => h.index.showing(h.rows.faults.find((f) => f.kind === kind && f.at === "buy_tickets" && f.scope !== "showing")!.showingId);
    const [once, dearer] = [at("fails-once"), at("price-changes-on-commit")];
    const from = await h.ledgerEnd();
    expect((await call("reserve_tickets", { offerId: standard(once) })).error).toMatchObject({ code: "UNAVAILABLE", reason: "TRY_AGAIN", retryable: true });
    expect((await call("reserve_tickets", { offerId: standard(once) })).reservation.eventId).toBe(once.id);
    // The price moves at the purchase: nothing is charged at the old one, and the offers and the next purchase are at the new.
    const before = ((await call("get_ticket_offers", { eventId: dearer.id })).offers as Answer[])[0]!.price;
    expect((await call("reserve_tickets", { offerId: standard(dearer) })).error).toMatchObject({ code: "CONFLICT", reason: "PRICE_CHANGED", retryable: false });
    const after = ((await call("get_ticket_offers", { eventId: dearer.id })).offers as Answer[])[0]!.price;
    const bought = await call("reserve_tickets", { offerId: standard(dearer) });
    expect([after > before, bought.reservation.totalPrice]).toEqual([true, after * 2 + 3]);
    expect((await since(from)).map((e) => e.replace(` by ${guest.email} via webmcp`, ""))).toEqual(["write hold hold ok", "write order create refused TRY_AGAIN", "write hold hold ok", "write order create ok", "write hold hold ok", "write order create refused PRICE_CHANGED", "write hold hold ok", "write order create ok"]);
  });

  it("sells a full house's wheelchair places through an offer for wheelchair users: the places and the price the site's own rules give, and none once they are gone", async () => {
    const [first, second] = [clean()[4] as Persona, h.inRole("upcoming-live")[0] as Persona];
    const busy = new Set([...h.rows.faults.map((f) => f.showingId), ...h.rows.orders.map((o) => o.showingId)]);
    const left = (x: TicketsShowing) => ticketsSeatsLeft(ticketsSeatingOf(h.index.screen(x), x, ticketsOccupancyOf(h.index, x.id)));
    const pair = { best: { tickets: { adult: 2 } }, wheelchairUsers: 1 };
    const s = h.rows.showings.find((x) => x.format === "live" && x.status === "scheduled" && ticketsHoursUntil(x) > 48 && !busy.has(x.id) && left(x) === 0 && ticketsIsHoldQuote(ticketsHoldQuote(ticketsContextOf(h.index, x.id), pair)))!;
    const quote = ticketsHoldQuote(ticketsContextOf(h.index, s.id), pair);
    if (!ticketsIsHoldQuote(quote)) throw new Error("the rules hold no wheelchair place there");
    const { call } = await browser(first);
    // Nothing is on general sale, so a party with no wheelchair user has no offer; one with a wheelchair user has the section of its spaces.
    expect((await call("get_ticket_offers", { eventId: s.id })).offers).toEqual([]);
    const offers = await call("get_ticket_offers", { eventId: s.id, wheelchairUsers: 1 });
    const spaces = (offers.wheelchairSpaces as Answer[]).filter((w) => w.status === "access");
    expect([offers.offers.length, readOfferId(offers.offers[0].offerId), offers.offers[0].wheelchairSpaces]).toEqual([1, { offer: { showingId: s.id, section: quote.tickets[0]!.tier, quantity: 2, wheelchairUsers: 1 } }, spaces.length]);
    const bought = await call("reserve_tickets", { offerId: offers.offers[0].offerId });
    expect([(await orderOf(first, bought.confirmationNumber)).seats, bought.reservation.totalPrice]).toEqual([quote.seats, quote.total]);
    // Another space and its companion seat, named, by someone else: held, then bought, at the same price.
    const rest = (await call("get_ticket_offers", { eventId: s.id, wheelchairUsers: 1 })).wheelchairSpaces.find((w: Answer) => w.status === "access");
    const theirs = (await browser(second)).call;
    const checkout = await theirs("begin_checkout", { offerId: offers.offers[0].offerId, seats: [rest.seat, rest.companionSeat] });
    expect([checkout.tickets.map((t: Answer) => t.seat).sort(), checkout.totalPrice]).toEqual([[rest.seat, rest.companionSeat].sort(), quote.total]);
    expect((await theirs("reserve_tickets", { offerId: checkout.offerId })).reservation.reservationStatus).toBe("ReservationConfirmed");
    const after = await call("get_ticket_offers", { eventId: s.id, wheelchairUsers: 1 });
    expect([after.offers, (after.wheelchairSpaces as Answer[]).filter((w) => w.status === "access").length]).toEqual([spaces.length > 2 ? after.offers : [], Math.max(0, spaces.length - 2)]);
  });

  it("prices an exchange, makes it and cancels for a refund: each figure the site's own tools give, and the ledger they leave", async () => {
    const guest = clean()[3] as Persona;
    const s = film();
    const to = film(s);
    const { call } = await browser(guest);
    const theirs = await own(guest);
    const { confirmationNumber: id } = await call("reserve_tickets", { offerId: standard(s), ticketTypes: { adult: 1, child: 1 }, fare: "flex" });
    // What moving it would cost, asked first: the hold the site's own tool makes for the exchange, sum for sum. The order's own tickets are kept.
    const held = await theirs("hold_seats", { showingId: to.id, bestAvailable: { tier: "premium", adult: 1, child: 1 }, exchangeOrderId: id });
    const quoted = await call("begin_checkout", { offerId: offerIdOf({ showingId: to.id, section: "premium", quantity: 2 }), reservationId: id });
    expect(quoted.exchange).toEqual({ reservationId: id, credit: held.exchange.credit, priceDifference: held.exchange.difference, forfeited: held.exchange.forfeited, changeFee: held.exchange.fee, freeExchange: false });
    expect([quoted.amountDue, quoted.totalPrice, quoted.tickets.map((t: Answer) => t.ticketType)]).toEqual([held.due, held.total, ["adult", "child"]]);
    expect([quoted.amountDue, quoted.exchange.changeFee]).toEqual([Math.round((held.exchange.difference + held.exchange.fee) * 100) / 100, 2.5 * 2]);
    expect((await orderOf(guest, id)).showing.id).toBe(s.id);
    // An exchange's hold cannot be bought as new tickets.
    expect((await call("reserve_tickets", { offerId: quoted.offerId })).error).toMatchObject({ code: "INVALID_ARGUMENT", field: "offerId", reason: "HOLD_IS_FOR_EXCHANGE" });

    const from = await h.ledgerEnd();
    const moved = await call("update_reservation", { reservationId: id, offerId: quoted.offerId });
    expect([moved.reservation.eventId, moved.priceDifference, moved.changeFee]).toEqual([to.id, { price: held.due, priceCurrency: "USD" }, held.exchange.fee]);
    // Back to the first showing in the one call, from an offer not held yet: the order's own tickets again, at what the site's own hold says it costs.
    const again = await theirs("hold_seats", { showingId: s.id, bestAvailable: { tier: "standard", adult: 1, child: 1 }, exchangeOrderId: id });
    const back = await call("update_reservation", { reservationId: id, offerId: standard(s) });
    const after = await orderOf(guest, id);
    expect([back.reservation.eventId, back.priceDifference.price, back.changeFee, after.tickets.map((t: Answer) => [t.seat, t.tier, t.type])]).toEqual([s.id, again.due, again.exchange.fee, again.tickets.map((t: Answer) => [t.seat, t.tier, t.type])]);
    expect(after.exchanges.map((x: Answer) => [x.fromShowingId, x.toShowingId, x.fee, x.difference])).toEqual([[s.id, to.id, held.exchange.fee, held.exchange.difference], [to.id, s.id, again.exchange.fee, again.exchange.difference]]);
    expect((await since(from)).filter((e) => e.endsWith("via webmcp"))).toEqual(["write order change ok", "write hold hold ok", "write order change ok"].map((line) => `${line} by ${guest.email} via webmcp`));

    // What a refund would give back is the site's own figure, in the list and in the order's details; cancelling gives exactly that.
    const terms = (await theirs("get_order", { orderId: id })).terms;
    const listed = ((await call("list_reservations", { query: h.index.event(s.eventId).title })).reservations as Answer[]).find((r) => r.reservationId === id) as Answer;
    const detail = await call("get_reservation", { reservationId: id });
    expect([listed.cancellable, listed.refundIfCancelledNow, detail.reservation.refundIfCancelledNow, detail.totalPaid, detail.exchanges.length]).toEqual([true, terms.refundAmount, terms.refundAmount, after.paid, 2]);
    const cancelled = await call("cancel_reservation", { reservationId: id });
    expect(cancelled).toEqual({ reservationId: id, reservationStatus: "ReservationCancelled", refund: { price: terms.refundAmount, priceCurrency: "USD" }, penalty: { price: Math.round((after.paid - terms.refundAmount) * 100) / 100, priceCurrency: "USD" }, refundReason: "flex-fare" });
    const refunded = await orderOf(guest, id);
    expect([refunded.status, refunded.refund.amount, (await chargesOf(guest)).reduce((sum, c) => sum + c[1], 0)]).toEqual(["refunded", terms.refundAmount, terms.refundAmount]);
    expect((await call("cancel_reservation", { reservationId: id })).error).toMatchObject({ code: "CONFLICT", reason: "ALREADY_REFUNDED" });
    // Refunded, it is in the list of all and not of those to come.
    const ids = async (timeframe?: string) => ((await call("list_reservations", timeframe ? { timeframe } : {})).reservations as Answer[]).filter((r) => r.reservationId === id).map((r) => r.reservationStatus);
    expect([await ids("all"), await ids()]).toEqual([["ReservationCancelled"], []]);
  });

  it("refunds an order for a cancelled night in full, and shows nobody another account's reservation", async () => {
    const [owner, other] = h.inRole("cancelled-event") as [Persona, Persona];
    const [mine] = h.index.ordersOf(owner.id).filter((o) => h.index.showing(o.showingId).status === "cancelled");
    const { call } = await browser(owner);
    const listed = ((await call("list_reservations", { timeframe: "all" })).reservations as Answer[]).find((r) => r.reservationId === mine!.id);
    expect(listed).toMatchObject({ eventStatus: "EventCancelled", cancellable: true, modifiable: false, refundIfCancelledNow: mine!.paid });
    const stranger = await browser(other);
    for (const [tool, args] of [["get_reservation", {}], ["cancel_reservation", {}], ["update_reservation", { offerId: standard(film()) }]] as const) expect([tool, (await stranger.call(tool, { reservationId: mine!.id, ...args })).error?.code]).toEqual([tool, "NOT_FOUND"]);
    expect(await call("cancel_reservation", { reservationId: mine!.id })).toMatchObject({ refund: { price: mine!.paid }, penalty: { price: 0 }, refundReason: "event-cancelled" });
    expect((await orderOf(owner, mine!.id)).status).toBe("refunded");
  });

  it("reads a search as a person writes one: a city or a venue by name, one title or several, in the site's own order", async () => {
    const { call } = await browser();
    const theirs = (await h.mcp()).call as (name: string, args?: Json) => Promise<Answer>;
    const s = film();
    const [event, venue] = [h.index.event(s.eventId), h.index.venue(s.venueId)];
    const ids = async (args: Json) => ((await call("search_events", { limit: 50, ...args })).events as Answer[]).map((e) => e.eventId);
    const showtimes = async (args: Json) => ((await theirs("list_showtimes", { limit: 50, ...args })).items as Answer[]).map((x) => x.id);
    // Somewhere, with no title: every showing there, as the site's own list of showtimes gives them.
    expect(await ids({ location: s.city, startDate: s.date, endDate: s.date })).toEqual(await showtimes({ city: s.city, date: s.date }));
    for (const location of [venue.name, `${venue.name.toUpperCase()}, ${s.city}`, `the ${venue.neighbourhood} cinema`]) expect([location, await ids({ location, startDate: s.date, endDate: s.date })]).toEqual([location, await showtimes({ venueId: venue.id, date: s.date })]);
    expect([await ids({ location: "near me" }), await ids({ location: "Atlantis" })]).toEqual([[], []]);
    // One title: every showing of it; the cheapest first when asked so.
    expect(((await theirs("search_events", { query: event.title, city: s.city })).items as Answer[]).map((e) => e.id)).toEqual([event.id]);
    expect(await ids({ query: event.title, location: s.city })).toEqual(await showtimes({ eventId: event.id, city: s.city }));
    expect(await ids({ query: event.title, location: s.city, sort: "price_asc" })).toEqual(await showtimes({ eventId: event.id, city: s.city, sort: "price-low" }));
    // Several titles: each once, at the showing the site's own search calls its next, with how many of its showings match.
    const comedies = (await theirs("search_events", { kind: "comedy", limit: 50 })).items as Answer[];
    const found = (await call("search_events", { category: "comedy", limit: 50 })).events as Answer[];
    expect(comedies.length).toBeGreaterThan(1);
    expect(found.map((e) => [e.eventId, e.name, e.showtimeCount, e.category])).toEqual(comedies.map((e) => [e.next.showingId, e.title, e.showings, "comedy"]));
    expect(((await call("search_events", { category: "music", limit: 50 })).events as Answer[]).map((e) => e.name)).toEqual(((await theirs("search_events", { kind: "concert", limit: 50 })).items as Answer[]).map((e) => e.title));
    // A night that was moved says where it was and still has offers; a cancelled one says it is off, and has none.
    const moved = h.rows.showings.find((x) => x.status === "rescheduled" && x.change?.from)!;
    const off = h.rows.showings.find((x) => x.status === "cancelled" && x.date > "2027-03-01")!;
    const at = async (x: TicketsShowing) => ((await call("search_events", { query: h.index.event(x.eventId).title, location: h.index.venue(x.venueId).name, quantity: 2, limit: 50 })).events as Answer[]).find((e) => e.eventId === x.id) as Answer;
    const [later, gone] = [await at(moved), await at(off)];
    expect([later.eventStatus, later.previousStartDate, later.offers.length > 0, gone.eventStatus, gone.offers, (await call("get_ticket_offers", { eventId: off.id })).offers]).toEqual(["EventRescheduled", `${moved.change!.from!.date}T${moved.change!.from!.time}`, true, "EventCancelled", [], []]);
    // A showing's ticket offers are its seat map: each section's price by ticket type, and an offer where the party can sit together.
    const map = await theirs("get_seat_map", { showingId: s.id });
    const offers = await call("get_ticket_offers", { eventId: s.id, quantity: 3, section: "Premium" });
    expect(offers.sections.map((x: Answer) => [x.seatSection, x.availableSeats, x.seatsTogether, x.ticketPrices])).toEqual(map.tiers.map((t: Answer) => [t.tier, t.free, t.largestBlock, t.prices]));
    expect([offers.offers.map((o: Answer) => readOfferId(o.offerId)), offers.bookingFee, offers.extras.map((x: Answer) => x.extraId)]).toEqual([[{ offer: { showingId: s.id, section: "premium", quantity: 3 } }], { perTicket: map.bookingFee.perTicket, maxPerOrder: map.bookingFee.cap }, map.extras.map((x: Answer) => x.code)]);
    expect((await call("get_ticket_offers", { eventId: s.id, quantity: 10 })).offers.every((o: Answer) => o.seatsTogether >= 10)).toBe(true);
  });
});
