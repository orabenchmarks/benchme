import { air } from "@benchme/scenarios";
import { href, query, type PageCtx } from "@benchme/site-ui";
import { FARES } from "./draft.js";
import { lookingParams, type Looking, type Places } from "./parts.js";
import { one, type Values } from "./site.js";

/**
 * The results page's address: the search (from, to, the dates, who, the cabin), the filters and the order, and on a
 * round trip the flight out already chosen (`out`) and the fare it was chosen at (`fare`). Everything a results page
 * shows is a function of this, so a reload, the back button and a shared link all give the same page.
 */
export const TIMES = {
  morning: { label: "Morning", hint: "before 12:00", after: undefined, before: "11:59" },
  afternoon: { label: "Afternoon", hint: "12:00 to 17:59", after: "12:00", before: "17:59" },
  evening: { label: "Evening", hint: "18:00 and later", after: "18:00", before: undefined },
} as const;
export type TimeOfDay = keyof typeof TIMES;
export const ARRIVE_BY = ["09:00", "12:00", "15:00", "18:00", "21:00"] as const;
export const SORTS: readonly { value: air.SearchSort; label: string }[] = [
  { value: "price", label: "Lowest price" },
  { value: "departure", label: "Earliest departure" },
  { value: "arrival", label: "Earliest arrival" },
  { value: "duration", label: "Shortest journey" },
];

export interface ResultsQuery extends Looking {
  trip: "oneway" | "return";
  stops: "0" | undefined;
  time: TimeOfDay | undefined;
  arrive: string | undefined;
  max: number | undefined;
  sort: air.SearchSort;
  page: string | undefined;
  out: string | undefined;
  fare: air.FareFamilyId | undefined;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const count = (v: string | undefined, fallback: number): number => (v !== undefined && /^\d{1,2}$/.test(v) ? Number(v) : fallback);

/** What the address asks for, read leniently: a field that does not read is left out, and the page says what is missing. */
export function readResultsQuery(values: Values, places: Places): { q: ResultsQuery; missing: string[] } {
  const from = places.find(one(values.from))?.code ?? "";
  const to = places.find(one(values.to))?.code ?? "";
  const depart = one(values.depart) ?? "";
  const ret = one(values.return) ?? "";
  const trip = one(values.trip) === "oneway" || (!ret && one(values.trip) !== "return") ? "oneway" : "return";
  const time = one(values.time);
  const arrive = one(values.arrive);
  const max = Number(one(values.max));
  const sort = one(values.sort);
  const fare = one(values.fare);
  const out = (one(values.out) ?? "").trim().toUpperCase();
  const q: ResultsQuery = {
    from,
    to,
    depart: DATE.test(depart) ? depart : "",
    ret: trip === "return" && DATE.test(ret) ? ret : undefined,
    trip,
    adults: count(one(values.adults), 1),
    children: count(one(values.children), 0),
    infants: count(one(values.infants), 0),
    cabin: one(values.cabin) === "business" ? "business" : "economy",
    stops: one(values.stops) === "0" ? "0" : undefined,
    time: time && time in TIMES ? (time as TimeOfDay) : undefined,
    arrive: (ARRIVE_BY as readonly string[]).includes(arrive ?? "") ? arrive : undefined,
    max: Number.isFinite(max) && max > 0 ? Math.round(max) : undefined,
    sort: (air.SEARCH_SORTS as readonly string[]).includes(sort ?? "") ? (sort as air.SearchSort) : "price",
    page: one(values.page),
    out: /^IT-[A-Z0-9-]+$/.test(out) ? out : undefined,
    fare: (FARES as readonly string[]).includes(fare ?? "") ? (fare as air.FareFamilyId) : undefined,
  };
  const missing = [!q.from ? "where from" : "", !q.to ? "where to" : "", !q.depart ? "the day you fly" : "", trip === "return" && !q.ret ? "the day you come back" : ""].filter(Boolean);
  return { q, missing };
}

/** The address of a results page: the search and its filters, with anything in `more` changed. */
export function resultsHref(ctx: PageCtx, q: ResultsQuery, more: Record<string, string | number | undefined> = {}): string {
  return href(
    ctx.prefix,
    `/flights${query({ ...lookingParams(q), trip: q.trip, stops: q.stops, time: q.time, arrive: q.arrive, max: q.max, sort: q.sort === "price" ? undefined : q.sort, out: q.out, fare: q.fare, ...more })}`,
  );
}

/** The filters in force as search fields: what the rules narrow a search by. A price cap is the page's own. */
export function filterFields(q: ResultsQuery): Pick<air.FlightQuery, "maxStops" | "departAfter" | "departBefore" | "arriveBy"> {
  const window = q.time ? TIMES[q.time] : undefined;
  return { maxStops: q.stops === "0" ? 0 : undefined, departAfter: window?.after, departBefore: window?.before, arriveBy: q.arrive };
}

export const filtersOn = (q: ResultsQuery): number => [q.stops, q.time, q.arrive, q.max].filter((v) => v !== undefined).length;
