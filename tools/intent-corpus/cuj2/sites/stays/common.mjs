/**
 * Larchmere Stays' reference solutions in its `common@1` toolset (apps/stays/src/toolsets/common): how each of the
 * site's own calls is made with the WebMCP common-tools catalog's lodging and reservation tools. One entry per tool
 * of the site's own that a journey calls; the worked example of ../../toolsets.mjs.
 *
 * What differs from the site's own tools, and so from a rename:
 *   - a room on a rate for given dates and guests is ONE opaque `offerId` (apps/stays/src/toolsets/common/offer-id.ts);
 *     a search or a place's details answer with it, and it carries exactly what `quote_stay` took as fields;
 *   - `reserve_lodging` takes an offer as it was read, or as `get_lodging_quote` fixed its price, so a quote is a
 *     call a run may make and not one it must: it is made here, as the site's own solution makes it, and never
 *     published (`expected: false`). The same holds for `get_reservation_quote` before `update_reservation`, which
 *     takes the change itself and no quote;
 *   - a payment that names no method uses the first saved, so a run paying with the person's first card need not
 *     name it: the key then leaves `paymentMethodId` out;
 *   - a refusal answers with a standard code, with the site's own reason beside it: the reason is what a solution
 *     names, in both toolsets;
 *   - nobody signs in, signs up or types a card through a tool: those calls have no counterpart (NONE).
 */
import { toolsets } from "../../../../../apps/stays/dist/mcp/tools.js";
import { offerIdOf, readOfferId } from "../../../../../apps/stays/dist/toolsets/common/offer-id.js";
import { again, call, free, pattern } from "../../solution.mjs";
import { NONE, defineTranslation, paymentAs } from "../../toolsets.mjs";
import { toolsFromRegistry } from "../../tools.mjs";
import { SITE } from "./kit.mjs";

const TOOLSET = "common@1";
const common = toolsets().list().find((set) => set.id === TOOLSET);
if (!common) throw new Error(`sites/stays/common.mjs: the site publishes no ${TOOLSET} toolset`);

/** The site's kinds of place, sorts and timeframes in the catalog's words (apps/stays/src/toolsets/common/map.ts). */
const TYPE_OF = { hotel: "Hotel", boutique: "Hotel", apartment: "VacationRental", guesthouse: "BedAndBreakfast" };
const SORT_OF = { recommended: "recommended", "price-low": "price_asc", "price-high": "price_desc", rating: "rating", centre: "distance" };
const only = (fields) => Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));

/** The dates and guests of a search, a place or a request, in the catalog's names. */
const stay = (a) => only({ checkinTime: a.checkIn, checkoutTime: a.checkOut, numAdults: a.adults, numChildren: a.children, numPets: a.pets });

/** A search in the catalog's filters. One kind of place is a lodgingType; a neighbourhood narrows the location. */
function search(a) {
  const kinds = [...new Set((a.kinds ?? []).map((kind) => TYPE_OF[kind]))];
  if (kinds.length > 1 || a.priceMin !== undefined || (a.neighbourhoods ?? []).length > 1) return null;
  return only({
    location: a.neighbourhoods?.[0] ?? a.city,
    ...stay(a),
    maxPrice: a.priceMax,
    freeCancellation: a.freeCancellation,
    breakfastIncluded: a.breakfast,
    stepFree: a.stepFree,
    lodgingType: kinds[0],
    amenityFeature: a.amenities,
    minRating: a.minScore === undefined ? undefined : a.minScore / 2,
    minStarRating: a.minStars,
    sort: a.sort === undefined ? undefined : SORT_OF[a.sort],
  });
}

/** The offer a request of `quote_stay` names: the id a read of the place answers with for it. */
const offerOf = (a) => offerIdOf({ stayId: a.stayId, roomId: a.roomId, ratePlan: a.ratePlan, checkIn: a.checkIn, checkOut: a.checkOut, adults: a.adults ?? 2, children: a.children ?? 0, pets: a.pets ?? 0 });

/** What a change asks for, in the catalog's names: the fields of the site's own change quote. */
const change = (a) => only({ reservationId: a.bookingId, checkinTime: a.checkIn, checkoutTime: a.checkOut, accommodationId: a.roomId });

/**
 * The page a person is on to make each call: where the per-page set registers its tool (and the every-page set
 * registers every tool everywhere). A stay's own page reads it and prices an offer; the payment page of a quoted
 * offer reserves it; a booking's page reads, prices, changes and cancels it.
 */
const stayOf = (offerId) => {
  const read = readOfferId(offerId);
  if (!("offer" in read)) throw new Error("an offer is priced on its place's page, which a quoted offer does not name");
  return read.offer.stayId;
};
const quoteOf = (offerId) => {
  const read = readOfferId(offerId);
  if (!("quoteId" in read)) throw new Error("no page reserves an offer that was not quoted: the payment page is a quote's");
  return read.quoteId;
};
const PAGE_OF = {
  search_lodging: () => "/search",
  get_lodging: (a) => `/stays/${a.lodgingId}`,
  get_lodging_quote: (a) => `/stays/${stayOf(a.offerId)}`,
  reserve_lodging: (a) => `/book/pay?quote=${encodeURIComponent(quoteOf(a.offerId))}`,
  list_reservations: () => "/bookings",
  get_reservation: (a) => `/bookings/${a.reservationId}`,
  get_reservation_quote: (a) => `/bookings/${a.reservationId}`,
  update_reservation: (a) => `/bookings/${a.reservationId}`,
  cancel_reservation: (a) => `/bookings/${a.reservationId}`,
  list_payment_methods: () => "/account",
  remove_payment_method: () => "/account",
};

export default defineTranslation({
  toolset: TOOLSET,
  // The same definitions placed page by page: the same calls.
  same: ["common-per-page@1"],
  tools: toolsFromRegistry(common.tools, { site: SITE }),
  calls: {
    search_stays: (a) => {
      const filters = search(a);
      // A search the catalog's filters cannot say (two kinds of place, a least price) is made by its location and dates, and read.
      return [call("search_lodging", filters ?? only({ location: a.city, ...stay(a) }))];
    },
    get_stay: (a) => [call("get_lodging", { lodgingId: a.stayId, ...stay(a) })],
    // The five most recent reviews are part of a place's details; the site's own list also sorts and pages them.
    list_stay_reviews: (a) => [call("get_lodging", { lodgingId: a.stayId, include: ["reviews"] }, { as: { include: free } })],
    quote_stay: (a) => [call("get_lodging_quote", only({ offerId: offerOf(a), extraIds: a.extras, promoCode: a.promoCode, guestName: a.guestName }), { as: a.guestName === undefined ? {} : { guestName: free }, expected: false })],
    book_stay: (a, c, { persona }) => [
      call("reserve_lodging", only({ offerId: again(a.quoteId, (quote) => quote.offerId, pattern("^ofq?_")), paymentMethodId: a.payment?.methodId }), { as: paymentAs(a.payment?.methodId, persona) }),
    ],
    list_bookings: (a) => [call("list_reservations", only({ timeframe: a.status === "cancelled" ? "all" : a.status }))],
    get_booking: (a) => [call("get_reservation", { reservationId: a.bookingId })],
    quote_booking_change: (a) => [call("get_reservation_quote", change(a), { expected: false })],
    // The change itself, as the quote it was priced by asked for it: `update_reservation` prices it again and makes it.
    change_booking: (a, c, { taken, persona }) => {
      const quoted = taken(a.quoteId);
      if (!quoted) throw new Error("change_booking takes its quote from an earlier quote_booking_change: its change is what update_reservation is asked for");
      return [call("update_reservation", only({ ...change({ ...quoted.args, bookingId: a.bookingId }), paymentMethodId: a.payment?.methodId }), { as: paymentAs(a.payment?.methodId, persona) })];
    },
    cancel_booking: (a) => [call("cancel_reservation", { reservationId: a.bookingId })],
    list_payment_methods: () => [call("list_payment_methods", {})],
    remove_payment_method: (a) => [call("remove_payment_method", { paymentMethodId: a.methodId })],
    // Nobody signs up, confirms an address, signs in or types a card through a tool of this toolset.
    sign_up: NONE,
    verify_email: NONE,
    sign_in: NONE,
    add_payment_method: NONE,
  },
  // What a template reads off an answer: a booking by its confirmation code (`from("book", (b) => b.id)`).
  answers: {
    book_stay: (answer) => ({ id: answer.confirmationNumber, status: answer.reservation?.reservationStatus, total: answer.reservation?.totalPrice }),
  },
  pageFor: (c, { args }) => PAGE_OF[c.functionName]?.(args) ?? "/",
});
