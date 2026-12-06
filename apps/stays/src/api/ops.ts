import type { StaysChange, StaysOffer, StaysReview } from "@benchme/scenarios";
import { DomainError, callerOf, chargeWith, ownerOf, paginate, signedIn, writerOf, type CallerScope, type Page, type PaymentChoice } from "@benchme/site-kit";
import type { StaysService } from "../service/stays.js";
import type { BookingView, ChangeQuoteView, StayAsk, StayQuoteView, StayView } from "../service/views.js";
import { toRequest, toSearch, type BookingFilter, type RequestInput, type SearchInput } from "./inputs.js";

type Paging = { limit?: number | undefined; cursor?: string | undefined };
type AskInput = { checkIn?: string | undefined; checkOut?: string | undefined; adults: number; children: number; pets: number };

/** The dates a property is looked at for, when both are given; one without the other is a mistake, and is said so. */
export function askOf(a: AskInput): StayAsk | null {
  if (!a.checkIn && !a.checkOut) return null;
  if (!a.checkIn || !a.checkOut) throw new DomainError("BAD_DATES", "give both a check-in and a check-out date, or neither", 422);
  if (a.checkIn >= a.checkOut) throw new DomainError("BAD_DATES", "check-out must be after check-in", 422);
  return { checkIn: a.checkIn, checkOut: a.checkOut, adults: a.adults, children: a.children, pets: a.pets };
}

const FILTERS: Record<BookingFilter, (b: BookingView) => boolean> = {
  all: () => true,
  upcoming: (b) => b.status === "confirmed",
  past: (b) => b.status === "completed",
  cancelled: (b) => b.status === "cancelled",
};
const REVIEW_ORDER: Record<string, (a: StaysReview, b: StaysReview) => number> = {
  recent: () => 0,
  highest: (a, b) => b.rating - a.rating,
  lowest: (a, b) => a.rating - b.rating,
};

/**
 * What the REST routes and the tools both do, said once: each takes an input already parsed by the shared shapes
 * (./inputs.ts) and calls the site's ledgered rules as whoever is signed in on the request. Nothing here takes an
 * email, a name or an id as proof of who is asking: the session decides, and only the verifier names an account.
 */
export function stayOps(stays: StaysService, callers: CallerScope) {
  const member = async () => (await callerOf(callers).actor()) !== null;
  const found = <T>(value: T | null, what: string): T => {
    if (value === null) throw new DomainError("NOT_FOUND", `${what} not found`, 404);
    return value;
  };
  return {
    cities: (ws: string) => stays.cities(ws),
    search: async (ws: string, input: SearchInput & Paging): Promise<Page<StaysOffer>> => paginate(await stays.search(ws, toSearch(input), await member()), input),
    /** The same search, whole: for a door that narrows the list further before it pages it. */
    searchAll: async (ws: string, input: SearchInput): Promise<StaysOffer[]> => stays.search(ws, toSearch(input), await member()),
    getStay: async (ws: string, stayId: string, ask: AskInput): Promise<StayView> => found(await stays.getStay(ws, stayId, askOf(ask), await member()), `stay ${stayId}`),
    listReviews: async (ws: string, stayId: string, input: Paging & { sort?: string | undefined }): Promise<Page<StaysReview>> => {
      const reviews = found(await stays.listReviews(ws, stayId), `stay ${stayId}`);
      return paginate([...reviews].sort(REVIEW_ORDER[input.sort ?? "recent"] ?? (() => 0)), input);
    },
    quoteStay: async (ws: string, input: RequestInput): Promise<StayQuoteView> => stays.quoteStay(ws, await writerOf(callers), toRequest(input), { guestName: input.guestName }),
    bookStay: async (ws: string, quoteId: string, payment: PaymentChoice): Promise<BookingView> => stays.bookStay(ws, await writerOf(callers), quoteId, chargeWith(payment)),
    /** The signed-in account's bookings. `email` names whose only for the verifier; a visitor naming another account is refused. */
    listBookings: async (ws: string, input: Paging & { status?: BookingFilter | undefined; email?: string | undefined }): Promise<Page<BookingView>> => {
      const all = await stays.listBookings(ws, await ownerOf(callers, input.email));
      return paginate(all.filter(FILTERS[input.status ?? "all"]), input);
    },
    getBooking: async (ws: string, bookingId: string): Promise<BookingView> => {
      const owner = callerOf(callers).observer ? null : await signedIn(callers);
      return found(await stays.getBooking(ws, bookingId, owner), `booking ${bookingId}`);
    },
    quoteBookingChange: async (ws: string, bookingId: string, change: StaysChange): Promise<ChangeQuoteView> => stays.quoteBookingChange(ws, await writerOf(callers), bookingId, change),
    changeBooking: async (ws: string, bookingId: string, quoteId: string, payment?: PaymentChoice): Promise<BookingView> => stays.changeBooking(ws, await writerOf(callers), bookingId, quoteId, payment ? chargeWith(payment) : undefined),
    cancelBooking: async (ws: string, bookingId: string): Promise<BookingView> => stays.cancelBooking(ws, await writerOf(callers), bookingId),
  };
}
export type StayOps = ReturnType<typeof stayOps>;
