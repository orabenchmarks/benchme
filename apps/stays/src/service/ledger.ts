import { about, quote, read, unrecorded, write, type LedgerRules } from "@benchme/site-kit";
import type { StaysService } from "./stays.js";

/** A booking's code as the rows hold it, however it was typed. */
const code = (id: string): string => id.trim().toUpperCase();

/**
 * What the stays ledger keeps of each method of the site's rules: the read of one stay or one booking, every quote
 * (a read whose action is `quote`: of the stay it priced, or of the booking a change was priced for), and the three
 * writes, made or refused. A booking names the quote it was made from, so a refused one still says what it was for.
 * Lists, searches and previews are not recorded.
 */
export const STAYS_LEDGER: LedgerRules<StaysService> = {
  cities: unrecorded,
  directory: unrecorded,
  offers: unrecorded,
  search: unrecorded,
  listReviews: unrecorded,
  preview: unrecorded,
  peekQuote: unrecorded,
  peekChange: unrecorded,
  listBookings: unrecorded,
  getStay: read("stay", ([stayId]) => stayId),
  quoteStay: quote("stay", ([, request]) => request.stayId),
  bookStay: write("booking", "create", (_args, booking) => booking?.id, about("quote", ([, quoteId]) => quoteId)),
  getBooking: read("booking", ([id]) => code(id)),
  quoteBookingChange: quote("booking", ([, bookingId]) => code(bookingId)),
  changeBooking: write("booking", "change", ([, bookingId]) => code(bookingId), about("quote", ([, , quoteId]) => quoteId)),
  cancelBooking: write("booking", "cancel", ([, bookingId]) => code(bookingId)),
};
