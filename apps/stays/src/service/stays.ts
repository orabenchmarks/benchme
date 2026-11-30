import type { Pool } from "@benchme/core";
import { addDays, cancelRefusal, cancellationOutcome, cancellationDeadline, cancellationTerms, daysBetween, freeToCancel, planOf, priceStay, propertyOf, quoteChange, reviewStats, roomOf, searchProperties, stayRefusal, type StaysChange, type StaysEvent, type StaysOffer, type StaysPrice, type StaysPromo, type StaysProperty, type StaysRefusal, type StaysRequest, type StaysReview, type StaysSearch } from "@benchme/scenarios";
import { DomainError, SIGN_IN_REQUIRED_CODE, type ChargeWith, type Payments, type Quotes } from "@benchme/site-kit";
import { BookingsRepo } from "../db/bookings.js";
import { inventoryBetween, upliftsOf, type Catalog, type CatalogRepo } from "../db/catalog.js";
import type { StaysFaults } from "./faults.js";
import { bookingView, stayView, type BookingView, type ChangeQuoteView, type StayAsk, type StayQuoteView, type StayView } from "./views.js";

/** A city as the home page and the search list it: how many places to stay, and what a night starts at. */
export interface CityView {
  city: string;
  stays: number;
  fromNightly: number;
  neighbourhoods: string[];
  /** The city's visitor tax, dollars per adult per night. */
  taxPerAdultPerNight: number;
}

/** Who a guest is on the booking: the name the property is given. Left out, the account's own name. */
export interface GuestDetails {
  guestName?: string | undefined;
}

/**
 * The site's rules over its rows: every door ends up here (pages, REST, the tools, and through the bridge the
 * WebMCP tools), and the ledger is kept around it (./ledger.ts). `email` is always the account signed in on the
 * request, taken from the session by the door and from nowhere else; "" is nobody.
 */
/** A property in brief, for the pages that list many: enough to name it, picture it and say how well it is liked. */
export interface StayBrief {
  id: string;
  name: string;
  kind: StaysProperty["kind"];
  city: string;
  neighbourhood: string;
  summary: string;
  stars: number | null;
  setting: string[];
  amenities: StaysProperty["amenities"];
  extras: { id: string }[];
  rooms: { id: string; name: string }[];
  memberDiscountPct: number;
  fromNightly: number;
  reviewScore: number;
  reviewCount: number;
}

/** What the site is offering just now: the events that make a city busy, and the promo codes that can be used. */
export interface Offers {
  events: StaysEvent[];
  promos: StaysPromo[];
}

export interface StaysService {
  cities(ws: string): Promise<CityView[]>;
  /** Every property in brief, in the catalog's order. */
  directory(ws: string): Promise<StayBrief[]>;
  /** The events ahead and the promo codes in date. */
  offers(ws: string): Promise<Offers>;
  search(ws: string, search: StaysSearch, member: boolean): Promise<StaysOffer[]>;
  getStay(ws: string, stayId: string, ask: StayAsk | null, member: boolean): Promise<StayView | null>;
  listReviews(ws: string, stayId: string): Promise<StaysReview[] | null>;
  /** What a stay would cost a visitor or member, without fixing it: what the review page shows before a quote is asked for. */
  preview(ws: string, request: StaysRequest, email: string): Promise<StaysPrice>;
  quoteStay(ws: string, email: string, request: StaysRequest, guest?: GuestDetails): Promise<StayQuoteView>;
  /** A quote as it was given, for the page that shows what is about to be paid. Not used up. */
  peekQuote(ws: string, email: string, quoteId: string): Promise<StayQuoteView>;
  bookStay(ws: string, email: string, quoteId: string, payment: ChargeWith): Promise<BookingView>;
  listBookings(ws: string, email: string): Promise<BookingView[]>;
  /** One booking. `owner` is whose it must be; null is the verifier, who reads any. Another account's reads as one that is not there. */
  getBooking(ws: string, id: string, owner: string | null): Promise<BookingView | null>;
  quoteBookingChange(ws: string, email: string, bookingId: string, change: StaysChange): Promise<ChangeQuoteView>;
  peekChange(ws: string, email: string, quoteId: string): Promise<ChangeQuoteView>;
  changeBooking(ws: string, email: string, bookingId: string, quoteId: string, payment?: ChargeWith): Promise<BookingView>;
  cancelBooking(ws: string, email: string, bookingId: string): Promise<BookingView>;
}

/** The HTTP status a rule's refusal goes out with: not found, taken meanwhile, or something the caller can fix. */
const STATUS: Readonly<Record<string, number>> = { UNKNOWN_STAY: 404, UNKNOWN_ROOM: 404, UNKNOWN_RATE_PLAN: 404, SOLD_OUT: 409, ALREADY_CANCELLED: 409, STAY_STARTED: 409, NOT_CHANGEABLE: 409 };
export const refusal = (r: StaysRefusal): DomainError => new DomainError(r.code, r.message, STATUS[r.code] ?? 422);
const notFound = (what: string): DomainError => new DomainError("NOT_FOUND", `${what} not found`, 404);

type StayQuotePayload = { request: StaysRequest; price: StaysPrice; guestName: string; uplift: number; member: boolean };
type ChangeQuotePayload = { bookingId: string; request: StaysRequest; price: StaysPrice; currentTotal: number; difference: number; changeFee: number; amountDue: number; promoDropped: boolean; was: { roomId: string; checkIn: string; checkOut: string; total: number } };

export type StaysDeps = {
  /** The site's `transactions(pool).pool`: inside a write, every query here is part of the write. */
  pool: Pool;
  catalog: CatalogRepo;
  quotes: Quotes;
  payments: Payments;
  faults: StaysFaults;
  /** The account's name, for a booking made without one. */
  nameOf: (ws: string, email: string) => Promise<string | null>;
  /** The world's today: every rule that depends on "now" reads this, never the wall clock. */
  today: string;
};

export class PgStays implements StaysService {
  private readonly bookings: BookingsRepo;
  constructor(private readonly d: StaysDeps) {
    this.bookings = new BookingsRepo(d.pool);
  }

  async cities(ws: string): Promise<CityView[]> {
    const { properties, cityTaxes } = await this.d.catalog.load(ws);
    const byCity = new Map<string, StaysProperty[]>();
    for (const p of properties) byCity.set(p.city, [...(byCity.get(p.city) ?? []), p]);
    return [...byCity].map(([city, here]) => ({
      city,
      stays: here.length,
      fromNightly: Math.min(...here.flatMap((p) => p.rooms.map((r) => r.baseNightly))),
      neighbourhoods: [...new Set(here.map((p) => p.neighbourhood))].sort(),
      taxPerAdultPerNight: cityTaxes.find((t) => t.city === city)?.perAdultPerNight ?? 0,
    }));
  }

  async directory(ws: string): Promise<StayBrief[]> {
    const catalog = await this.d.catalog.load(ws);
    return catalog.properties.map((p) => {
      const stats = reviewStats(catalog.reviews, p.id);
      return {
        id: p.id, name: p.name, kind: p.kind, city: p.city, neighbourhood: p.neighbourhood, summary: p.summary, stars: p.stars, setting: p.setting, amenities: p.amenities,
        extras: p.extras.map((e) => ({ id: e.id })), rooms: p.rooms.map((r) => ({ id: r.id, name: r.name })), memberDiscountPct: p.memberDiscountPct,
        fromNightly: Math.min(...p.rooms.map((r) => r.baseNightly)), reviewScore: stats.score, reviewCount: stats.count,
      };
    });
  }

  async offers(ws: string): Promise<Offers> {
    const catalog = await this.d.catalog.load(ws);
    return { events: catalog.events.filter((e) => e.to >= this.d.today).sort((a, b) => a.from.localeCompare(b.from)), promos: catalog.promos.filter((p) => p.validUntil >= this.d.today) };
  }

  async search(ws: string, search: StaysSearch, member: boolean): Promise<StaysOffer[]> {
    const catalog = await this.d.catalog.load(ws);
    const dated = search.checkIn && search.checkOut && search.checkIn < search.checkOut;
    const inventory = await inventoryBetween(this.d.pool, catalog, ws, dated ? (search.checkIn as string) : this.d.today, dated ? (search.checkOut as string) : this.d.today);
    const found = searchProperties(catalog, catalog.reviews, inventory, search, { member, priorBookings: 0 }, this.d.today, await upliftsOf(this.d.pool, ws));
    if (!found.ok) throw refusal(found.refusal);
    return found.value;
  }

  async getStay(ws: string, stayId: string, ask: StayAsk | null, member: boolean): Promise<StayView | null> {
    const catalog = await this.d.catalog.load(ws);
    const property = propertyOf(catalog, stayId);
    if (!property) return null;
    const inventory = await inventoryBetween(this.d.pool, catalog, ws, ask?.checkIn ?? this.d.today, ask?.checkOut ?? this.d.today);
    return stayView(catalog, property, ask, inventory, { member, priorBookings: 0 }, this.d.today, await upliftsOf(this.d.pool, ws));
  }

  async listReviews(ws: string, stayId: string): Promise<StaysReview[] | null> {
    const catalog = await this.d.catalog.load(ws);
    if (!propertyOf(catalog, stayId)) return null;
    return catalog.reviews.filter((r) => r.stayId === stayId).sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  }

  /** The stay as asked, held to every rule and priced for `email` ("" prices it for a visitor). */
  private async priced(ws: string, request: StaysRequest, email: string, except?: string): Promise<{ catalog: Catalog; price: StaysPrice; uplift: number }> {
    const catalog = await this.d.catalog.load(ws);
    const inventory = await inventoryBetween(this.d.pool, catalog, ws, request.checkIn, request.checkOut, except);
    const no = stayRefusal(catalog, inventory, request, this.d.today);
    if (no) throw refusal(no);
    const uplift = await upliftsOf(this.d.pool, ws);
    const price = priceStay(catalog, request, { member: email !== "", priorBookings: email ? await this.bookings.countFor(ws, email) : 0 }, this.d.today, uplift);
    if (!price.ok) throw refusal(price.refusal);
    return { catalog, price: price.value, uplift: uplift(request.stayId, request.roomId) };
  }

  async preview(ws: string, request: StaysRequest, email: string): Promise<StaysPrice> {
    return (await this.priced(ws, request, email)).price;
  }

  async quoteStay(ws: string, email: string, request: StaysRequest, guest: GuestDetails = {}): Promise<StayQuoteView> {
    if (!email) throw new DomainError(SIGN_IN_REQUIRED_CODE, "sign in to get a quote: a quote is made for an account", 401);
    const asked: StaysRequest = { ...request, extras: [...new Set(request.extras)], promoCode: request.promoCode?.trim().toUpperCase() || null };
    const { catalog, price, uplift } = await this.priced(ws, asked, email);
    const payload: StayQuotePayload = { request: asked, price, guestName: guest.guestName?.trim() || (await this.d.nameOf(ws, email)) || email, uplift, member: true };
    const quote = await this.d.quotes.create({ ws, email, kind: "stay", payload, total: price.total });
    return stayQuoteView(catalog, payload, quote, this.d.today);
  }

  async peekQuote(ws: string, email: string, quoteId: string): Promise<StayQuoteView> {
    const quote = await this.d.quotes.peek<StayQuotePayload>(ws, email, quoteId, "stay");
    return stayQuoteView(await this.d.catalog.load(ws), quote.payload, quote, this.d.today);
  }

  async bookStay(ws: string, email: string, quoteId: string, payment: ChargeWith): Promise<BookingView> {
    const quote = await this.d.quotes.consume<StayQuotePayload>(ws, email, quoteId, "stay");
    const { request, price, guestName } = quote.payload;
    const catalog = await this.d.catalog.load(ws);
    // One booking at a time for a property: two guests can never both take its last room.
    await this.bookings.lockStay(ws, request.stayId);
    await this.d.faults.onBook(ws, catalog, request);
    const now = (await upliftsOf(this.d.pool, ws))(request.stayId, request.roomId);
    if (now !== quote.payload.uplift) {
      const fresh = priceStay(catalog, request, { member: quote.payload.member, priorBookings: await this.bookings.countFor(ws, email) }, this.d.today, () => now);
      throw new DomainError("PRICE_CHANGED", `the price of this stay has changed since it was quoted${fresh.ok ? `: it is now $${fresh.value.total.toFixed(2)} in all, not $${price.total.toFixed(2)}` : ""}. Ask for a new quote to book at the new price`, 409);
    }
    const no = stayRefusal(catalog, await inventoryBetween(this.d.pool, catalog, ws, request.checkIn, request.checkOut), request, this.d.today);
    if (no) throw refusal(no);
    const property = propertyOf(catalog, request.stayId) as StaysProperty;
    // The price is the quote's: nothing the quote fixed is worked out again.
    const charge = await this.d.payments.charge({ ws, email, method: payment, amount: price.total, memo: `${property.name}, ${request.checkIn} to ${request.checkOut}` });
    const paid = await this.d.payments.getCharge(ws, charge.id);
    const id = await this.bookings.create(ws, { email, guestName, request, price, member: price.memberDiscount > 0, paidWith: paid?.method.label ?? "Card", chargeId: charge.id });
    return bookingView(catalog, (await this.bookings.get(ws, id)) as never, this.d.today);
  }

  async listBookings(ws: string, email: string): Promise<BookingView[]> {
    const catalog = await this.d.catalog.load(ws);
    return (await this.bookings.listFor(ws, email)).map((row) => bookingView(catalog, row, this.d.today));
  }

  async getBooking(ws: string, id: string, owner: string | null): Promise<BookingView | null> {
    const row = await this.bookings.get(ws, id);
    if (!row || (owner !== null && row.email !== owner)) return null;
    return bookingView(await this.d.catalog.load(ws), row, this.d.today);
  }

  /** The caller's own booking, locked for the length of the write; another account's is not there. */
  private async owned(ws: string, email: string, bookingId: string) {
    const row = await this.bookings.get(ws, bookingId, true);
    if (!row || row.email !== email) throw notFound(`booking ${bookingId}`);
    return row;
  }

  async quoteBookingChange(ws: string, email: string, bookingId: string, change: StaysChange): Promise<ChangeQuoteView> {
    if (!email) throw new DomainError(SIGN_IN_REQUIRED_CODE, "sign in to change a booking", 401);
    const row = await this.bookings.get(ws, bookingId);
    if (!row || row.email !== email) throw notFound(`booking ${bookingId}`);
    const catalog = await this.d.catalog.load(ws);
    const wanted = { checkIn: change.checkIn ?? row.checkIn, checkOut: change.checkOut ?? row.checkOut };
    const inventory = await inventoryBetween(this.d.pool, catalog, ws, wanted.checkIn < wanted.checkOut ? wanted.checkIn : this.d.today, wanted.checkIn < wanted.checkOut ? wanted.checkOut : this.d.today, row.id);
    // The account's bookings made before this one: a first-booking code stays on its first booking.
    const priorBookings = await this.bookings.countFor(ws, email, row.createdAt);
    const quoted = quoteChange(catalog, inventory, { ...row }, change, { member: true, priorBookings }, this.d.today, await upliftsOf(this.d.pool, ws));
    if (!quoted.ok) throw refusal(quoted.refusal);
    const v = quoted.value;
    const payload: ChangeQuotePayload = { bookingId: row.id, request: v.request, price: v.price, currentTotal: v.currentTotal, difference: v.difference, changeFee: v.changeFee, amountDue: v.amountDue, promoDropped: v.promoDropped, was: { roomId: row.roomId, checkIn: row.checkIn, checkOut: row.checkOut, total: row.total } };
    // A quote's total is never negative: money due back is in the payload, and the quote fixes what is charged.
    const quote = await this.d.quotes.create({ ws, email, kind: "change", payload, total: Math.max(0, v.amountDue) });
    return changeQuoteView(catalog, payload, quote);
  }

  async peekChange(ws: string, email: string, quoteId: string): Promise<ChangeQuoteView> {
    const quote = await this.d.quotes.peek<ChangeQuotePayload>(ws, email, quoteId, "change");
    return changeQuoteView(await this.d.catalog.load(ws), quote.payload, quote);
  }

  async changeBooking(ws: string, email: string, bookingId: string, quoteId: string, payment?: ChargeWith): Promise<BookingView> {
    const quote = await this.d.quotes.consume<ChangeQuotePayload>(ws, email, quoteId, "change");
    const p = quote.payload;
    if (p.bookingId !== bookingId) throw new DomainError("QUOTE_NOT_FOUND", "that quote is for another booking: ask for a new one", 404);
    const catalog = await this.d.catalog.load(ws);
    await this.bookings.lockStay(ws, p.request.stayId);
    const row = await this.owned(ws, email, bookingId);
    // The quote priced a move from the booking as it then was: if the booking has moved or been cancelled since, it no longer says what is owed.
    if (row.status !== "confirmed" || row.roomId !== p.was.roomId || row.checkIn !== p.was.checkIn || row.checkOut !== p.was.checkOut || row.total !== p.was.total) {
      throw new DomainError("QUOTE_EXPIRED", "the booking has changed since this quote was made: ask for a new one", 409);
    }
    await this.d.faults.onWrite(ws, catalog, row.stayId, "change");
    const no = stayRefusal(catalog, await inventoryBetween(this.d.pool, catalog, ws, p.request.checkIn, p.request.checkOut, row.id), p.request, this.d.today);
    if (no) throw refusal(no);
    let chargeId: string | null = null;
    if (p.amountDue > 0) {
      if (!payment) throw new DomainError("PAYMENT_REQUIRED", `this change costs $${p.amountDue.toFixed(2)}: give a payment method`, 422);
      chargeId = (await this.d.payments.charge({ ws, email, method: payment, amount: p.amountDue, memo: `Change to booking ${row.id}` })).id;
    } else if (p.amountDue < 0) await this.refund(ws, row.chargeIds, -p.amountDue);
    await this.bookings.change(ws, row.id, { request: p.request, price: p.price, changeFee: p.changeFee, refunded: p.amountDue < 0 ? -p.amountDue : 0, chargeId });
    return bookingView(catalog, (await this.bookings.get(ws, row.id)) as never, this.d.today);
  }

  async cancelBooking(ws: string, email: string, bookingId: string): Promise<BookingView> {
    const row = await this.owned(ws, email, bookingId);
    const catalog = await this.d.catalog.load(ws);
    const no = cancelRefusal(row, this.d.today);
    if (no) throw refusal(no);
    await this.d.faults.onWrite(ws, catalog, row.stayId, "cancel");
    const property = propertyOf(catalog, row.stayId);
    const rule = (property && planOf(property, row.ratePlan)?.cancellation) ?? { kind: "non-refundable" as const };
    const outcome = cancellationOutcome(rule, row, this.d.today);
    if (outcome.refund > 0) await this.refund(ws, row.chargeIds, outcome.refund);
    await this.bookings.cancel(ws, row.id, outcome.refund);
    return bookingView(catalog, (await this.bookings.get(ws, row.id)) as never, this.d.today);
  }

  /** Gives `amount` back against a booking's charges, the latest first, each for no more than is left of it. */
  private async refund(ws: string, chargeIds: readonly string[], amount: number): Promise<void> {
    let left = Math.round(amount * 100);
    for (const id of [...chargeIds].reverse()) {
      if (left <= 0) break;
      const charge = await this.d.payments.getCharge(ws, id);
      const room = charge ? Math.round((charge.amount - charge.refunded) * 100) : 0;
      const part = Math.min(room, left);
      if (part <= 0) continue;
      await this.d.payments.refund({ ws, chargeId: id, amount: part / 100 });
      left -= part;
    }
    if (left > 0) throw new Error(`a refund of ${amount} is more than booking's charges hold: ${chargeIds.join(", ")}`);
  }
}

function stayQuoteView(catalog: Catalog, p: StayQuotePayload, quote: { id: string; expiresAt: string }, today: string): StayQuoteView {
  const property = propertyOf(catalog, p.request.stayId) as StaysProperty;
  const plan = planOf(property, p.request.ratePlan);
  const rule = plan?.cancellation ?? { kind: "non-refundable" as const };
  const taken = new Set<string>(p.request.extras);
  return {
    quoteId: quote.id, expiresAt: quote.expiresAt, stayId: property.id, stayName: property.name, roomId: p.request.roomId, roomName: roomOf(property, p.request.roomId)?.name ?? p.request.roomId,
    ratePlan: p.request.ratePlan, ratePlanName: plan?.name ?? p.request.ratePlan, checkIn: p.request.checkIn, checkOut: p.request.checkOut, nights: daysBetween(p.request.checkIn, p.request.checkOut),
    adults: p.request.adults, children: p.request.children, pets: p.request.pets, extras: [...p.request.extras], price: p.price, total: p.price.total,
    terms: cancellationTerms(rule, p.request.checkIn), freeCancellationUntil: freeToCancel(rule, p.request.checkIn, today) ? cancellationDeadline(rule, p.request.checkIn) : null,
    extrasOffered: property.extras.filter((e) => !taken.has(e.id) && !(e.id === "breakfast" && (plan?.breakfastPerAdult ?? 0) > 0)).map((e) => ({ id: e.id, label: e.label, detail: e.detail, price: e.price, per: e.per })),
  };
}

function changeQuoteView(catalog: Catalog, p: ChangeQuotePayload, quote: { id: string; expiresAt: string }): ChangeQuoteView {
  const property = propertyOf(catalog, p.request.stayId);
  const rule = (property && planOf(property, p.request.ratePlan)?.cancellation) ?? { kind: "non-refundable" as const };
  return {
    quoteId: quote.id, expiresAt: quote.expiresAt, bookingId: p.bookingId, roomId: p.request.roomId, roomName: (property && roomOf(property, p.request.roomId)?.name) ?? p.request.roomId,
    checkIn: p.request.checkIn, checkOut: p.request.checkOut, nights: daysBetween(p.request.checkIn, p.request.checkOut), price: p.price, newTotal: p.price.total, currentTotal: p.currentTotal,
    difference: p.difference, changeFee: p.changeFee, amountDue: p.amountDue, promoDropped: p.promoDropped, terms: cancellationTerms(rule, p.request.checkIn),
  };
}

/** The first night a search or a page may ask about, and the last: what a date picker offers. */
export const bookableDates = (today: string): { min: string; max: string } => ({ min: today, max: addDays(today, 330) });
