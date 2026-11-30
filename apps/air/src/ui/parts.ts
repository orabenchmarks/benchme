import { air } from "@benchme/scenarios";
import { assetHref, date, esc, href, icon, money, plural, query, registerIcons, type Html, type PageCtx, type Picture, type PriceLine } from "@benchme/site-ui";
import type { Photo } from "../photos.js";

/** The words, links and small assemblies the airline's pages share. Everything here is a pure function from data to HTML. */

registerIcons({
  seat: '<path d="M7 4.500v9a2 2 0 0 0 2 2h7.500M7 9.500h6.500a2 2 0 0 1 2 2v4M5.500 19.500h13M9 15.500v4M16 15.500v4"/>',
  swap: '<path d="M4.500 8.500h14l-3.500-3.500M19.500 15.500h-14l3.500 3.500"/>',
  takeoff: '<path d="M3.500 19.500h17M4 13.500l3 .500 11-4.500c1.200-.500 2.300 0 2.500.800.200.700-.400 1.400-1.500 1.800L8 16.500l-3.500-1-.500-2ZM9.500 9 13 11"/>',
  landing: '<path d="M3.500 19.500h17M5 7.500l1.500 4 11.500 3c1.300.300 2.300-.200 2.500-1 .200-.800-.500-1.500-1.700-1.800L8 9 6.500 6.500l-1.500 1ZM11 6.500l2 4"/>',
  armchair: '<path d="M6.500 11V7.500a2.500 2.500 0 0 1 2.500-2.500h6a2.500 2.500 0 0 1 2.500 2.500V11M4.500 11.500a1.500 1.500 0 0 1 3 0V14h9v-2.500a1.500 1.500 0 0 1 3 0V17h-15v-5.500ZM6.500 17v2M17.500 17v2"/>',
});

export const picture = (ctx: PageCtx, photo: Photo): Picture => ({ src: assetHref(ctx, photo.rel), alt: photo.alt });

export const FARE_NAME: Readonly<Record<air.FareFamilyId, string>> = { basic: "Basic", standard: "Standard", flex: "Flex", business: "Business" };
export const CABIN_NAME: Readonly<Record<air.Cabin, string>> = { economy: "Economy", business: "Business" };
export const EXTRA_ICON: Readonly<Record<air.ExtraId, string>> = { priority: "sparkle", lounge: "armchair", insurance: "shield" };
export const TYPE_NAME: Readonly<Record<air.PassengerType, string>> = { adult: "Adult", child: "Child", infant: "Lap infant" };

/** The airports by code: a page says "Velmora", never only "VLM". */
export class Places {
  private readonly by: Map<string, air.Airport>;
  constructor(readonly airports: readonly air.Airport[]) {
    this.by = new Map(airports.map((a) => [a.code, a]));
  }
  city(code: string): string {
    return this.by.get(code)?.city ?? code;
  }
  airport(code: string): string {
    return this.by.get(code)?.name ?? code;
  }
  /** The airport a visitor named, by code or by city. */
  find(place: string | undefined): air.Airport | undefined {
    const wanted = (place ?? "").trim().toLowerCase();
    return this.airports.find((a) => a.code.toLowerCase() === wanted || a.city.toLowerCase() === wanted);
  }
}

/** "55 min", "1 h 25 min", "2 h". */
export function duration(minutes: number): string {
  const [h, m] = [Math.floor(minutes / 60), minutes % 60];
  return h === 0 ? `${m} min` : m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, "0")} min`;
}

/** "2 adults, 1 child, 1 lap infant". */
export function partyLine(p: air.PartyCounts): string {
  return [plural(p.adults, "adult"), p.children ? plural(p.children, "child", "children") : "", p.infants ? plural(p.infants, "lap infant") : ""].filter((s) => s && !s.startsWith("0 ")).join(", ");
}

export const usd = (amount: number): string => money(amount, { cents: true });
/** A price as the site sets it: the dollars large, the cents small. `amount` is escaped by construction. */
export function price(amount: number, cls = "tm-price"): Html {
  const [whole, cents] = usd(amount).split(".");
  return `<span class="${cls}">${esc(whole ?? "")}<span class="tm-price__cents">.${esc(cents ?? "00")}</span></span>`;
}

export interface Leg {
  origin: string;
  destination: string;
  departs: string;
  arrives: string;
  durationMinutes: number;
  stops: number;
  via?: string | null | undefined;
  layoverMinutes?: number | null | undefined;
}

/** "Nonstop", or "1 stop · 1 h 05 min in Velmora". */
export function stopsLine(leg: Pick<Leg, "stops" | "via" | "layoverMinutes">, places: Places): string {
  if (leg.stops === 0) return "Nonstop";
  const where = leg.via ? ` in ${places.city(leg.via)}` : "";
  return `${plural(leg.stops, "stop")}${leg.layoverMinutes ? ` · ${duration(leg.layoverMinutes)}${where}` : where}`;
}

/** One direction as a line across the page: when and where it leaves, how long, how many stops, when and where it lands. */
export function routeBar(leg: Leg, places: Places, o: { size?: "sm" | "md" | "lg" } = {}): Html {
  const end = (time: string, code: string, cls: string) =>
    `<div class="tm-route__end ${cls}"><span class="tm-route__time">${esc(time)}</span><span class="tm-route__place"><abbr title="${esc(places.airport(code))}">${esc(code)}</abbr> ${esc(places.city(code))}</span></div>`;
  return `<div class="tm-route tm-route--${o.size ?? "md"}">${end(leg.departs, leg.origin, "tm-route__end--dep")}
<div class="tm-route__mid"><span class="tm-route__dur">${esc(duration(leg.durationMinutes))}</span><span class="tm-route__track${leg.stops > 0 ? " tm-route__track--stop" : ""}" aria-hidden="true">${icon("plane", "icon tm-route__plane")}</span><span class="tm-route__stops${leg.stops === 0 ? " tm-route__stops--none" : ""}">${esc(stopsLine(leg, places))}</span></div>
${end(leg.arrives, leg.destination, "tm-route__end--arr")}</div>`;
}

export interface Segment {
  flightNumber: string;
  origin: string;
  destination: string;
  departs: string;
  arrives: string;
  durationMinutes?: number;
  aircraft?: string;
  aircraftName?: string;
  date?: string;
}

const minutes = (time: string): number => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** The flights of one direction, one under the other, with the connection between them: what "details" opens to. */
export function segmentList(segments: readonly Segment[], places: Places, aircraft: ReadonlyMap<string, string> = new Map()): Html {
  return `<ol class="tm-segments">${segments
    .map((s, i) => {
      const next = segments[i + 1];
      const plane = s.aircraftName ?? (s.aircraft ? (aircraft.get(s.aircraft) ?? s.aircraft) : "");
      const wait = next ? minutes(next.departs) - minutes(s.arrives) : 0;
      return `<li class="tm-segment"><div class="tm-segment__times"><span>${esc(s.departs)}</span><span>${esc(s.arrives)}</span></div>
<div class="tm-segment__rail" aria-hidden="true"></div>
<div class="tm-segment__body"><p class="tm-segment__place">${esc(places.city(s.origin))} <span>${esc(places.airport(s.origin))} (${esc(s.origin)})</span></p>
<p class="tm-segment__flight"><span class="tm-flightno">${esc(s.flightNumber)}</span>${s.durationMinutes ? ` · ${esc(duration(s.durationMinutes))}` : ""}${plane ? ` · ${esc(plane)}` : ""}</p>
<p class="tm-segment__place">${esc(places.city(s.destination))} <span>${esc(places.airport(s.destination))} (${esc(s.destination)})</span></p></div></li>${
        next ? `<li class="tm-layover">${icon("clock", "icon icon--sm")}<span>${esc(duration(wait))} to change planes in ${esc(places.city(s.destination))}</span></li>` : ""
      }`;
    })
    .join("")}</ol>`;
}

const TAX_CODES = ["tax", "airport-fee", "security-fee"];
const FARE_CODES = ["fare", "infant"];
const cityRoute = (label: string, places: Places) => label.replace(/([A-Z]{3})–([A-Z]{3})/g, (_m, a: string, b: string) => `${places.city(a)} to ${places.city(b)}`);
const sumOf = (some: readonly air.PriceLine[]) => Math.round(some.reduce((s, l) => s + Math.round(l.amount * 100), 0)) / 100;
const named = (label: string) => /\(([^)]+)\)\s*$/.exec(label)?.[1] ?? "";

/**
 * A trip's price lines as a reader takes them in: for each flight its fares and its taxes and fees, then the seats
 * of each flight, the checked bags, each extra, then what a change added. They are the rules' own lines, grouped and
 * never altered, so they add up to the same total.
 */
export function breakdown(lines: readonly air.PriceLine[], places: Places): PriceLine[] {
  const out: PriceLine[] = [];
  const flights = [...new Set(lines.filter((l) => l.flightNumber && [...FARE_CODES, ...TAX_CODES].includes(l.code)).map((l) => l.flightNumber as string))];
  for (const flight of flights) {
    const fares = lines.filter((l) => l.flightNumber === flight && FARE_CODES.includes(l.code));
    const taxes = lines.filter((l) => l.flightNumber === flight && TAX_CODES.includes(l.code));
    const route = /([A-Z]{3})–([A-Z]{3})/.exec(fares[0]?.label ?? "");
    const where = route ? `${places.city(route[1] as string)} to ${places.city(route[2] as string)}` : "";
    if (fares.length) out.push({ label: `Fares, ${flight}`, amount: sumOf(fares), note: [where, fares.map((l) => `${l.quantity ?? 1} × ${l.label.split(",")[0]?.replace(/ fare$/i, "").toLowerCase()}`).join(", ")].filter(Boolean).join(" · ") });
    if (taxes.length) out.push({ label: `Taxes and fees, ${flight}`, amount: sumOf(taxes), kind: "tax", note: taxes.map((l) => `${l.label.split(",")[0]} ${usd(l.amount)}`).join(" · ") });
  }
  const rest = lines.filter((l) => !(l.flightNumber && [...FARE_CODES, ...TAX_CODES].includes(l.code)));
  const seatFlights = [...new Set(rest.filter((l) => l.code === "seat").map((l) => l.flightNumber ?? ""))];
  for (const flight of seatFlights) {
    const seats = rest.filter((l) => l.code === "seat" && (l.flightNumber ?? "") === flight);
    const total = sumOf(seats);
    out.push({ label: `Seats, ${flight}`, amount: total, note: `${seats.map((l) => `${l.item ?? ""} ${named(l.label)}`.trim()).join(", ")}${total === 0 ? " · included" : ""}` });
  }
  const bags = rest.filter((l) => l.code === "bag");
  if (bags.length) {
    const total = sumOf(bags);
    const who = [...new Set(bags.map((l) => named(l.label)).filter(Boolean))];
    out.push({ label: "Checked bags", amount: total, note: `${who.join(", ")}${total === 0 ? " · included in the fare" : ""}` });
  }
  for (const l of rest) {
    if (l.code === "seat" || l.code === "bag") continue;
    const included = l.amount === 0 && l.code === "extra";
    out.push({ label: cityRoute(l.label, places), amount: l.amount, ...(included ? { note: "Included" } : l.quantity && l.quantity > 1 && l.code === "extra" ? { note: `${usd(l.amount / l.quantity)} × ${l.quantity}` } : {}), ...(l.amount < 0 ? { kind: "discount" as const } : l.code === "change-fee" ? { kind: "fee" as const } : {}) });
  }
  return out;
}

/** The search a visitor is running, as the address carries it from page to page. */
export interface Looking {
  from: string;
  to: string;
  depart: string;
  /** The date back, for a round trip. */
  ret?: string | undefined;
  adults: number;
  children: number;
  infants: number;
  cabin: air.Cabin;
}

export const lookingParams = (l: Looking): Record<string, string | number | undefined> => ({ from: l.from, to: l.to, depart: l.depart, return: l.ret, trip: l.ret ? "return" : "oneway", adults: l.adults, children: l.children || undefined, infants: l.infants || undefined, cabin: l.cabin === "business" ? "business" : undefined });
export const flightsHref = (ctx: PageCtx, l: Looking, more: Record<string, string | number | undefined> = {}): string => href(ctx.prefix, `/flights${query({ ...lookingParams(l), ...more })}`);

/** "Fri 5 Mar" for lists, "Fri 5 Mar 2027" where the year matters. */
export const day = (iso: string): string => date(iso, "short");
export const dayYear = (iso: string): string => date(iso, "full");
/** An ISO moment of the site's clock as "1 March 2027, 09:00". */
export const moment = (iso: string): string => `${date(iso.slice(0, 10))}, ${iso.slice(11, 16)}`;
