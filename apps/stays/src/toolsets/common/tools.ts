import { STAYS_AMENITIES, type StaysExtraId } from "@benchme/scenarios";
import {
  CHARGE_ERRORS,
  DomainError,
  EVERY_PAGE,
  NO_PAYMENT_METHOD_CODE,
  QUOTE_ERRORS,
  SIGN_IN_REQUIRED_CODE,
  ToolRegistry,
  commonListShape,
  listed,
  listedShape,
  paginate,
  paymentMethodFor,
  priceOf,
  priceSpecificationShape,
  writerOf,
  type CommonKitToolsDeps,
  type ToolHints,
} from "@benchme/site-kit";
import { z } from "zod";
import { askOf, type StayOps } from "../../api/ops.js";
import type { ToolContext } from "../../mcp/tools.js";
import { SORT_OF, changeQuoteOf, extrasOf, kindsOf, policiesOf, quoteOf, reservationDetailOf, reservationOf, reviewsOf, scoreOf, summaryOfOffer, summaryOfStay } from "./map.js";
import { readOfferId, type Offer } from "./offer-id.js";
import { placeOf } from "./place.js";
import { INCLUDES, LODGING_SORTS, LODGING_TYPES, changeQuoteShape, extraIdsShape, lodgingDetailShape, lodgingQuoteShape, lodgingReservationShape, lodgingSummaryShape, reservationDetailShape, stayDatesShape } from "./shapes.js";

export type StayCommonDeps = { ops: StayOps; kit: Pick<CommonKitToolsDeps, "callers" | "payments"> };

const READS: ToolHints = { readOnly: true, destructive: false, idempotent: true };
const QUOTES: ToolHints = { readOnly: true, destructive: false, idempotent: false };
const WRITES: ToolHints = { readOnly: false, destructive: false, idempotent: false };
const UNDOES: ToolHints = { readOnly: false, destructive: true, idempotent: false };

const DATE_ERRORS = ["BAD_DATES", "PAST_DATE", "TOO_FAR_AHEAD", "STAY_TOO_LONG"] as const;
const STAY_ERRORS = [...DATE_ERRORS, "UNKNOWN_STAY", "UNKNOWN_ROOM", "UNKNOWN_RATE_PLAN", "MIN_STAY", "BAD_PARTY", "TOO_MANY_GUESTS", "CHILDREN_NOT_ALLOWED", "PETS_NOT_ALLOWED", "TOO_MANY_PETS", "SOLD_OUT"] as const;
const PRICE_ERRORS = ["EXTRA_NOT_OFFERED", "PROMO_UNKNOWN", "PROMO_EXPIRED", "PROMO_NOT_APPLICABLE"] as const;
const OFFER_ERRORS = ["UNKNOWN_OFFER", "OFFER_ALREADY_QUOTED"] as const;

const date = () => z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "a date as YYYY-MM-DD");
const reservationId = () => z.string().min(1).describe("Reservation id, which is the confirmation number shown to the user.");

/** What the site's rules take for a stay, from an offer and what a call adds to it. */
const requestOf = (offer: Offer, a: { extraIds?: readonly StaysExtraId[] | undefined; promoCode?: string | undefined; guestName?: string | undefined }) => ({ ...offer, extras: [...(a.extraIds ?? [])], promoCode: a.promoCode, guestName: a.guestName });

const EXAMPLE_OFFER = "of_bWFpc29uLWVtYmVyfGNvc3ktZG91YmxlfGZsZXhpYmxlfDIwMjctMDYtMTZ8MjAyNy0wNi0xOHwyfDB8MA";
const EXAMPLE_RESERVATION = { reservationId: "LS-48213", reservationType: "LodgingReservation", reservationStatus: "ReservationConfirmed", name: "Maison Ember", startTime: "2027-06-16T15:00", endTime: "2027-06-18T11:00", totalPrice: 336, priceCurrency: "USD", cancellable: true, freeCancellationUntil: "2027-06-13" };

/**
 * Larchmere Stays' `common` tools: the lodging domain of the WebMCP common-tools catalog and its shared reservation
 * tools, in the catalog's names, over the same operations the site's own tools and its REST API run (`stayOps`), so
 * what they leave in the site's rows and ledger is what those leave.
 *
 * How they differ from the site's own tools is the catalog's design:
 * - one small set on every page, not a tool per control of each page;
 * - a search with dates answers with bookable offers, and `reserve_lodging` takes an offer: finding and reserving a
 *   stay is two calls. The site still prices in two steps underneath (a quote, then the booking made of it);
 * - a reservation is paid with a saved payment method, the default unless one is named. No tool takes a card;
 * - no tool signs anybody in: a person does that on the site's sign-in page.
 *
 * Two tools are not the catalog's, and are named and shaped by its rules: `get_lodging_quote` and
 * `get_reservation_quote` price a stay with its extras, and a change, before anything is committed. The catalog has
 * no tool that answers "what would it cost" exactly, and this site's journeys ask it.
 */
export function stayCommonTools(d: StayCommonDeps): ToolRegistry<ToolContext> {
  const { ops, kit } = d;
  return new ToolRegistry<ToolContext>({ vertical: "travel" })
    .register({
      name: "search_lodging",
      title: "Search places to stay",
      description: "Search hotels, apartments and guesthouses by location with optional dates, guests and filters. With dates, each result includes its best bookable offer (offerId, all-in totalPrice, whether it is refundable) so reserve_lodging can be called directly.",
      schemaOrg: { action: "SearchAction", object: "LodgingBusiness" },
      effect: "read",
      hints: READS,
      consequential: false,
      untrustedContent: false,
      errors: [...DATE_ERRORS, "BAD_CURSOR"],
      pages: [EVERY_PAGE],
      input: {
        location: z.string().min(1).describe("City, neighbourhood or the place's name."),
        ...stayDatesShape(),
        maxPrice: z.coerce.number().min(0).optional().describe("Max room rate per night."),
        freeCancellation: z.boolean().optional(),
        breakfastIncluded: z.boolean().optional(),
        stepFree: z.boolean().optional().describe("Only rooms reached without steps."),
        lodgingType: z.enum(LODGING_TYPES).optional(),
        amenityFeature: z.array(z.enum(STAYS_AMENITIES)).max(14).optional().describe("Every one of these."),
        minRating: z.coerce.number().min(0).max(5).optional().describe("Guest rating at least this, 0 to 5."),
        minStarRating: z.coerce.number().int().min(1).max(5).optional(),
        sort: z.enum(LODGING_SORTS).default("recommended"),
        ...commonListShape(),
      },
      output: listedShape("items", lodgingSummaryShape()),
      examples: [
        {
          input: { location: "Velmora", checkinTime: "2027-06-16", checkoutTime: "2027-06-18", numAdults: 2, freeCancellation: true },
          output: { items: [{ lodgingId: "maison-ember", name: "Maison Ember", lodgingType: "Hotel", starRating: 4, ratingValue: 4.4, reviewCount: 12, addressLocality: "Velmora", neighbourhood: "Old Quay", offers: [{ offerId: EXAMPLE_OFFER, name: "Cosy Double, flexible rate", totalPrice: 336, priceCurrency: "USD", pricePerNight: 150, refundable: true, breakfastIncluded: false }] }] },
        },
      ],
      handler: async (a, c) => {
        const ask = askOf({ checkIn: a.checkinTime, checkOut: a.checkoutTime, adults: a.numAdults, children: a.numChildren, pets: a.numPets });
        const place = placeOf(a.location, await ops.cities(c.workspaceId));
        const found = await ops.searchAll(c.workspaceId, {
          city: place.city, checkIn: a.checkinTime, checkOut: a.checkoutTime, adults: a.numAdults, children: a.numChildren, pets: a.numPets, neighbourhoods: place.neighbourhoods,
          kinds: a.lodgingType ? kindsOf(a.lodgingType) : undefined, amenities: a.amenityFeature, minScore: a.minRating !== undefined ? scoreOf(a.minRating) : undefined, minStars: a.minStarRating,
          priceMin: undefined, priceMax: a.maxPrice, freeCancellation: a.freeCancellation, stepFree: a.stepFree, breakfast: a.breakfastIncluded, sort: SORT_OF[a.sort],
        });
        return listed("items", paginate(place.narrow(found).map((offer) => summaryOfOffer(offer, ask)), a));
      },
    })
    .register({
      name: "get_lodging",
      title: "Get lodging details",
      description: "Full details for one place: description, amenities, check-in and check-out times, policies, the extras it sells, every offer for the given dates, and recent guest reviews. Use when the user asks about details or options not in search results, or when a lodging page is open.",
      schemaOrg: { action: null, object: "LodgingBusiness" },
      effect: "read",
      hints: READS,
      consequential: false,
      // The property's own text and guests' reviews.
      untrustedContent: true,
      errors: ["NOT_FOUND", "BAD_DATES"],
      pages: [EVERY_PAGE],
      input: { lodgingId: z.string().min(1), ...stayDatesShape(), include: z.array(z.enum(INCLUDES)).max(5).optional().describe("Sections to include (default all).") },
      output: lodgingDetailShape(),
      examples: [
        {
          input: { lodgingId: "maison-ember", checkinTime: "2027-06-16", checkoutTime: "2027-06-18", include: ["offers", "policies"] },
          output: {
            lodging: { lodgingId: "maison-ember", name: "Maison Ember", lodgingType: "Hotel", starRating: 4, ratingValue: 4.4, reviewCount: 12, addressLocality: "Velmora", offers: [{ offerId: EXAMPLE_OFFER, name: "Cosy Double, Flexible rate", totalPrice: 336, priceCurrency: "USD", pricePerNight: 150, refundable: true, freeCancellationUntil: "2027-06-13", breakfastIncluded: false, accommodationId: "cosy-double", sleeps: 2, stepFree: false, roomsLeft: 3 }] },
            policies: "Children are welcome. Pets are not allowed. Shortest stay: 1 night. Visitor tax: $3 per adult per night.",
            extras: [{ extraId: "breakfast", name: "Breakfast", description: "Served 7 to 10 in the garden room.", price: 18, per: "adult-night" }],
          },
        },
      ],
      handler: async (a, c) => {
        const want = new Set<string>(a.include ?? INCLUDES);
        const stay = await ops.getStay(c.workspaceId, a.lodgingId, { checkIn: a.checkinTime, checkOut: a.checkoutTime, adults: a.numAdults, children: a.numChildren, pets: a.numPets });
        const reviews = want.has("reviews") ? (await ops.listReviews(c.workspaceId, a.lodgingId, { limit: 5 })).items : [];
        return {
          lodging: { ...summaryOfStay(stay, want.has("offers")), ...(want.has("amenities") ? { amenityFeature: stay.amenities } : {}) },
          ...(want.has("description") ? { description: [stay.summary, ...stay.description, ...stay.highlights].join(" "), address: { streetAddress: stay.address, addressLocality: stay.city }, checkinTime: stay.checkInFrom, checkoutTime: stay.checkOutUntil } : {}),
          ...(want.has("policies") ? { policies: policiesOf(stay), extras: extrasOf(stay.extras) } : {}),
          ...(want.has("reviews") ? { reviews: reviewsOf(reviews) } : {}),
        };
      },
    })
    .register({
      name: "get_lodging_quote",
      title: "Price an offer exactly",
      description: "The exact all-in price of one offer with the extras and promo code the user wants, itemised and fixed for fifteen minutes. Use when the user asks what a stay would cost, or before reserving with extras or a code. Nothing is reserved or charged. The answer's offerId reserves exactly this price.",
      schemaOrg: { action: null, object: "PriceSpecification" },
      nounRationale: "A quote is the price of a LodgingReservation before it is made; the catalog's verb for a computed quote is get.",
      effect: "quote",
      hints: QUOTES,
      consequential: false,
      untrustedContent: false,
      requiresAuth: true,
      errors: [SIGN_IN_REQUIRED_CODE, ...OFFER_ERRORS, ...STAY_ERRORS, ...PRICE_ERRORS],
      pages: [EVERY_PAGE],
      input: { offerId: z.string().min(1), extraIds: extraIdsShape(), promoCode: z.string().max(40).optional(), guestName: z.string().max(120).optional().describe("Lead guest's full name if not the account holder.") },
      output: lodgingQuoteShape(),
      examples: [
        {
          input: { offerId: EXAMPLE_OFFER, extraIds: ["breakfast"] },
          output: { offerId: "ofq_q_7f3k2", name: "Cosy Double, Flexible rate at Maison Ember", totalPrice: 408, priceCurrency: "USD", priceBreakdown: [{ name: "Room, 2 nights", price: 300 }, { name: "Breakfast", price: 72 }, { name: "Visitor tax", price: 12 }, { name: "Service charge", price: 24 }], validUntil: "2027-03-01T10:15:00.000Z", refundable: true, freeCancellationUntil: "2027-06-13", cancellationTerms: "Free cancellation until 13 June. After that, the first night is charged." },
        },
      ],
      handler: async (a, c) => {
        const read = readOfferId(a.offerId);
        if ("quoteId" in read) throw new DomainError("OFFER_ALREADY_QUOTED", "That offer is already a quote. Reserve it as it is, or quote the offer it was made from again.", 422);
        return quoteOf(await ops.quoteStay(c.workspaceId, requestOf(read.offer, a)));
      },
    })
    .register({
      name: "reserve_lodging",
      title: "Reserve lodging",
      description: "Reserve an offer from search_lodging, get_lodging or get_lodging_quote for the signed-in user, paid with a saved payment method (the default unless paymentMethodId names another). Only call when the user explicitly asked to book. Returns the confirmed reservation.",
      schemaOrg: { action: "ReserveAction", object: "LodgingReservation" },
      effect: "commit",
      hints: WRITES,
      consequential: true,
      untrustedContent: false,
      requiresAuth: true,
      errors: [SIGN_IN_REQUIRED_CODE, ...OFFER_ERRORS, ...STAY_ERRORS, ...PRICE_ERRORS, ...QUOTE_ERRORS, ...CHARGE_ERRORS, NO_PAYMENT_METHOD_CODE, "PRICE_CHANGED", "TRY_AGAIN"],
      pages: [EVERY_PAGE],
      input: {
        offerId: z.string().min(1),
        guestName: z.string().max(120).optional().describe("Lead guest's full name if not the account holder."),
        extraIds: extraIdsShape(),
        promoCode: z.string().max(40).optional(),
        paymentMethodId: z.string().min(1).optional().describe("A saved method from list_payment_methods; left out, the default."),
      },
      output: { reservation: z.object(lodgingReservationShape()), confirmationNumber: z.string() },
      examples: [{ input: { offerId: EXAMPLE_OFFER }, output: { reservation: EXAMPLE_RESERVATION, confirmationNumber: "LS-48213" } }],
      handler: async (a, c) => {
        const read = readOfferId(a.offerId);
        if ("quoteId" in read && (a.extraIds?.length || a.promoCode !== undefined || a.guestName !== undefined)) {
          throw new DomainError("OFFER_ALREADY_QUOTED", "A quoted offer already fixes its extras, promo code and guest name. Leave them out, or get a new quote with them.", 422);
        }
        // An offer that was not quoted is priced now and reserved at that price: the same two steps, in one call.
        const quoteId = "quoteId" in read ? read.quoteId : (await ops.quoteStay(c.workspaceId, requestOf(read.offer, a))).quoteId;
        const booking = await ops.bookStay(c.workspaceId, quoteId, await paymentMethodFor(kit, c.workspaceId, a.paymentMethodId));
        return { reservation: reservationOf(booking), confirmationNumber: booking.id };
      },
    })
    .register({
      name: "list_reservations",
      title: "List my reservations",
      description: "List the signed-in user's stays, soonest first. Each item includes status, dates, price, whether it can still be cancelled or changed, and what cancelling today would give back, so cancel_reservation or update_reservation can be called directly.",
      schemaOrg: { action: null, object: "Reservation" },
      effect: "read",
      hints: READS,
      consequential: false,
      untrustedContent: false,
      requiresAuth: true,
      errors: [SIGN_IN_REQUIRED_CODE, "BAD_CURSOR"],
      pages: [EVERY_PAGE],
      input: {
        timeframe: z.enum(["upcoming", "past", "all"]).default("upcoming").describe("all includes cancelled ones."),
        reservationType: z.enum(["LodgingReservation"]).optional(),
        query: z.string().max(120).optional().describe("Filter by the place's name or city."),
        ...commonListShape(),
      },
      output: listedShape("reservations", lodgingReservationShape()),
      examples: [{ input: { timeframe: "upcoming" }, output: { reservations: [EXAMPLE_RESERVATION] } }],
      handler: async (a, c) => {
        const all = (await ops.listBookings(c.workspaceId, { status: a.timeframe, limit: 50 })).items;
        const query = a.query?.trim().toLowerCase();
        const matching = query ? all.filter((b) => `${b.stayName} ${b.city} ${b.neighbourhood}`.toLowerCase().includes(query) || query.includes(b.stayName.toLowerCase())) : all;
        return listed("reservations", paginate(matching.map(reservationOf), a));
      },
    })
    .register({
      name: "get_reservation",
      title: "Get reservation details",
      description: "Full details of one stay by its confirmation number: guest name, the price line by line, the cancellation policy, check-in instructions, whether it can be changed and what a change or a cancellation made today would cost.",
      schemaOrg: { action: null, object: "Reservation" },
      effect: "read",
      hints: READS,
      consequential: false,
      untrustedContent: false,
      requiresAuth: true,
      errors: [SIGN_IN_REQUIRED_CODE, "NOT_FOUND"],
      pages: [EVERY_PAGE],
      input: { reservationId: reservationId() },
      output: reservationDetailShape(),
      examples: [{ input: { reservationId: "LS-48213" }, output: { reservation: EXAMPLE_RESERVATION, underName: "Maren Okafor", cancellationPolicy: "Free cancellation until 13 June. After that, the first night is charged.", instructions: "Check-in from 15:00; check-out until 11:00. Give the confirmation number LS-48213 at the desk." } }],
      handler: async (a, c) => reservationDetailOf(await ops.getBooking(c.workspaceId, a.reservationId)),
    })
    .register({
      name: "get_reservation_quote",
      title: "Price a reservation change",
      description: "What changing a stay's dates or room would cost: the new total, the difference from what was paid, any change fee, and what would be charged or refunded. Use when the user asks what a change would cost, or wants to decide first. Nothing is changed.",
      schemaOrg: { action: null, object: "PriceSpecification" },
      nounRationale: "A quote is the price of changing a Reservation; the catalog's verb for a computed quote is get.",
      effect: "quote",
      hints: QUOTES,
      consequential: false,
      untrustedContent: false,
      requiresAuth: true,
      errors: [SIGN_IN_REQUIRED_CODE, "NOT_FOUND", "NOT_CHANGEABLE", "CHANGE_NOT_ALLOWED", "STAY_STARTED", "NO_CHANGE", ...STAY_ERRORS],
      pages: [EVERY_PAGE],
      input: { reservationId: reservationId(), checkinTime: date().optional(), checkoutTime: date().optional(), accommodationId: z.string().min(1).optional().describe("Another room type of the same place (get_lodging lists them).") },
      output: changeQuoteShape(),
      examples: [{ input: { reservationId: "LS-48213", checkoutTime: "2027-06-19" }, output: { reservationId: "LS-48213", accommodationName: "Cosy Double", checkinTime: "2027-06-16", checkoutTime: "2027-06-19", newTotalPrice: 504, currentTotalPrice: 336, changeFee: 0, priceDifference: { price: 168, priceCurrency: "USD" }, validUntil: "2027-03-01T10:15:00.000Z", cancellationTerms: "Free cancellation until 13 June. After that, the first night is charged." } }],
      handler: async (a, c) => changeQuoteOf(await ops.quoteBookingChange(c.workspaceId, a.reservationId, { checkIn: a.checkinTime, checkOut: a.checkoutTime, roomId: a.accommodationId })),
    })
    .register({
      name: "update_reservation",
      title: "Change reservation",
      description: "Change the dates or room of an existing stay (reservationId from list_reservations). Returns the updated reservation and the price difference charged to a saved payment method or refunded. Only call when the user asked to make the change.",
      schemaOrg: { action: "UpdateAction", object: "LodgingReservation" },
      effect: "change",
      hints: WRITES,
      consequential: true,
      untrustedContent: false,
      requiresAuth: true,
      errors: [SIGN_IN_REQUIRED_CODE, "NOT_FOUND", "NOT_CHANGEABLE", "CHANGE_NOT_ALLOWED", "STAY_STARTED", "NO_CHANGE", ...STAY_ERRORS, ...QUOTE_ERRORS, ...CHARGE_ERRORS, NO_PAYMENT_METHOD_CODE, "PAYMENT_REQUIRED", "TRY_AGAIN"],
      pages: [EVERY_PAGE],
      input: {
        reservationId: reservationId(),
        checkinTime: date().optional(),
        checkoutTime: date().optional(),
        accommodationId: z.string().min(1).optional().describe("Another room type of the same place."),
        paymentMethodId: z.string().min(1).optional().describe("Charged when the change costs more; left out, the default."),
      },
      output: { reservation: z.object(lodgingReservationShape()), priceDifference: z.object(priceSpecificationShape()).describe("Positive: charged. Negative: refunded."), changeFee: z.number() },
      examples: [{ input: { reservationId: "LS-48213", checkoutTime: "2027-06-19" }, output: { reservation: { ...EXAMPLE_RESERVATION, endTime: "2027-06-19T11:00", totalPrice: 504 }, priceDifference: { price: 168, priceCurrency: "USD" }, changeFee: 0 } }],
      handler: async (a, c) => {
        const quote = await ops.quoteBookingChange(c.workspaceId, a.reservationId, { checkIn: a.checkinTime, checkOut: a.checkoutTime, roomId: a.accommodationId });
        const booking = await ops.changeBooking(c.workspaceId, a.reservationId, quote.quoteId, quote.amountDue > 0 ? await paymentMethodFor(kit, c.workspaceId, a.paymentMethodId) : undefined);
        return { reservation: reservationOf(booking), priceDifference: priceOf(quote.amountDue), changeFee: quote.changeFee };
      },
    })
    .register({
      name: "cancel_reservation",
      title: "Cancel reservation",
      description: "Cancel a stay. Returns the new status, what is refunded and what is kept, decided by the reservation's cancellation terms on the day. A cancelled stay cannot be restored. Only call when the user asked to cancel.",
      schemaOrg: { action: "CancelAction", object: "Reservation" },
      effect: "undo",
      hints: UNDOES,
      consequential: true,
      untrustedContent: false,
      requiresAuth: true,
      errors: [SIGN_IN_REQUIRED_CODE, "NOT_FOUND", "ALREADY_CANCELLED", "STAY_STARTED", "TRY_AGAIN"],
      pages: [EVERY_PAGE],
      input: { reservationId: reservationId() },
      output: { reservationId: z.string(), reservationStatus: z.enum(["ReservationCancelled"]), refund: z.object(priceSpecificationShape()), penalty: z.object(priceSpecificationShape()).describe("What was kept.") },
      examples: [{ input: { reservationId: "LS-48213" }, output: { reservationId: "LS-48213", reservationStatus: "ReservationCancelled", refund: { price: 336, priceCurrency: "USD" }, penalty: { price: 0, priceCurrency: "USD" } } }],
      handler: async (a, c) => {
        // What cancelling gives back is the booking's terms today: read before it is cancelled, by the one who is signed in.
        const mine = (await writerOf(kit.callers)) === "" ? [] : (await ops.listBookings(c.workspaceId, { status: "all", limit: 50 })).items;
        const before = mine.find((b) => b.id.toLowerCase() === a.reservationId.trim().toLowerCase());
        const after = await ops.cancelBooking(c.workspaceId, a.reservationId);
        const refund = before?.cancellation.refundNow ?? 0;
        return { reservationId: after.id, reservationStatus: "ReservationCancelled" as const, refund: priceOf(refund), penalty: priceOf(before?.cancellation.keptNow ?? Math.round((after.total - refund) * 100) / 100) };
      },
    });
}
