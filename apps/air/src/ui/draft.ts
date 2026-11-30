import { air } from "@benchme/scenarios";
import { esc, query, type Html } from "@benchme/site-ui";
import { many, one, type Values } from "./site.js";

/**
 * A booking on its way to a quote. The site keeps nothing between the steps of the flow: what has been chosen so far
 * travels in the address, as fields anyone can read (`out`, `fare`, `p1name`, `p1seat-TM204` …), and each step's
 * form carries the rest along as hidden fields. So every step is a page of its own that can be reloaded, gone back
 * to or opened in another tab, with scripts on or off, and nothing is priced from a state the visitor cannot see.
 *
 * Travellers are slots in the order the search counted them: the adults, then the children, then the lap infants.
 * A slot's fields are `p<n>name`, `p<n>born`, `p<n>help`, `p<n>bags`, `p<n>lap` (an infant's: the adult slot whose
 * lap it is) and `p<n>seat-<flight>`.
 */
export const FARES = ["basic", "standard", "flex", "business"] as const satisfies readonly air.FareFamilyId[];
export const EXTRAS = ["priority", "lounge", "insurance"] as const satisfies readonly air.ExtraId[];
export const CABINS = ["economy", "business"] as const satisfies readonly air.Cabin[];

export type SlotKind = "adult" | "child" | "infant";

export interface Traveller {
  name: string;
  born: string;
  /** Needs assistance at the airport or on board. */
  help: boolean;
  /** Checked bags on each direction. */
  bags: number;
  /** For a lap infant: the adult slot (from 1) whose lap it is. */
  lap: number | null;
  /** The seat chosen on each flight, by flight number. */
  seats: Record<string, string>;
}

export interface Draft {
  out: string;
  back: string | null;
  /** Null until a fare is chosen on the itinerary page. */
  fare: air.FareFamilyId | null;
  adults: number;
  children: number;
  infants: number;
  travellers: Traveller[];
  extras: air.ExtraId[];
  /** Spend the account's travel credit on the trip. */
  credit: boolean;
}

const ITINERARY = /^IT-[A-Z0-9]+(?:-[A-Z0-9]+)*-\d{8}$/;
const count = (v: string | undefined, fallback: number, max = 9): number => (v !== undefined && /^\d{1,2}$/.test(v) ? Math.min(max, Number(v)) : fallback);
const itinerary = (v: string | undefined): string | null => {
  const id = (v ?? "").trim().toUpperCase();
  return ITINERARY.test(id) ? id : null;
};

/** Who travels, as a search counts them. A party of nobody is one adult. */
export function partyOf(values: Values): air.PartyCounts {
  const [adults, children, infants] = [count(one(values.adults), 1), count(one(values.children), 0), count(one(values.infants), 0)];
  return adults + children < 1 ? { adults: 1, children, infants } : { adults, children, infants };
}

/** The draft an address or a form carries, or null when it names no flights out. */
export function readDraft(values: Values): Draft | null {
  const out = itinerary(one(values.out));
  if (!out) return null;
  const party = partyOf(values);
  const fare = one(values.fare);
  const size = party.adults + party.children + party.infants;
  const travellers = Array.from({ length: size }, (_, i): Traveller => {
    const p = `p${i + 1}`;
    const seats: Record<string, string> = {};
    for (const [key, value] of Object.entries(values)) {
      const seat = one(value)?.trim().toUpperCase();
      if (key.startsWith(`${p}seat-`) && seat) seats[key.slice(p.length + 5).toUpperCase()] = seat;
    }
    const lap = one(values[`${p}lap`]);
    return {
      name: (one(values[`${p}name`]) ?? "").trim().replace(/\s+/g, " "),
      born: (one(values[`${p}born`]) ?? "").trim(),
      help: one(values[`${p}help`]) === "1",
      bags: count(one(values[`${p}bags`]), 0),
      lap: lap && /^\d$/.test(lap) ? Number(lap) : null,
      seats,
    };
  });
  return {
    out,
    back: itinerary(one(values.back)),
    fare: (FARES as readonly string[]).includes(fare ?? "") ? (fare as air.FareFamilyId) : null,
    ...party,
    travellers,
    extras: EXTRAS.filter((e) => many(values.extras).includes(e)),
    credit: one(values.credit) === "1",
  };
}

export type Params = Record<string, string | number | readonly string[] | undefined>;

/** The draft as the fields of an address or a form: what `readDraft` reads back. */
export function draftParams(d: Draft): Params {
  const params: Params = { out: d.out, back: d.back ?? undefined, fare: d.fare ?? undefined, adults: d.adults, children: d.children || undefined, infants: d.infants || undefined };
  d.travellers.forEach((t, i) => {
    const p = `p${i + 1}`;
    params[`${p}name`] = t.name || undefined;
    params[`${p}born`] = t.born || undefined;
    params[`${p}help`] = t.help ? "1" : undefined;
    params[`${p}bags`] = t.bags || undefined;
    params[`${p}lap`] = t.lap ?? undefined;
    for (const [flight, seat] of Object.entries(t.seats)) params[`${p}seat-${flight}`] = seat;
  });
  params.extras = d.extras.length ? d.extras : undefined;
  params.credit = d.credit ? "1" : undefined;
  return params;
}

export const draftQuery = (d: Draft, more: Params = {}): string => query({ ...draftParams(d), ...more });

/** The draft as hidden fields, without the ones a step's own form edits (`skip` says which). */
export function hiddenFields(d: Draft, skip: (key: string) => boolean = () => false): Html {
  return Object.entries(draftParams(d))
    .filter(([key, value]) => value !== undefined && !skip(key))
    .flatMap(([key, value]) => (Array.isArray(value) ? value : [value]).map((v) => `<input type="hidden" name="${esc(key)}" value="${esc(String(v))}">`))
    .join("");
}

export const slotKind = (d: Pick<Draft, "adults" | "children">, index: number): SlotKind => (index < d.adults ? "adult" : index < d.adults + d.children ? "child" : "infant");
export const SLOT_LABEL: Readonly<Record<SlotKind, string>> = { adult: "Adult", child: "Child", infant: "Infant" };
/** "Adult 2", "Child 1", "Infant 1": a slot before it has a name. */
export function slotLabel(d: Pick<Draft, "adults" | "children">, index: number): string {
  const kind = slotKind(d, index);
  return `${SLOT_LABEL[kind]} ${index + 1 - (kind === "adult" ? 0 : kind === "child" ? d.adults : d.adults + d.children)}`;
}

/** Whether every traveller has a name and a date of birth: the passengers step is done. */
export const named = (d: Draft): boolean => d.travellers.every((t) => t.name !== "" && /^\d{4}-\d{2}-\d{2}$/.test(t.born));

/** The date the trip leaves, from its outbound itinerary's id. */
export const travelDate = (d: Pick<Draft, "out">): string => air.parseItineraryId(d.out)?.date ?? "";

const YEARS_AGO: Readonly<Record<SlotKind, number>> = { adult: 30, child: 8, infant: 1 };
/** A date of birth that makes a slot the kind the search counted it as, for pricing before anyone is named. */
const standInBorn = (kind: SlotKind, onDate: string): string => `${Number(onDate.slice(0, 4)) - YEARS_AGO[kind]}${onDate.slice(4)}`;

/**
 * The trip request a draft comes to, and which slot each of its passengers is (`order[i]` is the slot of passenger
 * `p<i+1>`). The rules give each lap infant to the grown-ups in the order they are listed, so the adults a visitor
 * chose to hold the infants are listed first, in the infants' order. A slot nobody has named yet is priced as a
 * stand-in of its kind.
 */
export function toRequest(d: Draft & { fare: air.FareFamilyId }): { request: air.TripRequest; order: number[] } {
  const date = travelDate(d);
  const laps = d.travellers.flatMap((t, i) => (slotKind(d, i) === "infant" && t.lap !== null && t.lap >= 1 && t.lap <= d.adults ? [t.lap - 1] : []));
  const first = laps.filter((slot, i) => laps.indexOf(slot) === i);
  const order = [...first, ...d.travellers.map((_, i) => i).filter((i) => !first.includes(i))];
  const passengers = order.map((slot): air.PassengerInput => {
    const t = d.travellers[slot] as Traveller;
    const kind = slotKind(d, slot);
    return {
      name: t.name || slotLabel(d, slot),
      birthDate: t.born || standInBorn(kind, date),
      ...(t.help ? { assistance: true } : {}),
      ...(t.bags > 0 ? { checkedBags: t.bags } : {}),
      ...(Object.keys(t.seats).length ? { seats: Object.entries(t.seats).map(([flightNumber, seat]) => ({ flightNumber, seat })) } : {}),
    };
  });
  return { request: { outboundItineraryId: d.out, ...(d.back ? { returnItineraryId: d.back } : {}), fareFamily: d.fare, passengers, ...(d.extras.length ? { extras: d.extras } : {}), ...(d.credit ? { applyCredit: true } : {}) }, order };
}

/** Two infants on one lap, or an infant on a lap that is not an adult's: said before the rules are asked. */
export function lapProblem(d: Draft): string | null {
  const laps = d.travellers.flatMap((t, i) => (slotKind(d, i) === "infant" && t.lap !== null ? [t.lap] : []));
  if (laps.some((lap) => lap < 1 || lap > d.adults)) return "Choose an adult on this booking for each lap infant.";
  if (new Set(laps).size !== laps.length) return "Each lap infant travels on the lap of an adult of their own.";
  return null;
}
