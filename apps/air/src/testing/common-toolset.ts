import { air, type Persona } from "@benchme/scenarios";
import { READ_ACTION, type LedgerEntry } from "@benchme/site-kit";
import { AIR_COMMON_TOOLSET } from "../toolsets/common/index.js";
import { offerIdOf } from "../toolsets/common/offer-id.js";
import type { Jar } from "./browser.js";
import type { Workspace } from "./harness.js";

/**
 * What the tests of the airline's `common` toolsets share: the tools by name, what the airline's own set calls each,
 * a browser of a workspace minted with a toolset, a flight nothing was arranged about, and the ledger in lines.
 */
export const KIT = ["get_account", "list_payment_methods", "remove_payment_method"];
export const TOOLS = ["search_flights", "get_flight_quote", "reserve_flight", "get_flight_status", "list_reservations", "get_reservation", "get_reservation_quote", "update_reservation", "cancel_reservation", ...KIT];
/** What the airline's own set calls each thing a tool of the catalog's sets does: written here, the placement of one is held to the other's. */
export const OWN_NAME: Record<string, string> = {
  search_flights: "search_flights", get_flight_quote: "quote_trip", reserve_flight: "book_trip", get_flight_status: "get_flight_status", list_reservations: "list_trips", get_reservation: "get_trip",
  get_reservation_quote: "quote_trip_change", update_reservation: "change_trip", cancel_reservation: "cancel_trip", get_account: "get_account", list_payment_methods: "list_payment_methods", remove_payment_method: "remove_payment_method",
};
/** The tools the per-page set leaves on every page: the search and the account's. */
export const SITE_WIDE = ["search_flights", ...KIT];

export type Answer = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export type Call = (name: string, args?: Record<string, unknown>, page?: string) => Promise<Answer>;

/** A browser of a workspace minted with the toolset, signed in on the site's own sign-in page when someone is given, and a call through a page's tools (the home page's unless told). */
export async function browser(ws: Workspace, persona?: Persona, toolset: string = AIR_COMMON_TOOLSET): Promise<{ jar: Jar; call: Call }> {
  const jar = ws.jar(toolset);
  if (persona) await jar.signIn(persona);
  return { jar, call: async (name, args = {}, page = "/") => (await jar.bridge(page)).call(name, args) };
}

/** A ledger entry in one line, for comparing what two doors left behind. */
export const brief = (e: LedgerEntry): string => `${e.kind} ${e.entity.type} ${e.action} ${e.outcome}${e.code ? ` ${e.code}` : ""}`;
/** What the ledger kept after `seq`, but for plain reads: each quote, write and refusal, by whom and through which door. */
export const since = async (ws: Workspace, seq: number): Promise<string[]> => (await ws.ledger(seq)).filter((e) => e.action !== READ_ACTION).map((e) => `${brief(e)} by ${e.actor ?? "nobody"} via ${e.door}`);

/** The travellers of a role, in id order; with `firstCard`, those whose first saved card behaves so. */
export const travellers = (ws: Workspace, role: air.AirRole, firstCard?: string): Persona[] => ws.personas.filter((p) => ws.rows.personaRoles[p.id] === role && (firstCard === undefined || p.cards[0]?.behaviour === firstCard));

export type Flight = { date: string; itineraryId: string; flightNumber: string; offer: air.FlightOffer; offerId: (fareFamily?: air.FareFamilyId, party?: Partial<air.PartyCounts>) => string };

/**
 * The `nth` nonstop of a day, `day` days or a little more after the scenario's today, on a departure nothing was
 * arranged about (no declared fault, no planted situation): the rows' own search lists it, so it is sold and has seats.
 */
export function flightOn(ws: Workspace, day: number, o: { from?: string; to?: string; nth?: number } = {}): Flight {
  const rows = ws.rows;
  const arranged = new Set([...rows.faults, ...rows.planted].map((d) => `${d.flightNumber}@${d.date}`));
  for (let later = 0; later < 5; later++) {
    const date = air.addDays(rows.clock.today, day + later);
    const plain = air.searchFlights(rows, { origin: o.from ?? "OST", destination: o.to ?? "VLM", date, maxStops: 0, sort: "departure" }, air.salesOf(rows.trips)).filter((offer) => offer.flights.every((f) => !arranged.has(`${f.flightNumber}@${date}`)));
    const offer = plain[o.nth ?? 0];
    if (offer && plain.length > 2) {
      return { date, itineraryId: offer.itineraryId, flightNumber: (offer.flights[0] as { flightNumber: string }).flightNumber, offer, offerId: (fareFamily = "standard", party = {}) => offerIdOf({ itineraryId: offer.itineraryId, fareFamily, adults: 1, children: 0, infants: 0, ...party }) };
    }
  }
  throw new Error(`the rows hold no nonstop to book ${day} days ahead`);
}

/** A trip as the verifier reads it, by its owner. */
export const tripRow = async (ws: Workspace, email: string, id: string): Promise<Answer> => (await ws.verifier(`/api/v1/trips/${id}?email=${encodeURIComponent(email)}`)).body as Answer;
/** An account's charges as the verifier reads them, newest last. */
export const chargeRows = async (ws: Workspace, email: string): Promise<Answer[]> => ((await ws.verifier(`/api/v1/charges?email=${encodeURIComponent(email)}`)).body as Answer).items as Answer[];
