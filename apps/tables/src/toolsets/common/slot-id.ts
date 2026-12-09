import { TablesTypes as T, tablesRules as rules } from "@benchme/scenarios";
import { DomainError } from "@benchme/site-kit";

/**
 * A slot is one seating time at one restaurant for one party: what a search or a restaurant's day answers with, and
 * what a reservation is made of. Its id carries exactly that and nothing else, so a slot needs no row: the site checks
 * it again, and says what it takes, when it is held or reserved. To a caller it is an opaque string a read answered
 * with.
 *
 * A search knows which times have a table and not where, so its slots name no area; a restaurant's day does, and a
 * set menu's seating names its menu too. A held slot (`begin_table_reservation`) is another kind: the id of a table
 * the site is keeping for five minutes, with what it takes fixed.
 */
export type Slot = { restaurantId: string; date: string; time: string; partySize: number; children: number; area: T.AreaKind | null; menuId: string | null };

const PREFIX = "sl_";
const HELD = "slh_";

export const slotIdOf = (s: Slot): string => `${PREFIX}${Buffer.from([s.restaurantId, s.date, s.time, s.partySize, s.children, s.area ?? "", s.menuId ?? ""].join("|")).toString("base64url")}`;
export const heldSlotIdOf = (holdId: string): string => `${HELD}${holdId}`;

const unknown = () => new DomainError("UNKNOWN_SLOT", "No such slot. Use a slotId from search_restaurants (given a date, a time and a party) or get_restaurant (given a date), or from begin_table_reservation.", 404);

/** What a slot id stands for: the slot it carries, or the hold that keeps its table. Refuses (UNKNOWN_SLOT) anything a read did not answer with. */
export function readSlotId(id: string): { slot: Slot } | { holdId: string } {
  if (id.startsWith(HELD) && id.length > HELD.length) return { holdId: id.slice(HELD.length) };
  if (!id.startsWith(PREFIX)) throw unknown();
  const parts = Buffer.from(id.slice(PREFIX.length), "base64url").toString("utf8").split("|");
  const [restaurantId, date, time, , , area, menuId] = parts;
  const [partySize, children] = parts.slice(3, 5).map(Number);
  const whole = (n: number | undefined): n is number => n !== undefined && Number.isInteger(n) && n >= 0;
  const anArea = area === "" || (T.AREA_KINDS as readonly string[]).includes(area ?? "");
  if (parts.length !== 7 || !restaurantId || !rules.isDate(date ?? "") || !rules.isTime(time ?? "") || !whole(partySize) || !whole(children) || !anArea) throw unknown();
  return { slot: { restaurantId, date: date as string, time: time as string, partySize, children, area: area ? (area as T.AreaKind) : null, menuId: menuId || null } };
}
