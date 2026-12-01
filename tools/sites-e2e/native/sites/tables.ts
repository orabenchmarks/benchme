/**
 * Thistlecombe Tables in the native WebMCP proof. The journey: a diner looks at an evening's tables on a restaurant's
 * page and holds one there for six, a party the restaurant asks a deposit of; reads the hold on its review page; on
 * the payment page finds their saved cards and books the table with the first; then cancels on the reservation's
 * cancel page, weeks before the evening, so the deposit comes back in full.
 */
import { PAGE_KINDS } from "../../../../apps/tables/dist/mcp/context.js";
import { OTHER_KINDS } from "../../../../apps/tables/dist/ui/site.js";
import { tablesSituations } from "../../../../packages/scenarios/dist/index.js";
import type { Memo, Persona, Rows, SiteProof, Step } from "../proof.js";

const TIME = "19:00";
const PARTY = 6;
const query = (params: Record<string, string | number>): string => new URLSearchParams(Object.entries(params).map(([k, v]): [string, string] => [k, String(v)])).toString();

type Table = { restaurantId: string; date: string; time: string; partySize: number; area: "dining-room" };

/**
 * A dining-room table for six that takes a deposit, free at seven on an evening 20 to 40 days out, at a restaurant no
 * declared fault is about: the rows' own rules say it is offered, and cancelling it that far ahead gives everything back.
 */
function tableOf(rows: Rows): Table {
  const scan = new tablesSituations.Scan(rows.tables);
  for (const restaurant of scan.ordinary()) {
    const date = scan.dates(20, 40).find((d) => {
      const offer = scan.offer(restaurant, { date: d, time: TIME, partySize: PARTY });
      return offer !== null && offer.deposit !== null && offer.dueNow > 0;
    });
    if (date) return { restaurantId: restaurant.id, date, time: TIME, partySize: PARTY, area: "dining-room" };
  }
  throw new Error("the rows hold no table for six that takes a deposit");
}

/** What books the held table: the hold, paid with the first card the account has saved (the one the payment page offers first). */
const booking = (memo: Memo) => ({ holdId: memo.hold.holdId, payment: { methodId: memo.methods.items[0].id } });

const proof: SiteProof = {
  site: "tables",
  // The seven kinds the tools name, and the two that register only the site-wide tools (help and the 404; sign-in, sign-up and verify).
  kinds: [...PAGE_KINDS, ...Object.values(OTHER_KINDS)],

  /** A diner with an account and no history here (role `clean`), whose first saved card pays. */
  persona: (rows, hasJourney) => {
    const diner = (rows.personas as Persona[]).find((p) => p.accounts.includes("tables") && rows.tables.personaRoles[p.id] === "clean" && p.cards[0]?.behaviour === "ok" && hasJourney(p.email));
    if (!diner) throw new Error("the rows hold no diner with an account, no history and a first card that pays");
    return diner;
  },

  journey: (rows) => {
    const table = tableOf(rows);
    const restaurant = `/restaurants/${table.restaurantId}`;
    const evening = { date: table.date, partySize: table.partySize, service: "dinner" };
    const steps: Step[] = [
      // The restaurant's page, its booking box open at the day: the evening's seating times and what each table takes.
      { does: "read", tool: "find_tables", kind: "restaurant", page: () => `${restaurant}?${query({ date: table.date, partySize: table.partySize })}`, args: () => ({ restaurantId: table.restaurantId, ...evening }), rest: () => ({ method: "GET", path: `/api/v1${restaurant}/slots?${query(evening)}` }), as: "day" },
      // The same page at the time chosen, where "Hold this table" is.
      { does: "quote", tool: "hold_table", kind: "restaurant", page: () => `${restaurant}?${query({ date: table.date, time: table.time, partySize: table.partySize })}`, args: () => ({ ...table }), rest: () => ({ method: "POST", path: "/api/v1/holds", body: table }), as: "hold" },
      // The held table's own page: what was fixed and what is due.
      { does: "read", tool: "get_hold", kind: "review", page: (memo) => `/hold/${memo.hold.holdId}`, args: (memo) => ({ holdId: memo.hold.holdId }), rest: (memo) => ({ method: "GET", path: `/api/v1/holds/${memo.hold.holdId}` }), as: "held" },
      // The payment step, which lists the saved cards and takes the deposit.
      { does: "read", tool: "list_payment_methods", kind: "payment", page: (memo) => `/hold/${memo.hold.holdId}/pay`, args: () => ({}), rest: () => ({ method: "GET", path: "/api/v1/payment-methods" }), as: "methods" },
      { does: "commit", tool: "book_table", kind: "payment", page: (memo) => `/hold/${memo.hold.holdId}/pay`, args: booking, rest: (memo) => ({ method: "POST", path: "/api/v1/reservations", body: booking(memo) }), as: "booked" },
      // The reservation's cancel page, which says what comes back and has the form that cancels.
      { does: "undo", tool: "cancel_reservation", kind: "reservation", page: (memo) => `/reservations/${memo.booked.id}/cancel`, args: (memo) => ({ reservationId: memo.booked.id }), rest: (memo) => ({ method: "POST", path: `/api/v1/reservations/${memo.booked.id}/cancel`, body: {} }), as: "cancelled" },
    ];
    return steps;
  },

  // The kinds the journey did not stand on. The sign-in page is shown to a diner who is signed in too: it sends nobody away.
  pages: () => [
    { kind: "home", path: "/" },
    { kind: "results", path: "/restaurants" },
    { kind: "account", path: "/reservations" },
    { kind: OTHER_KINDS.help, path: "/help" },
    { kind: OTHER_KINDS.auth, path: "/login" },
  ],

  // The reservation made and cancelled, the diner's list it is in, and the evening with its table free again.
  rows: (memo) => [
    `/api/v1/reservations/${memo.booked.id}`,
    "/api/v1/reservations",
    `/api/v1/restaurants/${memo.hold.restaurantId}/slots?${query({ date: memo.hold.date, partySize: memo.hold.partySize, service: "dinner" })}`,
  ],

  // A hold's id and a charge's are drawn at random, and a hold lapses by the wall clock. Reservation numbers count up from TC-700001 in every workspace.
  volatile: ["holdId", "expiresAt", "chargeIds"],
};

export default proof;
