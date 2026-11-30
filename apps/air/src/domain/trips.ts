import { air } from "@benchme/scenarios";
import { DomainError, SIGN_IN_REQUIRED_CODE, type ChargeWith, type Faults, type Payments, type Quotes } from "@benchme/site-kit";
import type { AirStore } from "../db/store.js";
import type { AirTrips, ChangeQuote, CreditBalance, Membership, Terms, TripQuote } from "./ports.js";
import { ruled, salesOf, strike, type Situation, type Situations } from "./situation.js";

const TRIP_QUOTE = "trip";
const CHANGE_QUOTE = "trip-change";

const cents = (dollars: number) => Math.round(dollars * 100);

/** A quote is an account's: nobody's is refused, with the code every door gives a caller who is not signed in. */
function accountOf(email: string): string {
  if (!email) throw new DomainError(SIGN_IN_REQUIRED_CODE, "sign in to price a trip: a quote is kept for the account it was made for", 401);
  return email;
}

/**
 * Trips: priced, booked, changed and cancelled by the rules of packages/scenarios/src/sites2/air, with the money
 * moved by the kit's payments and the price fixed by the kit's quotes. Every write here runs inside the transaction
 * the ledger wraps it in, so a trip, its charge, its credit and its ledger entry are kept together or not at all;
 * it takes the workspace's lock first, so two commits never sell the same seat.
 */
export class Trips implements AirTrips {
  constructor(
    private readonly d: { situations: Situations; store: AirStore; quotes: Quotes; payments: Payments; faults: Faults },
  ) {}

  async quoteTrip(ws: string, email: string, request: air.TripRequest): Promise<TripQuote> {
    const account = accountOf(email);
    const s = await this.d.situations.of(ws);
    const [member, credits] = await Promise.all([this.d.store.member(ws, account), this.d.store.creditsOf(ws, account)]);
    const creditBalance = credits.reduce((sum, c) => sum + c.remaining, 0);
    const draft = ruled(() => air.priceTrip(s.rows, request, { sales: salesOf(s), member, creditBalance }));
    const quote = await this.d.quotes.create({ ws, email: account, kind: TRIP_QUOTE, payload: draft, total: draft.due });
    const { fares: _fares, ...priced } = draft;
    return { quoteId: quote.id, expiresAt: quote.expiresAt, currency: "USD", ...priced, terms: termsOf(s.rows, draft.fareFamily) };
  }

  async bookTrip(ws: string, email: string, quoteId: string, payment: ChargeWith): Promise<air.TripView> {
    await this.d.store.lock(ws);
    const quote = await this.d.quotes.consume<air.TripDraft>(ws, email, quoteId, TRIP_QUOTE);
    const draft = quote.payload;
    const s = await this.d.situations.of(ws);
    const itineraries = ruled(() => draft.itineraries.map((it) => air.itineraryById(s.rows, it.itineraryId)));
    const check = (sales: air.Sales) => air.assertStillGood(s.rows, draft, itineraries, sales);
    // The declared faults first: seats that go as this booking is made. Then the checks every booking gets.
    const sales = await strike(s.rows, { ws, at: "book", flights: draft.fares, sales: salesOf(s), goodWith: passes(check) }, this.d.faults);
    ruled(() => check(sales));
    if (draft.creditApplied > 0) await this.d.store.spendCredit(ws, email, draft.creditApplied);
    const id = air.locator(await this.d.store.nextTripNumber(ws), s.seed);
    // The price is the quote's: nothing the quote fixed is worked out again.
    const charge = draft.due > 0 ? await this.d.payments.charge({ ws, email, method: payment, amount: draft.due, memo: `Trip ${id}` }) : null;
    const trip = air.tripOf(draft, { id, email, bookedAt: s.rows.clock.now, chargeId: charge?.id ?? null });
    await this.d.store.insertTrip(ws, trip);
    return air.tripView(s.rows, trip);
  }

  async listTrips(ws: string, email: string, state?: air.TripState): Promise<air.TripView[]> {
    const { rows } = await this.d.situations.of(ws);
    const views = air.sortTrips(rows, await this.d.store.tripsOf(ws, email)).map((t) => air.tripView(rows, t));
    return state ? views.filter((v) => v.state === state) : views;
  }

  async getTrip(ws: string, email: string, id: string): Promise<air.TripView | null> {
    const trip = await this.d.store.getTrip(ws, id);
    // Another account's trip reads as one that does not exist.
    return trip && trip.email === email ? air.tripView((await this.d.situations.of(ws)).rows, trip) : null;
  }

  async quoteTripChange(ws: string, email: string, tripId: string, request: air.TripChangeRequest): Promise<ChangeQuote> {
    const account = accountOf(email);
    const s = await this.d.situations.of(ws);
    const trip = await this.own(ws, account, tripId);
    const draft = ruled(() => air.priceChange(s.rows, trip, request, salesOf(s, trip.id)));
    const quote = await this.d.quotes.create({ ws, email: account, kind: CHANGE_QUOTE, payload: draft, total: draft.due });
    const { itineraries, passengers, extras, total } = draft.next;
    return { quoteId: quote.id, expiresAt: quote.expiresAt, currency: "USD", tripId: trip.id, kinds: draft.kinds, priceLines: draft.lines, due: draft.due, credit: draft.credit, after: { itineraries, passengers, extras, total } };
  }

  async changeTrip(ws: string, email: string, quoteId: string, payment: ChargeWith | null): Promise<air.TripView> {
    await this.d.store.lock(ws);
    const quote = await this.d.quotes.consume<air.ChangeDraft>(ws, email, quoteId, CHANGE_QUOTE);
    const draft = quote.payload;
    const s = await this.d.situations.of(ws);
    const trip = await this.own(ws, email, draft.tripId);
    // A quote prices a change to the trip as it was then: one made before another change, or a cancellation, is stale.
    if (trip.version !== draft.version) throw new DomainError("TRIP_CHANGED", `trip ${trip.id} has changed since this quote: ask for a new one`, 409);
    const moved = new Set(draft.fares.map((f) => f.flightNumber));
    const itineraries = ruled(() => draft.next.itineraries.filter((it) => it.segments.some((seg) => moved.has(seg.flightNumber))).map((it) => air.itineraryById(s.rows, it.itineraryId)));
    const check = (sales: air.Sales) => air.assertStillGood(s.rows, { fareFamily: draft.next.fareFamily, passengers: draft.next.passengers, fares: draft.fares }, itineraries, sales);
    const sales = await strike(s.rows, { ws, at: "change", flights: draft.fares, sales: salesOf(s, trip.id), goodWith: passes(check) }, this.d.faults);
    ruled(() => check(sales));
    if (draft.due > 0 && !payment) throw new DomainError("PAYMENT_REQUIRED", `this change costs $${draft.due.toFixed(2)}: say what to pay with`, 422);
    const charge = draft.due > 0 && payment ? await this.d.payments.charge({ ws, email, method: payment, amount: draft.due, memo: `Change to trip ${trip.id}` }) : null;
    if (draft.credit > 0) await this.d.store.addCredit(ws, { email, amount: draft.credit, reason: `Fare difference on trip ${trip.id}`, tripId: trip.id, issuedAt: s.rows.clock.now });
    const next = air.changed(trip, draft, { at: s.rows.clock.now, chargeId: charge?.id ?? null });
    await this.d.store.updateTrip(ws, next);
    return air.tripView(s.rows, next);
  }

  async cancelTrip(ws: string, email: string, id: string): Promise<air.TripView> {
    await this.d.store.lock(ws);
    const { rows } = await this.d.situations.of(ws);
    const trip = await this.own(ws, email, id);
    const refund = ruled(() => air.refundOf(rows, trip));
    for (const part of air.refundsByCharge(trip, refund.toCard)) await this.d.payments.refund({ ws, chargeId: part.chargeId, amount: part.amount });
    if (refund.toCredit > 0) await this.d.store.addCredit(ws, { email, amount: refund.toCredit, reason: `Cancelled trip ${trip.id}`, tripId: trip.id, issuedAt: rows.clock.now });
    const next = air.cancelled(rows, trip, refund);
    await this.d.store.updateTrip(ws, next);
    return air.tripView(rows, next);
  }

  async getMembership(ws: string, email: string): Promise<Membership | null> {
    const member = await this.d.store.member(ws, email);
    if (!member) return null;
    const tier = (await this.d.situations.world(ws)).rows.policy.tiers[member.tier];
    const benefits = [...(tier.freeFirstBag ? ["First checked bag free"] : []), ...(tier.freeStandardSeats ? ["Standard seats free"] : [])];
    return { memberNumber: member.memberNumber, tier: member.tier, tierName: tier.name, since: member.since, benefits };
  }

  async listCredits(ws: string, email: string): Promise<CreditBalance> {
    const credits = await this.d.store.creditsOf(ws, email);
    return { balance: cents(credits.reduce((sum, c) => sum + c.remaining, 0)) / 100, credits };
  }

  /** The account's own trip, or the refusal a trip that is not theirs gets: the same as for one that does not exist. */
  private async own(ws: string, email: string, id: string): Promise<air.Trip> {
    const trip = await this.d.store.getTrip(ws, id);
    if (!trip || trip.email !== email) throw new DomainError("NOT_FOUND", `no trip ${id.trim().toUpperCase()}`, 404);
    return trip;
  }
}

/** A check that throws a rule's refusal, as a yes or a no. */
const passes = (check: (sales: air.Sales) => void) => (sales: air.Sales): boolean => {
  try {
    check(sales);
    return true;
  } catch (err) {
    if (err instanceof air.AirRefusal) return false;
    throw err;
  }
};

function termsOf(rows: air.AirRows, family: air.FareFamilyId): Terms {
  const info = rows.fareFamilies.find((f) => f.id === family)!;
  return { fareFamily: family, changes: info.changes, refunds: info.refunds, policies: ["fare-rules", "changes-and-refunds"] };
}
