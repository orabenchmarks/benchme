import { tablesRules as rules, tablesSituations as situations, type Persona, type TablesTypes as T } from "@benchme/scenarios";
import { toolsets } from "./mcp/tools.js";
import { brief, inRole, type Headers, type Jar, type Site } from "./testing.js";
import { TABLES_COMMON_PER_PAGE_TOOLSET, TABLES_COMMON_TOOLSET } from "./toolsets/common/index.js";
import { slotIdOf } from "./toolsets/common/slot-id.js";

/**
 * What the tests of the site's `common` toolsets share (./toolsets*.test.ts): the two sets' tools, the tables and
 * the people they are tried with, a browser of a workspace minted with a set, and a journey run twice, through the
 * set's tools and through the site's own, each in a workspace of its own seeded the same.
 */
export const COMMON = TABLES_COMMON_TOOLSET;
export const PER_PAGE = TABLES_COMMON_PER_PAGE_TOOLSET;
/** What the site's own set calls each thing a tool of the catalog's sets does: written here, the placement of one is held to the other's. */
export const OWN_NAME: Readonly<Record<string, string>> = {
  search_restaurants: "search_restaurants", get_restaurant: "get_restaurant", list_reservations: "list_reservations", get_reservation: "get_reservation", begin_table_reservation: "hold_table", reserve_table: "book_table",
  update_reservation: "change_reservation", cancel_reservation: "cancel_reservation", remove_waitlist_entry: "cancel_waitlist_entry", get_account: "get_account", list_payment_methods: "list_payment_methods", remove_payment_method: "remove_payment_method",
};
export const TOOLS = Object.keys(OWN_NAME);
export const KIT = ["get_account", "list_payment_methods", "remove_payment_method"];
/** The tools the per-page set leaves on every page: the search, the diner's reservations, the account's. */
export const SITE_WIDE = ["search_restaurants", "list_reservations", ...KIT];

export type Answer = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export type Call = (name: string, args?: Record<string, unknown>) => Promise<Answer>;

/** The diners with an account and no history here whose first card is `first` (one that pays, unless said). */
export const guests = (s: Site, first = "ok"): Persona[] => inRole(s, "clean").filter((p) => p.cards[0]?.behaviour === first);
/** A persona's saved card by its place on their account: the first is 1. */
export const methodOf = (who: Persona, card: number): string => `pm_${who.id.replace("-", "")}c${card}`;
/** The total of a price, line by line. */
export const sum = (lines: Answer[]): number => Math.round(lines.reduce((total, line) => total + line.price, 0) * 100) / 100;

/** A dining-room table for `party` at 19:30 on a Tuesday weeks out, at a restaurant no declared fault is about; with `deposit`, one the party is asked a deposit for. */
export function tableFor(s: Site, party: number, deposit: boolean): { restaurant: T.Restaurant; date: string; time: string; offer: rules.Offer } {
  const scan = new situations.Scan(s.rows);
  for (const restaurant of scan.ordinary()) {
    for (const date of scan.dates(12, 40).filter((d) => rules.weekdayOf(d) === "tuesday")) {
      const offer = scan.offer(restaurant, { date, time: "19:30", partySize: party });
      if (offer && (offer.deposit !== null) === deposit) return { restaurant, date, time: "19:30", offer };
    }
  }
  throw new Error("the rows hold no such table");
}

/** A slot of a search for that table (no area), or with `more` another restaurant, time or area. */
export const slotOf = (t: { restaurant: T.Restaurant; date: string; time: string }, party: number, more: { area?: T.AreaKind; time?: string; restaurantId?: string } = {}): string =>
  slotIdOf({ restaurantId: more.restaurantId ?? t.restaurant.id, date: t.date, time: more.time ?? t.time, partySize: party, children: 0, area: more.area ?? null, menuId: null });

/** A restaurant no fault is about that asks a deposit of six and none of five, with a dining-room table for each at 19:00 and for six at 20:00 on a Tuesday weeks out. */
export function evening(s: Site): { restaurant: T.Restaurant; date: string; deposit: number } {
  const scan = new situations.Scan(s.rows);
  for (const restaurant of scan.ordinary()) {
    const date = scan.dates(12, 40).find((d) => rules.weekdayOf(d) === "tuesday" && scan.offer(restaurant, { date: d, time: "19:00", partySize: 5 })?.dueNow === 0 && scan.offer(restaurant, { date: d, time: "19:00", partySize: 6 })?.deposit?.reason === "party-size" && scan.offer(restaurant, { date: d, time: "20:00", partySize: 6 }));
    if (date) return { restaurant, date, deposit: scan.offer(restaurant, { date, time: "19:00", partySize: 6 })?.dueNow as number };
  }
  throw new Error("the rows hold no such evening");
}

/**
 * A browser of a workspace minted with the toolset, signed in on the site's own sign-in page, and a call through a
 * page's tools. Every refusal it meets is one the tool's definition publishes: a reason it does not name fails the
 * test that met it.
 */
export async function browser(s: Site, persona?: Persona, toolset = COMMON): Promise<{ jar: Jar; call: (name: string, args?: Record<string, unknown>, page?: string) => Promise<Answer> }> {
  const jar = s.jar(toolset);
  if (persona) await jar.signIn(persona);
  const published = toolsets().get(toolset);
  return {
    jar,
    call: async (name, args = {}, page = "/") => {
      const answer: Answer = await (await jar.bridge(page)).call(name, args);
      const reason = answer.error?.reason as string | undefined;
      if (reason !== undefined && !published?.tools.get(name)?.errors?.includes(reason)) throw new Error(`${name} refused with ${reason}, which its definition does not publish`);
      return answer;
    },
  };
}

/** The writes the ledger kept after `seq`, made or refused: by whom and through which door. */
export const writes = async (s: Site, seq: number): Promise<string[]> => (await s.ledger(seq)).filter((e) => e.kind === "write").map((e) => `${brief(e)} by ${e.actor ?? "nobody"}`);

/** What a journey left, as the verifier reads it: the account's reservations, the money that moved, and the writes the ledger kept, with the doors they came through apart. */
export async function left(s: Site, who: Persona) {
  const reservations = ((await s.verifier(`/api/v1/reservations?email=${who.email}&limit=50`)).items as Answer[]).map(({ chargeIds, ...row }): Answer => ({ ...row, charges: chargeIds.length }));
  const charges = ((await s.verifier(`/api/v1/charges?email=${who.email}`)).items as Answer[]).map((c) => ({ amount: c.amount, refunded: c.refunded, memo: c.memo, method: c.method.id }));
  const kept = (await s.ledger()).filter((e) => e.kind === "write");
  return { reservations, charges, ledger: kept.map((e) => `${e.entity.type} ${e.action} ${e.outcome}${e.code ? ` ${e.code}` : ""}`), doors: [...new Set(kept.map((e) => e.door))] };
}
export type Left = Awaited<ReturnType<typeof left>>;

/** A journey through `common@1` in a fresh workspace, as an agent in the person's browser makes it: signed in on the site's own page, each call through a page's tools. */
export async function viaCommon<X>(site: Site, who: Persona, journey: (call: Call, s: Site) => Promise<X>): Promise<Left & { answered: X }> {
  const s = await site.workspace();
  const jar = await s.jar(COMMON).signIn(who);
  const answered = await journey(async (name, args = {}) => (await jar.bridge("/")).call(name, args), s);
  return { answered, ...(await left(s, who)) };
}

/** The same journey through the site's own tools in another fresh workspace, by an MCP client that signed in with them. */
export async function viaOwn<X>(site: Site, who: Persona, journey: (call: Call, s: Site) => Promise<X>): Promise<Left & { answered: X }> {
  const s = await site.workspace();
  const client: Headers = await s.mcp(who);
  const answered = await journey((name, args = {}) => s.call(name, args, client), s);
  return { answered, ...(await left(s, who)) };
}

/** What two runs of a journey must have left alike, each write through its own door: the set's through the pages' WebMCP, the site's own through MCP. */
export const ends = (run: Left, door: string) => ({ reservations: run.reservations, charges: run.charges, ledger: run.ledger, doors: run.doors.map((d) => (d === door ? "its own" : d)) });
