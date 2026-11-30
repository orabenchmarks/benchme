import { attrs, esc, money, type Html } from "@benchme/site-ui";
import type { SeatMapView } from "../services/views.js";

/**
 * A showing's seat map as the page draws it, from the compact view every door shares (`SeatMapView`: each row's
 * layout string and the seat numbers that are free, taken and kept). One character a place: `s` standard, `p`
 * premium, `r` recliner (sold in pairs), `w` wheelchair space, `c` its companion seat, `v` restricted view, `x` not
 * sold, `_` an aisle, which takes no number. Every free seat is a checkbox named `seat`, so the map is a form with
 * scripts off; scripts only add what a browser user expects (pairs chosen together, a running total).
 */

export type SeatState = "free" | "kept" | "taken" | "blocked";

export interface DrawnSeat {
  label: string;
  row: string;
  n: number;
  code: string;
  tier: string;
  state: SeatState;
  /** The other seat of a recliner pair, when this is one. */
  partner: string | null;
}

/** "1-3,7" → {1, 2, 3, 7}. */
export function numbersOf(ranges: string): Set<number> {
  const out = new Set<number>();
  for (const part of ranges.split(",").filter(Boolean)) {
    const [a, b] = part.split("-").map(Number) as [number, number | undefined];
    for (let n = a; n <= (b ?? a); n++) out.add(n);
  }
  return out;
}

const TIER_OF_CODE: Readonly<Record<string, string>> = { p: "premium", r: "recliner", v: "restricted" };

/** The places of one row, left to right, aisles as null: each seat with its number, tier, state and recliner partner. */
export function seatsOfRow(r: SeatMapView["rows"][number]): (DrawnSeat | null)[] {
  const [free, taken, kept] = [numbersOf(r.free), numbersOf(r.taken), numbersOf(r.kept)];
  const out: (DrawnSeat | null)[] = [];
  let n = 0;
  for (const code of r.layout) {
    if (code === "_") {
      out.push(null);
      continue;
    }
    n += 1;
    const state: SeatState = code === "x" ? "blocked" : taken.has(n) ? "taken" : kept.has(n) ? "kept" : free.has(n) ? "free" : "taken";
    out.push({ label: `${r.row}${n}`, row: r.row, n, code, tier: TIER_OF_CODE[code] ?? r.tier, state, partner: null });
  }
  // Recliners pair off from the left of each unbroken run of them, as the site sells them.
  let run: DrawnSeat[] = [];
  const close = () => {
    for (let i = 0; i + 1 < run.length; i += 2) {
      (run[i] as DrawnSeat).partner = (run[i + 1] as DrawnSeat).label;
      (run[i + 1] as DrawnSeat).partner = (run[i] as DrawnSeat).label;
    }
    run = [];
  };
  for (const place of out) {
    if (place && place.code === "r") run.push(place);
    else close();
  }
  close();
  return out;
}

/** Every seat of the map, row by row: what a test counts the drawn seats against. */
export const allSeats = (map: Pick<SeatMapView, "rows">): DrawnSeat[] => map.rows.flatMap((r) => seatsOfRow(r).filter((s): s is DrawnSeat => s !== null));

const SECTION_LABEL: Readonly<Record<string, string>> = { screen: "", stalls: "Stalls", circle: "Circle", balcony: "Balcony", platform: "Accessible platform", terrace: "Terrace" };
const STATE_WORD: Readonly<Record<SeatState, string>> = { free: "free", kept: "kept for wheelchair users and companions", taken: "taken", blocked: "not for sale" };
const KIND_WORD: Readonly<Record<string, string>> = { w: "wheelchair space", c: "companion seat", r: "recliner, sold as a pair", v: "restricted view" };

const WHEELCHAIR = `<svg class="tk-seat__icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="4.6" r="2" fill="currentColor"/><path d="M11.4 8v6h5.2l2.2 5.2M11.4 10.6h5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M9 11.2a5.3 5.3 0 1 0 6.2 7.9" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>`;
const COMPANION = `<svg class="tk-seat__icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="7" r="3.2" fill="currentColor"/><path d="M5.5 20c.6-4 3.2-6.2 6.5-6.2s5.9 2.2 6.5 6.2" fill="currentColor"/></svg>`;

function seat(s: DrawnSeat, map: SeatMapView, chosen: ReadonlySet<string>): Html {
  const tier = map.tiers.find((t) => t.tier === s.tier);
  const adult = tier?.prices.adult;
  const what = [`Row ${s.row}, seat ${s.n}`, tier?.name ?? s.tier, KIND_WORD[s.code], s.state !== "free" ? STATE_WORD[s.state] : adult !== undefined ? money(adult, { cents: true }) : ""].filter(Boolean).join(", ");
  const cls = `tk-seat tk-seat--${s.code} tk-tier--${s.tier} is-${s.state}`;
  const icon = s.code === "w" ? WHEELCHAIR : s.code === "c" ? COMPANION : "";
  const data = { "data-seat": s.label, "data-tier": s.tier, "data-code": s.code, "data-partner": s.partner ?? undefined };
  if (s.state === "blocked") return `<span class="${cls}"${attrs(data)} aria-hidden="true"></span>`;
  if (s.state === "taken") return `<span class="${cls}"${attrs(data)} role="img" aria-label="${esc(what)}" title="${esc(`${s.label}: taken`)}">${icon}</span>`;
  return `<label class="${cls}" title="${esc(`${s.label} · ${tier?.name ?? s.tier}${adult !== undefined ? ` · ${money(adult, { cents: true })}` : ""}${KIND_WORD[s.code] ? ` · ${KIND_WORD[s.code]}` : ""}`)}"${attrs(data)}><input${attrs({ type: "checkbox", name: "seat", value: s.label, checked: chosen.has(s.label), "aria-label": what })}><span class="tk-seat__n" aria-hidden="true">${s.n}</span>${icon}</label>`;
}

function rowHtml(r: SeatMapView["rows"][number], map: SeatMapView, chosen: ReadonlySet<string>): Html {
  const places = seatsOfRow(r);
  const out: string[] = [];
  for (let i = 0; i < places.length; i++) {
    const p = places[i];
    if (!p) {
      out.push('<span class="tk-aisle" aria-hidden="true"></span>');
      continue;
    }
    const next = places[i + 1];
    if (p.partner && next && next.label === p.partner) {
      out.push(`<span class="tk-pair">${seat(p, map, chosen)}${seat(next, map, chosen)}</span>`);
      i += 1;
    } else out.push(seat(p, map, chosen));
  }
  return `<div class="tk-row-seats" role="group" aria-label="Row ${esc(r.row)}"><span class="tk-rowlabel" aria-hidden="true">${esc(r.row)}</span><span class="tk-row-seats__places">${out.join("")}</span><span class="tk-rowlabel" aria-hidden="true">${esc(r.row)}</span></div>`;
}

/** A standing area as a block of the map: how many places are left and what one costs. */
function areaHtml(a: SeatMapView["areas"][number], map: SeatMapView): Html {
  const tier = map.tiers.find((t) => t.tier === a.tier);
  const price = tier?.prices.adult;
  return `<div class="tk-area tk-tier--${esc(a.tier)}${a.free === 0 ? " is-gone" : ""}"><span class="tk-area__name">${esc(a.name)}</span><span class="tk-area__meta">${a.free === 0 ? "Sold out" : `${a.free.toLocaleString("en-US")} of ${a.capacity.toLocaleString("en-US")} places left`}${price !== undefined ? ` · ${esc(money(price, { cents: true }))}` : ""}</span><span class="tk-area__hint">Standing: no seat numbers. Choose how many below.</span></div>`;
}

/** The whole map: the screen or the stage, then the sections front to back, each with its rows and its standing areas. */
export function seatMap(map: SeatMapView, o: { cinema: boolean; chosen?: ReadonlySet<string> }): Html {
  const chosen = o.chosen ?? new Set<string>();
  const sections = [...new Set(map.rows.map((r) => r.section))];
  const stage = o.cinema ? `<div class="tk-screen" aria-hidden="true"><span>Screen</span></div>` : `<div class="tk-stage" aria-hidden="true"><span>Stage</span></div>`;
  // A standing floor is in front of the stage: drawn before the first seated section.
  const areas = map.areas.map((a) => areaHtml(a, map)).join("");
  const body = sections
    .map((section) => {
      const rows = map.rows.filter((r) => r.section === section);
      const label = SECTION_LABEL[section] ?? section;
      return `<div class="tk-section" data-section="${esc(section)}">${label ? `<p class="tk-section__label">${esc(label)}</p>` : ""}${rows.map((r) => rowHtml(r, map, chosen)).join("")}</div>`;
    })
    .join("");
  return `<div class="tk-map${o.cinema ? " tk-map--cinema" : " tk-map--stage"}" data-ui="seat-map"><div class="tk-map__scroll" tabindex="0" aria-label="Seat map: scroll to see every seat"><div class="tk-map__canvas">${stage}${areas ? `<div class="tk-areas">${areas}</div>` : ""}${body}</div></div><p class="tk-map__hint">Swipe sideways to see every seat.</p></div>`;
}

/** The map's key: each tier with its colour and this showing's adult price, then the marks. */
export function seatLegend(map: SeatMapView, o: { member: boolean }): Html {
  const tiers = map.tiers
    .filter((t) => map.rows.some((r) => seatsOfRow(r).some((s) => s?.tier === t.tier)) || map.areas.some((a) => a.tier === t.tier))
    .map((t) => {
      const adult = (o.member && t.memberPrices?.adult !== undefined ? t.memberPrices.adult : t.prices.adult) ?? 0;
      return `<li class="tk-key"><span class="tk-key__swatch tk-tier--${esc(t.tier)}"></span><span class="tk-key__name">${esc(t.name)}${t.onRequest ? " <em>on request</em>" : ""}</span><span class="tk-key__price">${t.free === 0 ? "Sold out" : esc(money(adult, { cents: true }))}</span></li>`;
    })
    .join("");
  const has = (code: string) => map.rows.some((r) => r.layout.includes(code));
  const marks = [
    `<li class="tk-key"><span class="tk-key__swatch is-selected"></span><span class="tk-key__name">Your seats</span></li>`,
    `<li class="tk-key"><span class="tk-key__swatch is-taken"></span><span class="tk-key__name">Taken</span></li>`,
    has("w") ? `<li class="tk-key"><span class="tk-key__swatch tk-key__swatch--icon">${WHEELCHAIR}</span><span class="tk-key__name">Wheelchair space</span></li>` : "",
    has("c") ? `<li class="tk-key"><span class="tk-key__swatch tk-key__swatch--icon">${COMPANION}</span><span class="tk-key__name">Companion seat</span></li>` : "",
    has("r") ? `<li class="tk-key"><span class="tk-key__swatch tk-key__swatch--pair"></span><span class="tk-key__name">Sold as a pair</span></li>` : "",
    has("v") ? `<li class="tk-key"><span class="tk-key__swatch tk-key__swatch--restricted"></span><span class="tk-key__name">Restricted view</span></li>` : "",
  ].join("");
  return `<div class="tk-legend"><p class="tk-legend__title">Adult prices for this showing</p><ul class="tk-legend__tiers">${tiers}</ul><ul class="tk-legend__marks">${marks}</ul></div>`;
}
