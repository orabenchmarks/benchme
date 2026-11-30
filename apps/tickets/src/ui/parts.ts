import { TICKETS_AGE_RULE_DEFS, type TicketsAgeRule, type TicketsEvent } from "@benchme/scenarios";
import { assetHref, attrs, date, esc, href, money, query, type Html, type PageCtx } from "@benchme/site-ui";
import type { ShowtimeView } from "../services/views.js";
import { poster } from "./art/poster.js";

/** The words, links and small assemblies Orrowen's pages share. */

export const KIND_LABEL: Readonly<Record<string, string>> = { film: "Film", concert: "Concert", theatre: "Theatre", comedy: "Comedy", family: "Family" };
export const KIND_PLURAL: Readonly<Record<string, string>> = { film: "Films", concert: "Concerts", theatre: "Theatre", comedy: "Comedy", family: "Family", live: "Live" };
export const FORMAT_LABEL: Readonly<Record<string, string>> = { "2d": "2D", "3d": "3D", large: "Vista", live: "Live" };
export const FORMAT_NOTE: Readonly<Record<string, string>> = { "2d": "Standard 2D", "3d": "3D, glasses at the door", large: "Vista large-format screen", live: "Live on stage" };
export const ACCESS_LABEL: Readonly<Record<string, string>> = { captioned: "Captioned", "audio-described": "Audio described", relaxed: "Relaxed" };
export const ACCESS_SHORT: Readonly<Record<string, string>> = { captioned: "CC", "audio-described": "AD", relaxed: "RX" };

/** "2h 31m", "50m". */
export const runtime = (minutes: number): string => (minutes >= 60 ? `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m` : `${minutes}m`);

/** A day as a listing says it: "Today", "Tomorrow", "Sat 6 Mar". */
export function dayLabel(iso: string, today: string): string {
  if (iso === today) return "Today";
  if (iso === addDays(today, 1)) return "Tomorrow";
  return date(iso, "short");
}

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** The coming weekend: Saturday and Sunday on or after `today`. */
export function weekendOf(today: string): { from: string; to: string } {
  const dow = new Date(`${today}T00:00:00Z`).getUTCDay();
  const sat = addDays(today, dow === 0 ? -1 : (6 - dow + 7) % 7);
  return { from: dow === 0 ? today : sat, to: addDays(sat, 1) };
}

/** The last day of `today`'s month. */
export function monthEnd(today: string): string {
  const d = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + 1);
  d.setUTCDate(0);
  return d.toISOString().slice(0, 10);
}

/** "09:00 on 5 March 2027" from a moment the site states ("2027-03-05T09:00:00Z"): every city keeps the world's one clock. */
export function moment(iso: string, style: "long" | "short" = "long"): string {
  const [day, time] = [iso.slice(0, 10), iso.slice(11, 16)];
  return style === "short" ? `${date(day, "short")}, ${time}` : `${time} on ${date(day, "full")}`;
}

export const eventHref = (ctx: Pick<PageCtx, "prefix">, id: string, q: Record<string, string | undefined> = {}): string => href(ctx.prefix, `/events/${encodeURIComponent(id)}${query(q)}`);
export const seatsHref = (ctx: Pick<PageCtx, "prefix">, showingId: string, q: Record<string, string | readonly string[] | undefined> = {}): string => href(ctx.prefix, `/showtimes/${encodeURIComponent(showingId)}/seats${query(q)}`);
export const venueHref = (ctx: Pick<PageCtx, "prefix">, id: string): string => href(ctx.prefix, `/venues/${encodeURIComponent(id)}`);
export const listingHref = (ctx: Pick<PageCtx, "prefix">, q: Record<string, string | number | undefined>): string => href(ctx.prefix, `/whats-on${query(q)}`);
export const orderHref = (ctx: Pick<PageCtx, "prefix">, id: string, path = ""): string => href(ctx.prefix, `/orders/${encodeURIComponent(id)}${path}`);

type PosterEvent = { id: string; kind: string; title: string; genre: string; tagline?: string | undefined; people?: readonly { role: string; name: string }[] | undefined };

/** The drawn art of an event, as a URL of the site's own: what the poster's <img> and the event page's backdrop load. */
export function artHref(ctx: Pick<PageCtx, "prefix">, e: Pick<PosterEvent, "id" | "kind" | "title" | "genre">, shape: "poster" | "backdrop"): string {
  return href(ctx.prefix, `/art/${shape}/${encodeURIComponent(e.id)}.svg${query({ kind: e.kind, genre: e.genre, title: e.title })}`);
}

/** An event's poster: drawn art and its lettering (./art/poster.ts). */
export function posterOf(ctx: Pick<PageCtx, "prefix">, e: PosterEvent, o: { eager?: boolean; cls?: string } = {}): Html {
  return poster({ id: e.id, kind: e.kind, genre: e.genre, title: e.title, ...(e.tagline ? { tagline: e.tagline } : {}), ...(e.people ? { people: e.people } : {}) }, { src: artHref(ctx, e, "poster"), ...o });
}

/** A rating or an age rule as a badge, its meaning in the title. */
export function ageBadge(rule: string, o: { large?: boolean } = {}): Html {
  const def = TICKETS_AGE_RULE_DEFS[rule as TicketsAgeRule];
  const cls = /^(18|18\+)$/.test(rule) ? "r18" : /^(15|16\+)$/.test(rule) ? "r15" : rule === "12A" || rule === "14-with-adult" ? "r12" : "ru";
  const label = def?.code === "14-with-adult" ? "14+ w/ adult" : (def?.label ?? rule);
  return `<span${attrs({ class: `tk-age tk-age--${cls}${o.large ? " tk-age--lg" : ""}`, title: def ? `${def.label}: ${def.statement}` : rule })}>${esc(label)}</span>`;
}

/** The status of a showtime as a word, or nothing when it is simply on sale with room. */
export function statusWord(s: Pick<ShowtimeView, "status" | "seatsLeft" | "change">): { word: string; tone: "sold" | "few" | "cancelled" | "moved" } | null {
  if (s.status === "cancelled") return { word: "Cancelled", tone: "cancelled" };
  if (s.status === "sold-out") return { word: "Sold out", tone: "sold" };
  if (s.change?.kind === "rescheduled") return { word: "Moved", tone: "moved" };
  if (s.seatsLeft <= 20) return { word: s.seatsLeft === 1 ? "1 left" : `${s.seatsLeft} left`, tone: "few" };
  return null;
}

/** A showtime as a button: the time, its format and price-from, and what stands in its way. A link to its seats while it is on sale. */
export function timeButton(ctx: PageCtx, s: ShowtimeView, o: { exchange?: string | undefined; showFormat?: boolean } = {}): Html {
  const status = statusWord(s);
  const access = s.access.map((a) => `<abbr class="tk-time__acc" title="${esc(ACCESS_LABEL[a] ?? a)}">${esc(ACCESS_SHORT[a] ?? a)}</abbr>`).join("");
  const fmt = o.showFormat === false ? "" : `<span class="tk-time__fmt">${esc(FORMAT_LABEL[s.format] ?? s.format)}</span>`;
  const club = s.memberFrom !== null && s.memberFrom < s.adultFrom ? `<span class="tk-time__club" title="Reel Club price">Club ${esc(money(s.memberFrom, { cents: true }))}</span>` : "";
  const price = s.status === "on-sale" ? `<span class="tk-time__from">${esc(money(s.adultFrom, { cents: true }))}</span>${club}` : "";
  const tag = status ? `<span class="tk-time__tag tk-time__tag--${status.tone}">${esc(status.word)}</span>` : "";
  const moved = s.change?.kind === "rescheduled" && s.change.from ? `<span class="tk-time__was">was ${esc(date(s.change.from.date, "short"))} ${esc(s.change.from.time)}</span>` : "";
  const inner = `<span class="tk-time__at">${esc(s.time)}</span><span class="tk-time__meta">${fmt}${access}${price}</span>${tag}${moved}`;
  const label = `${s.time}, ${FORMAT_LABEL[s.format] ?? s.format}${s.access.length ? `, ${s.access.map((a) => ACCESS_LABEL[a]).join(", ")}` : ""}${status ? `, ${status.word}` : `, from ${money(s.adultFrom, { cents: true })}`}${club ? `, Reel Club from ${money(s.memberFrom ?? 0, { cents: true })}` : ""}`;
  if (s.status !== "on-sale") return `<span class="tk-time tk-time--off tk-time--${status?.tone ?? "off"}" aria-label="${esc(label)}">${inner}</span>`;
  return `<a class="tk-time${status ? ` tk-time--${status.tone}` : ""}" href="${esc(seatsHref(ctx, s.id, { exchange: o.exchange }))}" aria-label="${esc(label)}" data-showing="${esc(s.id)}">${inner}</a>`;
}

/** The venues' photographs: CC0 pictures of auditoriums and stages (public/img, provenance in its manifest.json), given to each venue by its kind of room. */
const PHOTOS: Readonly<Record<string, readonly { rel: string; alt: string }[]>> = {
  cinema: [
    { rel: "img/cinema-01.jpg", alt: "Rows of red seats either side of lit steps in a darkened auditorium" },
    { rel: "img/cinema-02.jpg", alt: "Rows of black seats in a screen, lit from the front" },
    { rel: "img/cinema-03.jpg", alt: "A row of folded seats along an aisle in warm light" },
  ],
  theatre: [
    { rel: "img/theatre-01.jpg", alt: "A stage curtain lit amber before the show, the front rows in shadow" },
    { rel: "img/theatre-02.jpg", alt: "A single spotlight through haze on an empty stage" },
  ],
  hall: [
    { rel: "img/hall-01.jpg", alt: "A concert hall from above in red light, the floor full" },
    { rel: "img/hall-02.jpg", alt: "Haze and white light over a stage under a lighting rig" },
    { rel: "img/hall-03.jpg", alt: "A band in silhouette against warm stage lights" },
  ],
  foyer: [{ rel: "img/foyer-01.jpg", alt: "Curved timber walls of a foyer in warm light" }],
};

export interface Photo {
  src: string;
  alt: string;
}

/** The kind of room a venue's photographs show: a cinema's screen, a hall with a standing floor, or a playhouse. */
export const roomOf = (v: { kind: string; screens: readonly { kind: string }[] }): "cinema" | "hall" | "theatre" => (v.kind === "cinema" ? "cinema" : v.screens[0]?.kind === "hall" ? "hall" : "theatre");

/**
 * A venue's photograph: its room's kind decides which pool. A list passes each venue's place among the venues of its
 * kind it has shown (`nth`), so neighbours never share a picture; a venue alone is given one by its id.
 */
export function venuePhoto(ctx: PageCtx, v: { id: string; kind: string; screens: readonly { kind: string }[] }, nth?: number): Photo {
  const pool = PHOTOS[roomOf(v)] as readonly { rel: string; alt: string }[];
  let h = 0;
  for (const ch of v.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const p = pool[(nth ?? h) % pool.length] as { rel: string; alt: string };
  return { src: assetHref(ctx, p.rel), alt: p.alt };
}

/** Each venue's place among those of its kind of room, in the order given: what a list passes to `venuePhoto`. */
export function photoPlaces(venues: readonly { id: string; kind: string; screens: readonly { kind: string }[] }[]): Map<string, number> {
  const seen = new Map<string, number>();
  return new Map(venues.map((v) => {
    const n = seen.get(roomOf(v)) ?? 0;
    seen.set(roomOf(v), n + 1);
    return [v.id, n];
  }));
}

export const foyerPhoto = (ctx: PageCtx): Photo => ({ src: assetHref(ctx, "img/foyer-01.jpg"), alt: "Curved timber walls of a foyer in warm light" });

/** A small line of facts with dots between: "Film · Drama · 2h 31m". */
export const dotted = (parts: readonly (string | false | null | undefined)[]): string => parts.filter(Boolean).join(" · ");

/** "Korean, English subtitles". */
export const languageLine = (e: Pick<TicketsEvent, "language" | "subtitles">): string => (e.subtitles ? `${e.language}, ${e.subtitles} subtitles` : e.language);
