import { houseRulesOf } from "../rules/content.js";
import { WEEKDAYS, type AreaKind, type DayHours, type DepositRule, type Feature, type Restaurant, type SeatingArea, type ServiceHours, type Weekday } from "../types.js";
import type { Draft } from "./restaurants.js";

/**
 * How a plant shapes a restaurant the draw made: small, named changes, each leaving the restaurant consistent
 * enough that `finish` can write its house rules from its final values.
 */

const dinnerLike = (r: Draft): ServiceHours => {
  const day = WEEKDAYS.map((d) => r.hours[d].dinner).find((h) => h !== null);
  return day ?? { opens: "18:00", lastSeating: "21:30", closes: "00:00" };
};

/** Serves dinner on `day`, whatever it did before: its closing day, if that was it, moves to a day not in `keep`. */
export function openOn(r: Draft, day: Weekday, keep: readonly Weekday[] = []): void {
  if (r.closedDay === day) {
    const moved = WEEKDAYS.find((d) => d !== day && !keep.includes(d) && d !== "friday" && d !== "saturday") ?? null;
    r.closedDay = moved;
    if (moved) r.hours[moved] = { lunch: null, dinner: null };
  }
  if (!r.hours[day].dinner) r.hours[day] = { lunch: r.hours[day].lunch, dinner: dinnerLike(r) };
}

/** Makes `day` the weekly closing day; the day it used to close on opens for dinner instead. */
export function closeOn(r: Draft, day: Weekday): void {
  const was = r.closedDay;
  const dinner = dinnerLike(r);
  r.closedDay = day;
  const shut: DayHours = { lunch: null, dinner: null };
  r.hours[day] = shut;
  if (was && was !== day) r.hours[was] = { lunch: null, dinner };
  // A set menu is not served on a day the restaurant is shut.
  for (const menu of r.setMenus) menu.days = menu.days.filter((d) => d !== day);
}

export function setFeature(r: Draft, feature: Feature, on: boolean): void {
  r.features = r.features.filter((f) => f !== feature);
  if (on) r.features.push(feature);
}

/** Adds an area, or replaces the one of its kind. */
export function setArea(r: Draft, area: SeatingArea): void {
  r.areas = [...r.areas.filter((a) => a.kind !== area.kind), area];
}

export function dropArea(r: Draft, kind: AreaKind): void {
  r.areas = r.areas.filter((a) => a.kind !== kind);
}

/** Replaces the deposit rules of one trigger (none given: removes them). */
export function setDeposit(r: Draft, trigger: DepositRule["trigger"], rule?: DepositRule): void {
  r.policy.deposits = [...r.policy.deposits.filter((d) => d.trigger !== trigger), ...(rule ? [rule] : [])];
}

const FEATURE_ORDER: readonly Feature[] = ["terrace", "private-room", "step-free", "high-chairs", "dogs-on-terrace", "waterfront", "live-music", "open-kitchen"];

/**
 * Makes what follows from a draft's areas follow: the terrace and private-room features, where under-12s are not
 * seated, the private room's deposit, where a set menu is served; and puts its lists in the site's order. Run after
 * every change to a draft, so the bookings the generator then makes there are made under its final rules.
 */
export function settle(r: Draft): void {
  const has = (kind: AreaKind) => r.areas.some((a) => a.kind === kind);
  setFeature(r, "terrace", has("terrace"));
  setFeature(r, "private-room", has("private-room"));
  if (!has("terrace")) setFeature(r, "dogs-on-terrace", false);
  r.features = FEATURE_ORDER.filter((f) => r.features.includes(f));
  r.dietary = [...new Set(r.dietary)];
  r.policy.children.notSeatedIn = r.areas.filter((a) => a.kind === "bar" || a.kind === "counter").map((a) => a.kind);
  r.policy.deposits = r.policy.deposits.filter((d) => d.trigger !== "area" || has(d.area));
  r.policy.deposits = r.policy.deposits.map((d) => (d.trigger === "party-size" ? { ...d, minParty: Math.min(d.minParty, r.policy.maxOnlineParty) } : d));
  for (const menu of r.setMenus) if (!has(menu.area)) menu.area = "dining-room";
  r.setMenus = r.setMenus.filter((m) => m.days.length > 0);
}

/** A settled draft as a restaurant: its dated closures in order, and its house rules written from its final values. */
export function finish(r: Draft): Restaurant {
  settle(r);
  r.closures = [...r.closures].sort((a, b) => a.date.localeCompare(b.date));
  return { ...r, houseRules: houseRulesOf(r) };
}
