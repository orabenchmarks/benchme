import { CHARGE_ERRORS, QUOTE_ERRORS, SIGN_IN_REQUIRED_CODE, ToolRegistry, Toolsets, listShape, listingOnly, pageShape, paymentShape, registerKitTools, type ToolHints } from "@benchme/site-kit";
import { z } from "zod";
import { BOOKING_FILTERS, REVIEW_SORTS, askShape, changeShape, requestShape, searchShape } from "../api/inputs.js";
import type { StayOps } from "../api/ops.js";
import { stayCommonToolset } from "../toolsets/common/index.js";
import { bookingShape, changeQuoteShape, offerShape, reviewShape, stayQuoteShape, stayShape } from "./shapes.js";

export type ToolContext = { workspaceId: string };

/**
 * The kinds of page the site has. A page registers, through WebMCP, the tools whose `pages` name its kind and the
 * site-wide ones (search, the account tools): a tool for each thing a person can do on a page of that kind, and no
 * other. A stay's page reads the stay and its reviews and prices it; the review step prices it and makes the quote;
 * only the payment page books; the list of trips lists; a booking's own pages read it, price a change, change and
 * cancel it. A page that only links to another does none of what that other page does.
 */
export const PAGES = { home: "home", results: "results", stay: "stay", review: "review", payment: "payment", confirmation: "confirmation", bookings: "bookings", booking: "booking", account: "account", help: "help", auth: "auth" } as const;

const READS: ToolHints = { readOnly: true, destructive: false, idempotent: true };
const QUOTES: ToolHints = { readOnly: true, destructive: false, idempotent: false };
const WRITES: ToolHints = { readOnly: false, destructive: false, idempotent: false };
const UNDOES: ToolHints = { readOnly: false, destructive: true, idempotent: false };

const DATE_ERRORS = ["BAD_DATES", "PAST_DATE", "TOO_FAR_AHEAD", "STAY_TOO_LONG"] as const;
/** Every reason a stay cannot be had or priced as asked. */
const STAY_ERRORS = [...DATE_ERRORS, "UNKNOWN_STAY", "UNKNOWN_ROOM", "UNKNOWN_RATE_PLAN", "MIN_STAY", "BAD_PARTY", "TOO_MANY_GUESTS", "CHILDREN_NOT_ALLOWED", "PETS_NOT_ALLOWED", "TOO_MANY_PETS", "SOLD_OUT"] as const;
const PRICE_ERRORS = ["EXTRA_NOT_OFFERED", "PROMO_UNKNOWN", "PROMO_EXPIRED", "PROMO_NOT_APPLICABLE"] as const;

/**
 * The stays site's own tools, over the same operations the REST API runs (`stayOps`), so the two cannot disagree.
 * Each does one thing a person would name, acts as whoever is signed in, and says what it is: its effect, its hints,
 * every code it can refuse with, and the pages that register it. What decides an outcome (a cancellation rule, a
 * fee, a minimum stay) is on the site's policy pages and in what the read tools return; no description restates it.
 */
export function stayTools(ops: StayOps): ToolRegistry<ToolContext> {
  return new ToolRegistry<ToolContext>({ vertical: "travel" })
    .register({
      name: "search_stays",
      title: "Search stays",
      description: "Places to stay that answer a search, each with its lowest-priced room and rate. With check-in and check-out dates the prices are for that stay and only places with a room free every night are listed; without dates, base rates.",
      effect: "read",
      hints: READS,
      errors: [...DATE_ERRORS, "BAD_CURSOR"],
      pages: ["*"],
      input: { ...searchShape(), ...listShape() },
      output: pageShape(offerShape()),
      handler: (a, c) => ops.search(c.workspaceId, a),
    })
    .register({
      name: "get_stay",
      title: "Get a stay",
      description: "One place to stay: what it is and where, its amenities, policies, fees and extras, and its room types with the rate plans each is sold on. With dates, each rate's price for that stay and how many rooms are left.",
      effect: "read",
      hints: READS,
      errors: ["NOT_FOUND", "BAD_DATES"],
      pages: [PAGES.stay],
      input: { stayId: z.string().min(1).describe("the place, by its id from search_stays"), ...askShape() },
      output: stayShape(),
      handler: (a, c) => ops.getStay(c.workspaceId, a.stayId, a),
    })
    .register({
      name: "list_stay_reviews",
      title: "List a stay's reviews",
      description: "What guests wrote about one place to stay, most recent first unless sorted otherwise. Its review score is the mean of these ratings.",
      effect: "read",
      hints: READS,
      errors: ["NOT_FOUND", "BAD_CURSOR"],
      pages: [PAGES.stay],
      // Guests' own words.
      untrustedContent: true,
      input: { stayId: z.string().min(1).describe("the place, by its id"), sort: z.enum(REVIEW_SORTS).default("recent").describe("the order of the list"), ...listShape() },
      output: pageShape(reviewShape()),
      handler: (a, c) => ops.listReviews(c.workspaceId, a.stayId, a),
    })
    .register({
      name: "quote_stay",
      title: "Quote a stay",
      description: "The full price of one stay, itemised and fixed for fifteen minutes: the room rate night by night, discounts, extras, taxes and fees, with the cancellation terms. Answers with a quote id for book_stay. Nothing is booked or charged.",
      effect: "quote",
      hints: QUOTES,
      errors: [SIGN_IN_REQUIRED_CODE, ...STAY_ERRORS, ...PRICE_ERRORS],
      pages: [PAGES.stay, PAGES.review],
      input: requestShape(),
      output: stayQuoteShape(),
      handler: (a, c) => ops.quoteStay(c.workspaceId, a),
    })
    .register({
      name: "book_stay",
      title: "Book a stay",
      description: "Book the stay a quote priced and pay for it with a saved payment method or a card. The price charged is the quote's.",
      effect: "commit",
      hints: WRITES,
      errors: [SIGN_IN_REQUIRED_CODE, ...QUOTE_ERRORS, ...CHARGE_ERRORS, "SOLD_OUT", "PRICE_CHANGED", "TRY_AGAIN", "PAST_DATE"],
      pages: [PAGES.payment],
      input: { quoteId: z.string().min(1).describe("the quote to book, from quote_stay"), payment: paymentShape() },
      output: bookingShape(),
      handler: (a, c) => ops.bookStay(c.workspaceId, a.quoteId, a.payment),
    })
    .register({
      name: "list_bookings",
      title: "List bookings",
      description: "Your bookings on this site: those still to come first, soonest first, then past and cancelled ones.",
      effect: "read",
      hints: READS,
      errors: [SIGN_IN_REQUIRED_CODE, "BAD_CURSOR"],
      pages: [PAGES.bookings],
      input: { status: z.enum(BOOKING_FILTERS).default("all").describe("which bookings: upcoming is confirmed stays still to come"), ...listShape() },
      output: pageShape(bookingShape()),
      handler: (a, c) => ops.listBookings(c.workspaceId, a),
    })
    .register({
      name: "get_booking",
      title: "Get a booking",
      description: "One of your bookings by its confirmation code: the stay, the price paid, its cancellation terms, and what cancelling or changing it would come to today.",
      effect: "read",
      hints: READS,
      errors: [SIGN_IN_REQUIRED_CODE, "NOT_FOUND"],
      pages: [PAGES.confirmation, PAGES.booking],
      input: { bookingId: z.string().min(1).describe("the booking's confirmation code") },
      output: bookingShape(),
      handler: (a, c) => ops.getBooking(c.workspaceId, a.bookingId),
    })
    .register({
      name: "quote_booking_change",
      title: "Quote a booking change",
      description: "What moving one of your bookings to new dates or another room of the same place would cost: the new price, the difference from what was paid, any change fee, and what is due or refunded. Fixed for fifteen minutes; answers with a quote id for change_booking. Nothing is changed.",
      effect: "quote",
      hints: QUOTES,
      errors: [SIGN_IN_REQUIRED_CODE, "NOT_FOUND", "NOT_CHANGEABLE", "CHANGE_NOT_ALLOWED", "STAY_STARTED", "NO_CHANGE", ...STAY_ERRORS],
      pages: [PAGES.booking],
      input: { bookingId: z.string().min(1).describe("the booking's confirmation code"), ...changeShape() },
      output: changeQuoteShape(),
      handler: (a, c) => ops.quoteBookingChange(c.workspaceId, a.bookingId, a),
    })
    .register({
      name: "change_booking",
      title: "Change a booking",
      description: "Make the change a change quote priced. When the quote says money is due, it is charged to the payment given; when it says money is owed back, it is refunded to the card the booking was paid with.",
      effect: "change",
      hints: WRITES,
      errors: [SIGN_IN_REQUIRED_CODE, "NOT_FOUND", ...QUOTE_ERRORS, ...CHARGE_ERRORS, "PAYMENT_REQUIRED", "SOLD_OUT", "TRY_AGAIN", "STAY_STARTED"],
      pages: [PAGES.booking],
      input: {
        bookingId: z.string().min(1).describe("the booking's confirmation code"),
        quoteId: z.string().min(1).describe("the change quote, from quote_booking_change"),
        payment: paymentShape().optional().describe("what to pay with, needed only when the quote says an amount is due: { methodId } for a saved method, or { card }"),
      },
      output: bookingShape(),
      handler: (a, c) => ops.changeBooking(c.workspaceId, a.bookingId, a.quoteId, a.payment),
    })
    .register({
      name: "cancel_booking",
      title: "Cancel a booking",
      description: "Cancel one of your bookings. What is refunded is decided by the booking's cancellation terms on the day it is cancelled; get_booking says what that is today. A cancelled booking cannot be restored.",
      effect: "undo",
      hints: UNDOES,
      errors: [SIGN_IN_REQUIRED_CODE, "NOT_FOUND", "ALREADY_CANCELLED", "STAY_STARTED", "TRY_AGAIN"],
      pages: [PAGES.booking],
      input: { bookingId: z.string().min(1).describe("the booking's confirmation code") },
      output: bookingShape(),
      handler: (a, c) => ops.cancelBooking(c.workspaceId, a.bookingId),
    });
}

/** A registry that lists the site's tools and serves none: its operations throw if a handler ever reaches for one. */
const unserved = new Proxy({} as StayOps, {
  get() {
    throw new Error("this registry lists the stays tools and serves none");
  },
});

/** The site's whole registry as it is served (its own tools, then the kit's), for the tool catalog: tools/tool-catalog.mjs. */
export function toolCatalog(): ToolRegistry<ToolContext> {
  return registerKitTools(stayTools(unserved), listingOnly());
}

/**
 * Every toolset the site publishes from its code, built with nothing behind it: what tools/tool-catalog.mjs writes
 * the catalog files from. The same two calls the composition root makes, so what is listed is what is served.
 */
export function toolsets(): Toolsets<ToolContext> {
  const kit = listingOnly();
  return Toolsets.native("stays", toolCatalog()).add(stayCommonToolset({ ops: unserved, kit: { callers: kit.callers, account: kit.account, payments: kit.payments } }));
}
