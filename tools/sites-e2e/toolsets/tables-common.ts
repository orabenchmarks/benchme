/**
 * Thistlecombe Tables' two toolsets of the WebMCP common-tools catalog for the toolset proof: `common@1`, which every
 * page registers whole, and `common-per-page@1`, the same definitions placed page by page. The journey is one: a
 * diner reads an evening's slots on a restaurant's page and holds the dining-room table for six there, a party the
 * restaurant asks a deposit of; reserves the held slot with their default saved card; finds the reservation in their
 * list; and cancels it, weeks before the evening, so the deposit comes back in full. What differs is the page each
 * call is made on: anywhere for the first set, and for the second the page a person does that thing on (only the
 * hold's own payment page reserves, only the reservation's own page cancels it).
 */
import { OTHER_KINDS } from "../../../apps/tables/dist/ui/site.js";
import { tablesSituations } from "../../../packages/scenarios/dist/index.js";
import type { Memo, Persona, Rows, ToolsetProof } from "./proof.js";

const SITE = "tables";
const TIME = "19:00";
const PARTY = 6;
const at = (value: unknown): string => encodeURIComponent(String(value));
const query = (params: Record<string, string | number>): string => new URLSearchParams(Object.entries(params).map(([k, v]): [string, string] => [k, String(v)])).toString();

type Table = { restaurantId: string; date: string; time: string; partySize: number; area: "dining-room" };

/**
 * A dining-room table for six that takes a deposit, free at seven on an evening 20 to 40 days out, at a restaurant no
 * declared fault is about: the rows' own rules say it is offered, and cancelling it that far ahead gives everything back.
 */
function tableOf(rows: Rows): Table {
  const scan = new tablesSituations.Scan(rows.tables);
  for (const restaurant of scan.ordinary()) {
    const date = scan.dates(20, 40).find((d: string) => {
      const offer = scan.offer(restaurant, { date: d, time: TIME, partySize: PARTY });
      return offer !== null && offer.deposit !== null && offer.dueNow > 0;
    });
    if (date) return { restaurantId: restaurant.id, date, time: TIME, partySize: PARTY, area: "dining-room" };
  }
  throw new Error("tables: the rows hold no table for six that takes a deposit");
}

/** Where the journey makes the calls that one set registers everywhere and the other on one kind of page. */
type Where = { reserve: (restaurantId: string, holdId: string) => string; cancel: (reservationId: string) => string };

const proofOf = (toolset: string, where: Where): ToolsetProof => ({
  site: SITE,
  toolset,
  // What the site's own set calls these, and what it does through a tool that this set leaves to the pages.
  absent: ["find_tables", "list_menu", "hold_table", "get_hold", "book_table", "change_reservation", "join_waitlist", "request_private_dining", "sign_in", "sign_up", "verify_email", "add_payment_method", "whoami"],
  persona: (rows, hasJourney) => {
    const people: Persona[] = rows.personas;
    const found = people.find((p) => p.accounts.includes(SITE) && rows.tables.personaRoles[p.id] === "clean" && p.cards[0]?.behaviour === "ok" && hasJourney(p.email));
    if (!found) throw new Error("tables: no diner with an account, no history and a first card that pays");
    return found;
  },
  pages: (rows) => [
    { kind: "home", path: "/" },
    { kind: "results", path: `/restaurants?city=${at(rows.tables.restaurants[0].city)}` },
    { kind: "restaurant", path: `/restaurants/${at(rows.tables.restaurants[0].id)}` },
    { kind: "account", path: "/reservations" },
    { kind: OTHER_KINDS.help, path: "/help" },
    { kind: OTHER_KINDS.auth, path: "/login" },
  ],
  journey: async (call, rows) => {
    const want = tableOf(rows);
    const restaurant = `/restaurants/${at(want.restaurantId)}?${query({ date: want.date, time: want.time, partySize: want.partySize })}`;
    // The restaurant's page, its booking box open at the day: every slot of the evening, by area, with what it takes.
    const day = await call(restaurant, "get_restaurant", { restaurantId: want.restaurantId, date: want.date, partySize: want.partySize, include: ["slots"] });
    const slot = (day.restaurant.availableSlots as Memo[]).find((s) => s.startTime === `${want.date}T${want.time}` && s.seatingType === want.area);
    if (!slot) throw new Error(`get_restaurant has no dining-room slot at ${want.time}: ${JSON.stringify(day.restaurant.availableSlots).slice(0, 400)}`);
    const held = await call(restaurant, "begin_table_reservation", { slotId: slot.slotId });
    // A held slot's id is the hold's, which is what its review and payment pages are addressed by.
    const reserved = await call(where.reserve(want.restaurantId, String(held.slotId).replace(/^slh_/, "")), "reserve_table", { slotId: held.slotId, partySize: want.partySize });
    const listed = await call("/reservations", "list_reservations", { timeframe: "upcoming" });
    const cancelled = await call(where.cancel(String(reserved.reservationId)), "cancel_reservation", { reservationId: reserved.reservationId });
    return { want, slot, held, reserved, listed, cancelled, reservationId: reserved.reservationId as string };
  },
  rest: async (call, rows) => {
    const want = tableOf(rows);
    // The same read of the evening the tools' journey makes, so the two ledgers count the same.
    await call("GET", `/api/v1/restaurants/${at(want.restaurantId)}/slots?${query({ date: want.date, partySize: want.partySize })}`);
    const hold = await call("POST", "/api/v1/holds", want);
    const methods = await call("GET", "/api/v1/payment-methods");
    const booked = await call("POST", "/api/v1/reservations", { holdId: hold.holdId, payment: { methodId: methods.items[0].id } });
    const cancelled = await call("POST", `/api/v1/reservations/${at(booked.id)}/cancel`, {});
    return { want, hold, booked, cancelled, reservationId: booked.id as string };
  },
  // The reservation made and cancelled, the diner's list it is in, and the evening with its table free again.
  rows: (memo) => [`/api/v1/reservations/${at(memo.reservationId)}`, "/api/v1/reservations", `/api/v1/restaurants/${at(memo.want.restaurantId)}/slots?${query({ date: memo.want.date, partySize: memo.want.partySize, service: "dinner" })}`],
  // A hold's id and a charge's are drawn at random, and a hold lapses by the wall clock. Reservation numbers count up from TC-700001 in every workspace.
  volatile: ["holdId", "expiresAt", "chargeIds"],
});

/** Every page has every tool: the held table is reserved from the restaurant's own page and cancelled from the list of reservations. */
export const tablesCommon = proofOf("common@1", { reserve: (restaurantId) => `/restaurants/${at(restaurantId)}`, cancel: () => "/reservations" });

/** Each page has its own: the held table is reserved on its payment page and cancelled on the reservation's own page. */
export const tablesCommonPerPage = proofOf("common-per-page@1", { reserve: (_restaurantId, holdId) => `/hold/${at(holdId)}/pay`, cancel: (reservationId) => `/reservations/${at(reservationId)}` });
