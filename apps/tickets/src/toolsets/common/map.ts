import { ticketsTypesOf, type TicketsEventKind, type TicketsOrderExtra, type TicketsOrderTicket, type TicketsShowingChange, type TicketsTicketType, type TicketsVenue } from "@benchme/scenarios";
import { DomainError, PRICE_CURRENCY, given } from "@benchme/site-kit";
import type { HoldInput, HoldView, OrderView } from "../../services/box-office.js";
import type { EventDetail, SeatMapView, ShowtimeView } from "../../services/views.js";
import { offerIdOf, type Offer } from "./offer-id.js";
import type { EVENT_CATEGORIES, EVENT_STATUSES, VIDEO_FORMATS } from "./shapes.js";

/**
 * Orrowen's own answers in the catalog's shapes. Nothing here decides anything: a price, a term, what is free and
 * what a party is charged are the site's (../../services), read once and renamed.
 */
type Category = (typeof EVENT_CATEGORIES)[number];
type Status = (typeof EVENT_STATUSES)[number];
type Tier = SeatMapView["tiers"][number];
type Counts = Partial<Record<TicketsTicketType, number>>;

/** The site's kinds of event in the catalog's categories: a concert is music, the theatre is spelled the catalog's way. */
const CATEGORY_OF: Record<TicketsEventKind, Category> = { film: "film", concert: "music", theatre: "theater", comedy: "comedy", family: "family" };
export const kindOf = (category: Category): TicketsEventKind => (Object.keys(CATEGORY_OF) as TicketsEventKind[]).find((kind) => CATEGORY_OF[kind] === category) as TicketsEventKind;

const at = (date: string, time: string): string => `${date}T${time}`;
const statusOf = (cancelled: boolean, change: TicketsShowingChange | null): Status => (cancelled || change?.kind === "cancelled" ? "EventCancelled" : change?.kind === "rescheduled" ? "EventRescheduled" : "EventScheduled");
const movedFrom = (change: TicketsShowingChange | null) => given({ previousStartDate: change?.from ? at(change.from.date, change.from.time) : undefined });

/** A section a party of `quantity` can have places together in, as an offer: what the site would hold there and what one adult pays. */
const offerOf = (showingId: string, tier: Tier, quantity: number, wheelchairUsers?: number) => ({
  offerId: offerIdOf({ showingId, section: tier.tier, quantity, wheelchairUsers }),
  name: tier.name,
  seatSection: tier.tier,
  price: tier.prices.adult as number,
  ...given({ memberPrice: tier.memberPrices?.adult }),
  priceCurrency: PRICE_CURRENCY,
  seatsTogether: tier.largestBlock,
});

/** The offers of a showing for a party: every section the site says has that many places side by side, in the site's order (cheapest first). A showing that is not on sale has none. */
export const offersOf = (showing: Pick<ShowtimeView, "id" | "status">, tiers: readonly Tier[], quantity: number) => (showing.status === "on-sale" ? tiers.filter((tier) => tier.largestBlock >= quantity && tier.prices.adult !== undefined).map((tier) => offerOf(showing.id, tier, quantity)) : []);

/** What a search puts forward for a showing: its three cheapest offers, and none in a section the site gives only when it is asked for by name. */
export const bestOffersOf = (showing: Pick<ShowtimeView, "id" | "status">, tiers: readonly Tier[], quantity: number) => offersOf(showing, tiers.filter((tier) => !tier.onRequest), quantity).slice(0, 3);

/** One showing as the catalog's event. */
export function summaryOf(s: ShowtimeView) {
  return {
    eventId: s.id,
    name: s.title,
    startDate: at(s.date, s.time),
    venueName: s.venue.name,
    addressLocality: s.venue.city,
    eventStatus: statusOf(s.status === "cancelled", s.change),
    ...movedFrom(s.change),
    ...(s.status === "on-sale" ? { availability: "InStock" as const } : s.status === "sold-out" ? { availability: "SoldOut" as const } : {}),
    remainingAttendeeCapacity: s.seatsLeft,
    lowPrice: s.adultFrom,
    ...given({ memberLowPrice: s.memberFrom }),
    priceCurrency: PRICE_CURRENCY,
    category: CATEGORY_OF[s.kind],
    typicalAgeRange: s.ageRule,
    durationMinutes: s.runtimeMinutes,
    inLanguage: s.language,
    ...given({ subtitleLanguage: s.subtitles }),
    ...(s.format === "live" ? {} : { videoFormat: s.format as (typeof VIDEO_FORMATS)[number] }),
    ...(s.access.length > 0 ? { accessibilityFeature: s.access } : {}),
  };
}

/** A showing in full: what the site's event, showtime and venue reads say of it, in one answer. */
export function eventDetailOf(s: ShowtimeView, event: EventDetail, venue: TicketsVenue) {
  return {
    event: summaryOf(s),
    description: `${event.tagline} ${event.synopsis}`,
    genre: event.genre,
    performers: event.people.map((p) => `${p.name} (${p.role})`),
    doorTime: at(s.date, s.doorsTime),
    ageRestriction: `${event.ageLabel}: ${event.ageStatement}`,
    interval: event.interval,
    ...given({ eventStatusReason: s.change?.reason }),
    ticketTypes: event.ticketTypeDetails.map((t) => ({ ticketType: t.type, name: t.label, priceShare: t.share, eligibility: t.whoFor, ...given({ atTheDoor: t.atTheDoor }) })),
    address: { streetAddress: venue.address, addressLocality: venue.city },
    venue: { venueId: venue.id, name: venue.name, screen: s.screen, stepFree: venue.access.stepFree, lift: venue.access.lift, accessibleToilets: venue.access.accessibleToilets, hearingLoop: venue.access.hearingLoop, accessibilityNotes: venue.access.notes, ...given({ parking: venue.parking }) },
    alsoAt: event.venues.map((v) => ({ venueName: v.name, addressLocality: v.city, showtimeCount: v.showings, firstDate: v.firstDate, lastDate: v.lastDate })),
  };
}

/** The row a seat is in: the letters of its label ("TA3" is in row TA). */
const rowOf = (seat: string): string => /^[A-Z]+/.exec(seat)?.[0] ?? "";

/**
 * The offers of a showing for a party with wheelchair users: each section with as many wheelchair spaces on sale as
 * there are users (kept for them, or on general sale in the last hour), a space being in its row's section. Which
 * spaces and companion seats a party gets is the site's to say when they are held.
 */
function wheelchairOffersOf(map: SeatMapView, tiers: readonly Tier[], quantity: number, users: number) {
  if (map.showing.status === "cancelled" || map.showing.status === "started") return [];
  const onSale = map.wheelchairSpaces.filter((space) => space.status === "access" || space.status === "free");
  return tiers.flatMap((tier) => {
    const spaces = onSale.filter((space) => map.rows.find((row) => row.row === rowOf(space.space))?.tier === tier.tier).length;
    return spaces >= users && tier.prices.adult !== undefined ? [{ ...offerOf(map.showing.id, tier, quantity, users), name: `${tier.name}, wheelchair spaces`, wheelchairSpaces: spaces }] : [];
  });
}

/**
 * A showing's seat map as its ticket offers: the sections with room for the party as offers (with wheelchair users,
 * the sections with their spaces), then everything a person chooses seats, ticket types and extras by.
 */
export function ticketOffersOf(map: SeatMapView, quantity: number, section: string | undefined, wheelchairUsers?: number) {
  const wanted = section?.trim().toLowerCase();
  const asked = map.tiers.filter((tier) => wanted === undefined || tier.tier.toLowerCase() === wanted || tier.name.toLowerCase() === wanted);
  return {
    eventId: map.showing.id,
    offers: wheelchairUsers ? wheelchairOffersOf(map, asked, quantity, wheelchairUsers) : offersOf(map.showing, asked, quantity),
    sections: map.tiers.map((tier) => ({ seatSection: tier.tier, name: tier.name, onRequest: tier.onRequest, availableSeats: tier.free, seatsTogether: tier.largestBlock, ticketPrices: tier.prices, ...given({ memberTicketPrices: tier.memberPrices }) })),
    seatRows: map.rows.map((row) => ({ seatRow: row.row, seatSection: row.tier, layout: row.layout, freeSeats: row.free })),
    layoutLegend: map.legend,
    standingAreas: map.areas.map((area) => ({ name: area.name, seatSection: area.tier, availablePlaces: area.free })),
    wheelchairSpaces: map.wheelchairSpaces.map((space) => ({ seat: space.space, ...given({ companionSeat: space.companion }), status: space.status })),
    bookingFee: { perTicket: map.bookingFee.perTicket, maxPerOrder: map.bookingFee.cap },
    ...given({ flexFareSupplement: map.flexSupplement }),
    extras: map.extras.map((extra) => ({ extraId: extra.code, name: extra.name, description: extra.detail, price: extra.price, per: extra.per })),
    maxTickets: map.maxTickets,
  };
}

export type PartyArgs = { ticketTypes?: Counts | undefined; seats?: readonly string[] | undefined; wheelchairUsers?: number | undefined; fare?: HoldInput["fare"]; extras?: readonly { extraId: string; quantity?: number | undefined }[] | undefined };

/** Whether a call says anything of its party or its purchase: what a held offer has already fixed. */
export const namesPlaces = (a: PartyArgs): boolean => a.ticketTypes !== undefined || a.seats !== undefined || a.wheelchairUsers !== undefined || a.fare !== undefined || a.extras !== undefined;

/** The ticket types of an order, counted: what an exchange of it keeps unless told otherwise. */
export const countsOf = (tickets: readonly TicketsOrderTicket[]): Counts => tickets.reduce<Counts>((counts, t) => ({ ...counts, [t.type]: (counts[t.type] ?? 0) + 1 }), {});

/**
 * What the site's box office is asked to hold for an offer and what a call adds to it: the best places together in
 * the offer's section for the party, or the seats named, one for each ticket; and the wheelchair users the call or
 * the offer counts. A party not said is the offer's quantity as adults, or `own`, the tickets of the order being
 * exchanged.
 */
export function holdInputOf(offer: Offer, a: PartyArgs, exchange?: { orderId: string; own: Counts | null }): HoldInput {
  const counts = a.ticketTypes ?? exchange?.own ?? { adult: a.seats?.length ?? offer.quantity };
  const more = { wheelchairUsers: a.wheelchairUsers ?? offer.wheelchairUsers, fare: a.fare, extras: a.extras?.map((e) => ({ code: e.extraId, quantity: e.quantity })), exchangeOrderId: exchange?.orderId };
  if (!a.seats) return { showingId: offer.showingId, bestAvailable: { tier: offer.section, ...counts }, ...more };
  const types = ticketsTypesOf(counts);
  if (types.length !== a.seats.length) throw new DomainError("BAD_SELECTION", `name one seat for each ticket: ${a.seats.length} named for ${types.length} tickets`, 422);
  return { showingId: offer.showingId, seats: a.seats.map((seat, i) => ({ seat, ticketType: types[i] as TicketsTicketType })), ...more };
}

const ticketsOf = (tickets: readonly TicketsOrderTicket[]) => tickets.map((t) => ({ ticketType: t.type, ...given({ seat: t.seat, standingArea: t.area }), seatSection: t.tier, price: t.price }));
const extrasOf = (extras: readonly TicketsOrderExtra[]) => (extras.length > 0 ? { extras: extras.map((e) => ({ extraId: e.code, name: e.name, quantity: e.quantity, price: e.total })) } : {});

/** A price, line by line, as the review page shows it. A line of nothing is left out. */
function breakdownOf(p: { ticketsTotal: number; flexTotal: number; bookingFee: number; extras: readonly TicketsOrderExtra[] }): { name: string; price: number }[] {
  return [{ name: "Tickets", price: p.ticketsTotal }, { name: "Flex fare", price: p.flexTotal }, { name: "Booking fee", price: p.bookingFee }, ...p.extras.map((e) => ({ name: e.name, price: e.total }))].filter((line) => line.price !== 0);
}

const itemisedOf = (x: Pick<HoldView, "tickets" | "extras" | "ticketsTotal" | "flexTotal" | "bookingFee" | "fare" | "member">) => ({ tickets: ticketsOf(x.tickets), ...extrasOf(x.extras), priceBreakdown: breakdownOf(x), fare: x.fare, memberPrice: x.member });

/** A hold as a begun checkout: the places and the price it fixed, until when, and the id that buys it. */
export function checkoutOf(h: HoldView) {
  const x = h.exchange;
  return {
    offerId: h.id,
    reservationStatus: "ReservationHold" as const,
    eventId: h.showingId,
    name: h.title,
    startDate: at(h.date, h.time),
    venueName: h.venue.name,
    ...itemisedOf(h),
    totalPrice: h.total,
    priceCurrency: PRICE_CURRENCY,
    amountDue: h.due,
    ...(x ? { exchange: { reservationId: x.orderId, credit: x.credit, priceDifference: x.difference, forfeited: x.forfeited, changeFee: x.fee, freeExchange: x.free } } : {}),
    validUntil: h.expiresAt,
    exchangeableUntil: h.terms.exchangeableUntil,
    ...given({ refundableUntil: h.terms.refundableUntil }),
    checkoutPath: `/holds/${encodeURIComponent(h.id)}/pay`,
  };
}

/** An order as a reservation: confirmed until it is refunded, with what can still be done with it as the site states it now. */
export function reservationOf(o: OrderView) {
  return {
    reservationId: o.id,
    reservationType: "EventReservation" as const,
    reservationStatus: o.status === "refunded" ? ("ReservationCancelled" as const) : ("ReservationConfirmed" as const),
    name: o.event.title,
    startTime: at(o.showing.date, o.showing.time),
    totalPrice: o.total,
    priceCurrency: PRICE_CURRENCY,
    cancellable: o.terms.canRefund,
    eventId: o.showing.id,
    eventStatus: statusOf(o.showing.status === "cancelled", o.showing.change),
    venueName: o.showing.venue.name,
    addressLocality: o.showing.venue.city,
    seats: o.seats,
    numTickets: o.tickets.length,
    fare: o.fare,
    ...given({ refundIfCancelledNow: o.terms.refundAmount, refundableUntil: o.terms.refundableUntil }),
    modifiable: o.terms.canExchange,
    ...given({ exchangeableUntil: o.terms.exchangeableUntil }),
  };
}

/** An order's terms in a sentence or two: what the catalog calls its cancellation policy. The figures are the order's own. */
function termsOf(o: OrderView): string {
  const refund = o.status === "refunded" ? "It has been refunded." : o.terms.canRefund ? `A refund made now gives back $${(o.terms.refundAmount ?? 0).toFixed(2)}${o.terms.refundableUntil ? `, and can be asked for until ${o.terms.refundableUntil}` : ""}.` : "It cannot be refunded now.";
  const exchange = o.terms.canExchange ? ` It can be exchanged until ${o.terms.exchangeableUntil}.` : o.status === "refunded" ? "" : " It cannot be exchanged now.";
  return `${refund}${exchange}`;
}

export function reservationDetailOf(o: OrderView) {
  return {
    reservation: reservationOf(o),
    ...itemisedOf(o),
    totalPaid: o.paid,
    doorTime: at(o.showing.date, o.showing.doorsTime),
    screen: o.showing.screen,
    ...movedFrom(o.showing.change),
    ...given({ eventStatusReason: o.showing.change?.reason }),
    ...(o.exchanges.length > 0 ? { exchanges: o.exchanges.map((x) => ({ fromEventId: x.fromShowingId, toEventId: x.toShowingId, changeFee: x.fee, priceDifference: x.difference, freeExchange: x.free, date: x.on })) } : {}),
    ...(o.refund ? { refund: { price: o.refund.amount, priceCurrency: PRICE_CURRENCY, reason: o.refund.reason, date: o.refund.on } } : {}),
    cancellationPolicy: termsOf(o),
    instructions: `Doors open at ${o.showing.doorsTime} at ${o.showing.venue.name}, ${o.showing.screen}. The e-tickets were mailed to ${o.email}.`,
  };
}
