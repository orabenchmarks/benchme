/**
 * Larchmere Stays' `common@1` toolset for the toolset proof. The journey: a guest searches a city with the dates of a
 * stay and takes the offer of a place the rows keep free, has it priced exactly (the quote), reserves that price with
 * their default saved card, finds the reservation in their list, and cancels it: a flexible rate weeks ahead, so
 * everything paid comes back.
 */
import { PAGES } from "../../../apps/stays/dist/mcp/tools.js";
import { staysFaultedIds, staysInventory, staysRoomsLeft } from "../../../packages/scenarios/dist/index.js";
import type { Memo, Persona, Rows, ToolsetProof } from "./proof.js";

const SITE = "stays";
const at = (value: unknown): string => encodeURIComponent(String(value));
const addDays = (date: string, n: number): string => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

type Request = { stayId: string; roomId: string; ratePlan: string; checkIn: string; checkOut: string; adults: number; city: string; name: string };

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
        if (staysRoomsLeft(inventory, stay.id, room.id, checkIn, checkOut) > 0) return { stayId: stay.id, roomId: room.id, ratePlan: "flexible", checkIn, checkOut, adults: 2, city: stay.city, name: stay.name };
      }
    }
  }
  throw new Error("stays: the rows hold no room to book");
}

const proof: ToolsetProof = {
  site: SITE,
  toolset: "common@1",
  // What the site's own set calls these, and what it does through a tool that this set leaves to the pages.
  absent: ["search_stays", "get_stay", "quote_stay", "book_stay", "cancel_booking", "sign_in", "sign_up", "verify_email", "add_payment_method", "whoami"],
  persona: (rows, hasJourney) => {
    const people: Persona[] = rows.personas;
    const found = people.find((p) => p.accounts.includes(SITE) && rows.stays.personaRoles[p.id] === "clean" && p.cards[0]?.behaviour === "ok" && hasJourney(p.email));
    if (!found) throw new Error("stays: no persona with an account, nothing booked and a first card that pays");
    return found;
  },
  pages: (rows) => [
    { kind: PAGES.home, path: "/" },
    { kind: PAGES.results, path: `/search?city=${at(rows.stays.properties[0].city)}` },
    { kind: PAGES.stay, path: `/stays/${at(rows.stays.properties[0].id)}` },
    { kind: PAGES.bookings, path: "/bookings" },
    { kind: PAGES.account, path: "/account" },
    { kind: PAGES.help, path: "/help" },
  ],
  journey: async (call, rows) => {
    const want = stayToBook(rows);
    // The place's own name narrows the search to it: a person names a place the way they would say it.
    const found = await call(`/search?city=${at(want.city)}`, "search_lodging", { location: `${want.name}, ${want.city}`, checkinTime: want.checkIn, checkoutTime: want.checkOut, numAdults: want.adults });
    const place = (found.items as Memo[]).find((item) => item.lodgingId === want.stayId);
    if (!place) throw new Error(`search_lodging did not find ${want.stayId}: ${JSON.stringify(found).slice(0, 300)}`);
    // Every offer of the place for the dates, to take the room and rate the REST journey books.
    const detail = await call(`/stays/${at(want.stayId)}`, "get_lodging", { lodgingId: want.stayId, checkinTime: want.checkIn, checkoutTime: want.checkOut, numAdults: want.adults, include: ["offers"] });
    const offer = (detail.lodging.offers as Memo[]).find((o) => o.accommodationId === want.roomId && o.refundable === true && o.breakfastIncluded === false);
    if (!offer) throw new Error(`get_lodging has no flexible offer of ${want.roomId}: ${JSON.stringify(detail.lodging.offers).slice(0, 400)}`);
    const quote = await call(`/stays/${at(want.stayId)}`, "get_lodging_quote", { offerId: offer.offerId });
    const reserved = await call(`/stays/${at(want.stayId)}`, "reserve_lodging", { offerId: quote.offerId });
    const listed = await call("/bookings", "list_reservations", { timeframe: "upcoming" });
    const cancelled = await call("/bookings", "cancel_reservation", { reservationId: reserved.confirmationNumber });
    return { want, offer, quote, reserved, listed, cancelled, bookingId: reserved.confirmationNumber as string };
  },
  rest: async (call, rows) => {
    const want = stayToBook(rows);
    // The same read of the place the tools' journey makes, so the two ledgers count the same.
    await call("GET", `/api/v1/stays/${at(want.stayId)}?checkIn=${want.checkIn}&checkOut=${want.checkOut}&adults=${want.adults}`);
    const quote = await call("POST", "/api/v1/quotes", { stayId: want.stayId, roomId: want.roomId, ratePlan: want.ratePlan, checkIn: want.checkIn, checkOut: want.checkOut, adults: want.adults });
    const methods = await call("GET", "/api/v1/payment-methods");
    const booking = await call("POST", "/api/v1/bookings", { quoteId: quote.quoteId, payment: { methodId: methods.items[0].id } });
    const cancelled = await call("POST", `/api/v1/bookings/${at(booking.id)}/cancel`, {});
    return { want, quote, booking, cancelled, bookingId: booking.id as string };
  },
  rows: (memo) => [`/api/v1/bookings/${at(memo.bookingId)}`, "/api/v1/bookings", `/api/v1/stays/${at(memo.want.stayId)}?checkIn=${memo.want.checkIn}&checkOut=${memo.want.checkOut}&adults=2`],
  volatile: ["quoteId", "expiresAt", "chargeIds", "createdAt", "cancelledAt"],
};

export default proof;
