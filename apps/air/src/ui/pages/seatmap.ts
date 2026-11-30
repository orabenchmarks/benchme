import type { air } from "@benchme/scenarios";
import { attrs, esc, type Html } from "@benchme/site-ui";
import type { SeatMapView } from "../../domain/ports.js";
import { usd } from "../parts.js";

/**
 * A seat map, drawn: the aircraft's rows and letters with the aisle between them, the exit rows marked, the rows
 * with more legroom set apart, and every seat in its state. A seat that can be chosen is a submit button of the form
 * the map sits in (`name="pick"`), so choosing one works with scripts off; the site's script (public/js/air.js)
 * makes the same choice without reloading the page. Seats this party holds show the holder's initials.
 */
export interface Holder {
  initials: string;
  name: string;
  /** The traveller seats are being chosen for now. */
  active: boolean;
}

export interface SeatMapOpts {
  map: SeatMapView;
  /** The trip's cabin: seats of the other cabin are drawn and cannot be chosen. */
  cabin: air.Cabin;
  family: air.FareFamilyId;
  /** The seats this party holds on this flight, by seat. */
  held: ReadonlyMap<string, Holder>;
  /** Whether free seats can be chosen here (false: a map to look at). */
  pickable: boolean;
  /** Who the next pick is for, in words, for the buttons' labels. */
  forName?: string | undefined;
}

const KIND_LABEL: Readonly<Record<air.SeatKind, string>> = { standard: "Standard", "extra-legroom": "Extra legroom", exit: "Exit row", bassinet: "Bassinet row", business: "Business" };
const letterOf = (seat: string) => seat.replace(/^\d+/, "");

/** What a seat of a kind costs on this fare, before any Tailwind benefit. */
export function feeOf(map: SeatMapView, family: air.FareFamilyId, kind: air.SeatKind): number {
  const row = map.seatFees.find((f) => f.kind === kind);
  return row ? row[family] : 0;
}

export function seatMap(o: SeatMapOpts): Html {
  const { map } = o;
  const allSeats = map.cabins.flatMap((c) => c.rows.flatMap((r) => r.seats));
  const letters = [...new Set(allSeats.map((s) => letterOf(s.seat)))].sort();
  // The aisle runs where two aisle seats sit side by side in a row of the widest layout.
  const widest = map.cabins.flatMap((c) => c.rows).reduce((a, b) => (b.seats.length > a.seats.length ? b : a), { row: 0, seats: [] as air.SeatMapSeat[] });
  const ordered = [...widest.seats].sort((a, b) => letterOf(a.seat).localeCompare(letterOf(b.seat)));
  const split = ordered.findIndex((s, i) => s.position === "aisle" && ordered[i + 1]?.position === "aisle");
  const leftLetters = split >= 0 ? letters.filter((l) => l <= letterOf(ordered[split]?.seat ?? "")) : letters.slice(0, Math.ceil(letters.length / 2));
  const rightLetters = letters.filter((l) => !leftLetters.includes(l));
  const cols = `repeat(${leftLetters.length}, auto) 26px repeat(${rightLetters.length}, auto)`;

  const cell = (s: air.SeatMapSeat | undefined, cabin: air.Cabin): Html => {
    if (!s) return `<span class="tm-seat-gap" aria-hidden="true"></span>`;
    const holder = o.held.get(s.seat);
    const kind = s.kind;
    const label = `${s.seat}, ${s.position}, ${KIND_LABEL[kind].toLowerCase()}`;
    if (holder) return `<span class="tm-seat tm-seat--${kind} tm-seat--mine${holder.active ? " tm-seat--active" : ""}" title="${esc(`${s.seat}: ${holder.name}`)}" aria-label="${esc(`${label}, chosen for ${holder.name}`)}">${esc(holder.initials)}</span>`;
    if (s.status === "taken") return `<span class="tm-seat tm-seat--taken" title="${esc(`${s.seat}: taken`)}" aria-label="${esc(`${label}, taken`)}"></span>`;
    if (s.status === "blocked") return `<span class="tm-seat tm-seat--blocked" title="${esc(`${s.seat}: not for sale`)}" aria-label="${esc(`${label}, not for sale`)}"></span>`;
    if (cabin !== o.cabin || !o.pickable) return `<span class="tm-seat tm-seat--${kind}${cabin !== o.cabin ? " tm-seat--other" : ""}" title="${esc(s.seat)}" aria-label="${esc(`${label}${cabin !== o.cabin ? `, ${cabin} cabin` : ", free"}`)}"></span>`;
    const fee = feeOf(map, o.family, kind);
    return `<button${attrs({ class: `tm-seat tm-seat--${kind}`, type: "submit", name: "pick", value: s.seat, title: `${s.seat} · ${KIND_LABEL[kind]} · ${fee ? usd(fee) : "free"}`, "aria-label": `${label}, ${fee ? usd(fee) : "free"}${o.forName ? `, choose for ${o.forName}` : ""}`, "data-kind": kind, "data-fee": fee.toFixed(2) })}><span class="visually-hidden">${esc(s.seat)}</span></button>`;
  };

  let lastKind = "";
  const rows = map.cabins
    .flatMap((c) => [
      `<p class="tm-cabin-label">${esc(c.cabin === "business" ? "Business" : "Economy")}</p>`,
      ...c.rows.map((r) => {
        const by = new Map(r.seats.map((s) => [letterOf(s.seat), s]));
        const kinds = new Set(r.seats.map((s) => s.kind));
        const exit = kinds.has("exit");
        const legroom = kinds.has("extra-legroom") && lastKind !== "extra-legroom";
        lastKind = kinds.has("extra-legroom") ? "extra-legroom" : [...kinds][0] ?? "";
        const cls = ["tm-row", exit ? "tm-row--exit" : "", legroom ? "tm-row--legroom" : "", kinds.has("bassinet") ? "tm-row--bassinet" : ""].filter(Boolean).join(" ");
        return `<div class="${cls}" data-row="${r.row}">${leftLetters.map((l) => cell(by.get(l), c.cabin)).join("")}<span class="tm-row__no">${r.row}</span>${rightLetters.map((l) => cell(by.get(l), c.cabin)).join("")}</div>`;
      }),
    ])
    .join("");
  const head = `<div class="tm-plane__cols">${leftLetters.map((l) => `<span>${esc(l)}</span>`).join("")}<span></span>${rightLetters.map((l) => `<span>${esc(l)}</span>`).join("")}</div>`;
  return `<div class="tm-plane" role="group" aria-label="${esc(`Seat map of ${map.flightNumber}, ${map.aircraft.name}`)}" style="--cols:${cols}"><div class="tm-plane__grid">${head}${rows}</div></div>`;
}

/** The key to the map: each kind of seat this flight has, with what it costs on this fare, and the states a seat can be in. */
export function seatLegend(map: SeatMapView, family: air.FareFamilyId, cabin: air.Cabin): Html {
  const present = new Set(map.cabins.filter((c) => c.cabin === cabin).flatMap((c) => c.rows.flatMap((r) => r.seats.map((s) => s.kind))));
  const kinds = (["standard", "extra-legroom", "exit", "bassinet", "business"] as const).filter((k) => present.has(k));
  const note: Partial<Record<air.SeatKind, string>> = { exit: "16 and over, able to help", bassinet: "for an adult with a lap infant" };
  const items = kinds.map((k) => {
    const fee = cabin === "business" ? 0 : feeOf(map, family, k);
    return `<li><span class="tm-seat tm-seat--${k}"></span><span>${esc(KIND_LABEL[k])}${note[k] ? `<span class="tm-legend__note">${esc(note[k] as string)}</span>` : ""}</span><b>${esc(fee ? usd(fee) : "Free")}</b></li>`;
  });
  return `<ul class="tm-legend">${items.join("")}<li><span class="tm-seat tm-seat--mine"></span><span>Your party</span><b></b></li><li><span class="tm-seat tm-seat--taken"></span><span>Taken</span><b></b></li><li><span class="tm-seat tm-seat--blocked"></span><span>Not for sale</span><b></b></li></ul>`;
}

/** "MO" for Maren Okafor; "A1" for a traveller not named yet. */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const out = parts.length >= 2 ? `${parts[0]?.[0] ?? ""}${parts[parts.length - 1]?.[0] ?? ""}` : (parts[0]?.slice(0, 2) ?? "");
  return out.toUpperCase();
}
