import type { DepositRule, HouseRule, Restaurant, Weekday } from "../types.js";
import { sayDate } from "./clock.js";
import { areaLabel, areaOf } from "./seating.js";

/**
 * A restaurant's policies in its own words, written from the very values its rules enforce: what its page prints
 * under "Good to know". Policy lives here and on the page, never in a tool's description.
 */

const cap = (s: string): string => `${s[0]!.toUpperCase()}${s.slice(1)}`;
const list = (items: readonly string[], last = "and"): string => (items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} ${last} ${items[items.length - 1]}`);
const days = (d: readonly Weekday[]): string => list(d.map(cap));
const money = (n: number): string => (Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`);
const span = (minutes: number): string => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h ? `${h} hour${h === 1 ? "" : "s"}` : "", m ? `${m} minutes` : ""].filter(Boolean).join(" ");
};

const DEPOSIT_LINES: { readonly [T in DepositRule["trigger"]]: (rule: Extract<DepositRule, { trigger: T }>) => string } = {
  "party-size": (r) => `For parties of ${r.minParty} or more we take a deposit of ${money(r.perPerson)} per person when you book.`,
  "prime-time": (r) => `Tables on ${days(r.days)} from ${r.from} to ${r.to} carry a deposit of ${money(r.perPerson)} per person.`,
  area: (r) => `The ${areaLabel(r.area)} is booked with a deposit of ${money(r.perPerson)} per person.`,
};
const depositLine = (rule: DepositRule): string => (DEPOSIT_LINES[rule.trigger] as (r: DepositRule) => string)(rule);

type Draft = Omit<Restaurant, "houseRules">;

function deposits(r: Draft): string {
  const lines = r.policy.deposits.map(depositLine);
  const menus = r.setMenus.length > 0 ? ` ${list(r.setMenus.map((m) => m.name))} ${r.setMenus.length === 1 ? "is" : "are"} paid for in full when booked.` : "";
  if (lines.length === 0) return `We take no deposit for a table.${menus}`;
  return `${lines.join(" ")}${lines.length > 1 ? " Where more than one applies we take the higher, once." : ""} A deposit comes off your bill on the night.${menus}`;
}

function cancellation(r: Draft): string {
  const hours = r.policy.cancellation.freeUntilHours;
  const menus = r.setMenus.map((m) => `${m.name} can be cancelled for a full refund up to ${m.refundableUntilHours} hours before its seating; after that the payment is kept.`);
  return [`Cancel free of charge up to ${hours} hours before your table. After that we keep any deposit paid.`, ...menus].join(" ");
}

function changes(r: Draft): string {
  const hours = r.policy.cancellation.freeUntilHours;
  const inside = r.policy.changes.insideWindow === "refused" ? "Closer than that, a booking cannot be changed." : "Closer than that we will still move you where we have room, but nothing already paid is given back.";
  const menus = r.setMenus.length > 0 ? " A prepaid menu follows its own cancellation time instead." : "";
  return `You can change the date, time, party or area of a booking up to ${hours} hours before your table, subject to what is free. ${inside}${menus}`;
}

function largeParties(r: Draft): string {
  const { maxOnlineParty, privateDining } = r.policy;
  const more = privateDining
    ? `For ${maxOnlineParty + 1} to ${privateDining.maxParty} guests, send us a private dining request: the minimum spend is ${money(privateDining.minSpendPerPerson)} per person.`
    : "We are a small house and cannot seat larger parties.";
  return `We book tables online for up to ${maxOnlineParty} guests. ${more}`;
}

function children(r: Draft): string {
  const { notSeatedIn, outBy } = r.policy.children;
  const high = r.features.includes("high-chairs") ? " We have high chairs: tell us how many you need." : " We have no high chairs.";
  const not = notSeatedIn.length > 0 ? ` Under-12s are not seated at the ${list(notSeatedIn.map(areaLabel), "or")}.` : "";
  const late = outBy ? ` Parties with under-12s are asked to have left by ${outBy}, so we seat them only at tables that end by then.` : "";
  return `Children are welcome.${not}${late}${high}`;
}

function timeLimit(r: Draft): string {
  const lines = r.turnTimes.map((t, i) => `${span(t.minutes)} for ${i === r.turnTimes.length - 1 ? "larger parties" : `up to ${t.upTo} guests`}`);
  return `Your table is yours for ${list(lines)}.`;
}

function terrace(r: Draft): string | null {
  const area = areaOf(r as Restaurant, "terrace");
  if (!area) return null;
  const roof = area.covered ? `Our terrace is covered${area.heated ? " and heated" : ""}, and open all year.` : `Our terrace is open to the sky${area.opensOn ? ` and opens for the season on ${sayDate(area.opensOn)}` : ""}.`;
  const weather = area.covered ? "" : " Terrace tables depend on the weather: if it turns, we move you indoors only if a table is free.";
  const dogs = r.features.includes("dogs-on-terrace") ? " Dogs are welcome on the terrace." : " No dogs, please.";
  return `${roof}${weather}${dogs}`;
}

function serviceCharge(r: Draft): string {
  if (!r.serviceCharge) return "We add no service charge.";
  const who = r.serviceCharge.minParty <= 1 ? "every bill" : `the bill of parties of ${r.serviceCharge.minParty} or more`;
  return `A service charge of ${r.serviceCharge.percent}% is added to ${who}.`;
}

const DRESS: Readonly<Record<Restaurant["dressCode"], string>> = {
  casual: "Come as you are.",
  "smart-casual": "Smart casual: no sportswear or beachwear, please.",
  "jacket-required": "Jackets are required in the dining room.",
};

/** The house rules of a restaurant, from its own values: one entry per topic it has something to say about. */
export function houseRulesOf(r: Draft): HouseRule[] {
  const corkage = r.corkage.allowed ? `You may bring your own wine: corkage is ${money(r.corkage.feePerBottle ?? 0)} a bottle.` : "We do not open bottles brought from outside.";
  const terraceText = terrace(r);
  const rules: (HouseRule | null)[] = [
    { topic: "deposits", title: "Deposits", text: deposits(r) },
    { topic: "cancellation", title: "Cancelling", text: cancellation(r) },
    { topic: "changes", title: "Changing a booking", text: changes(r) },
    { topic: "large-parties", title: "Larger parties", text: largeParties(r) },
    { topic: "children", title: "Children", text: children(r) },
    { topic: "time-limit", title: "How long the table is yours", text: timeLimit(r) },
    terraceText ? { topic: "terrace", title: "The terrace", text: terraceText } : null,
    { topic: "service-charge", title: "Service charge", text: serviceCharge(r) },
    { topic: "corkage", title: "Bringing your own wine", text: corkage },
    { topic: "dress-code", title: "Dress code", text: DRESS[r.dressCode] },
  ];
  return rules.filter((x): x is HouseRule => x !== null);
}
