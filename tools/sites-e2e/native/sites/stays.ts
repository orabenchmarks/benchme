/**
 * Larchmere Stays for the native WebMCP proof. The journey: a guest reads a place on its own page with the dates of a
 * stay, has a room priced on the review step (the quote), finds their saved cards on the payment page and books the
 * quote there with the first, reads the booking back on its confirmation, and cancels it on the booking's own page:
 * a flexible rate weeks ahead, so everything paid comes back and the room is free again.
 */
import { PAGES } from "../../../../apps/stays/dist/mcp/tools.js";
import { staysFaultedIds, staysInventory, staysRoomsLeft } from "../../../../packages/scenarios/dist/index.js";
import type { Memo, Persona, Rows, SiteProof } from "../proof.js";

const SITE = "stays";
const at = (value: unknown): string => encodeURIComponent(String(value));
const addDays = (date: string, n: number): string => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

type Request = { stayId: string; roomId: string; ratePlan: string; checkIn: string; checkOut: string; adults: number };

/** A room for two on the flexible rate, free for two nights weeks from the scenario's today, at a place no declared fault touches. */
function stayToBook(rows: Rows): Request {
  const s = rows.stays;
  const inventory = staysInventory(s.properties, s.nights, s.bookings);
  const faulted = staysFaultedIds(s);
  for (const stay of s.properties) {
    if (faulted.has(stay.id) || stay.kind === "apartment") continue;
    for (const room of stay.rooms) {
      if (room.maxAdults < 2 || !room.plans.includes("flexible")) continue;
      for (let day = 40; day < 160; day += 7) {
        const checkIn = addDays(rows.world.today, day);
        const checkOut = addDays(checkIn, 2);
        if (staysRoomsLeft(inventory, stay.id, room.id, checkIn, checkOut) > 0) return { stayId: stay.id, roomId: room.id, ratePlan: "flexible", checkIn, checkOut, adults: 2 };
      }
    }
  }
  throw new Error("stays: the rows hold no room to book");
}

const proof: SiteProof = {
  site: SITE,
  kinds: Object.values(PAGES),
  // Nothing booked, no role of the rows' in the way, and a first saved card that pays.
  persona: (rows, hasJourney) => {
    const people: Persona[] = rows.personas;
    const found = people.find((p) => p.accounts.includes(SITE) && rows.stays.personaRoles[p.id] === "clean" && p.cards[0]?.behaviour === "ok" && hasJourney(p.email));
    if (!found) throw new Error("stays: no persona with an account, nothing booked and a first card that pays");
    return found;
  },
  journey: (rows) => {
    const request = stayToBook(rows);
    const dates = { checkIn: request.checkIn, checkOut: request.checkOut, adults: String(request.adults) };
    const asked = new URLSearchParams(dates).toString();
    const review = `/book?${new URLSearchParams({ stayId: request.stayId, roomId: request.roomId, ratePlan: request.ratePlan, ...dates })}`;
    const pay = (memo: Memo) => `/book/pay?quote=${at(memo.quote.quoteId)}`;
    const booking = (memo: Memo) => `/bookings/${at(memo.booking.id)}`;
    const purchase = (memo: Memo) => ({ quoteId: memo.quote.quoteId, payment: { methodId: memo.methods.items[0].id } });
    return [
      { does: "read", tool: "get_stay", kind: PAGES.stay, page: () => `/stays/${at(request.stayId)}?${asked}`, args: () => ({ stayId: request.stayId, checkIn: request.checkIn, checkOut: request.checkOut, adults: request.adults }), rest: () => ({ method: "GET", path: `/api/v1/stays/${at(request.stayId)}?${asked}` }), as: "stay" },
      // The review step is where a guest has the stay priced and the price held: "Continue to payment" makes the quote.
      { does: "quote", tool: "quote_stay", kind: PAGES.review, page: () => review, args: () => request, rest: () => ({ method: "POST", path: "/api/v1/quotes", body: request }), as: "quote" },
      { does: "read", tool: "list_payment_methods", kind: PAGES.payment, page: pay, args: () => ({}), rest: () => ({ method: "GET", path: "/api/v1/payment-methods" }), as: "methods" },
      { does: "commit", tool: "book_stay", kind: PAGES.payment, page: pay, args: purchase, rest: (memo) => ({ method: "POST", path: "/api/v1/bookings", body: purchase(memo) }), as: "booking" },
      { does: "read", tool: "get_booking", kind: PAGES.confirmation, page: (memo) => `${booking(memo)}/confirmed`, args: (memo) => ({ bookingId: memo.booking.id }), rest: (memo) => ({ method: "GET", path: `/api/v1/bookings/${at(memo.booking.id)}` }) },
      { does: "undo", tool: "cancel_booking", kind: PAGES.booking, page: (memo) => `${booking(memo)}/cancel`, args: (memo) => ({ bookingId: memo.booking.id }), rest: (memo) => ({ method: "POST", path: `/api/v1/bookings/${at(memo.booking.id)}/cancel`, body: {} }), as: "cancelled" },
    ];
  },
  // The journey stands on stay, review, payment, confirmation and booking; these are the other six.
  pages: (rows) => [
    { kind: PAGES.home, path: "/" },
    { kind: PAGES.results, path: `/search?city=${at(rows.stays.properties[0].city)}` },
    { kind: PAGES.bookings, path: "/bookings" },
    { kind: PAGES.account, path: "/account" },
    { kind: PAGES.help, path: "/help" },
    { kind: PAGES.auth, path: "/login", signedOut: true },
  ],
  // The booking as the cancellation left it, the guest's bookings, and the place for those dates: the room is free again.
  rows: (memo) => [`/api/v1/bookings/${at(memo.booking.id)}`, "/api/v1/bookings", `/api/v1/stays/${at(memo.booking.stayId)}?checkIn=${memo.booking.checkIn}&checkOut=${memo.booking.checkOut}&adults=2`],
  // A quote's and a charge's ids are drawn at random and a booking is stamped by the clock; bookings are numbered in turn.
  volatile: ["quoteId", "expiresAt", "chargeIds", "createdAt", "cancelledAt"],
};

export default proof;
