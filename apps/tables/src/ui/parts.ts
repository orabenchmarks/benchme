import { tablesRules as rules, type TablesTypes as T } from "@benchme/scenarios";
import { assetHref, attrs, esc, href, icon, picture, query, type Html, type PageCtx, type Picture } from "@benchme/site-ui";
import type { Photo } from "./photos.js";
import { CUISINE, DIETARY, FEATURE, priceBand, rating, shortDay } from "./words.js";

/** The words, links and small assemblies the pages share. */

export const pic = (ctx: PageCtx, photo: Photo): Picture => ({ src: assetHref(ctx, photo.rel), alt: photo.alt });

/** The party and the moment a visitor is looking for, as the pages carry them from one to the next in the address. */
export interface Looking {
  date?: string | undefined;
  time?: string | undefined;
  partySize: number;
  children: number;
}
export const lookingQuery = (l: Partial<Looking>): Record<string, string | number | undefined> => ({ date: l.date, time: l.time, partySize: l.partySize, children: l.children || undefined });
export const restaurantHref = (ctx: PageCtx, id: string, l?: Partial<Looking> & { menuId?: string | undefined; area?: string | undefined }, anchor = ""): string =>
  href(ctx.prefix, `/restaurants/${encodeURIComponent(id)}${l ? query({ ...lookingQuery(l), area: l.area, menuId: l.menuId }) : ""}${anchor}`);
export const searchHref = (ctx: PageCtx, params: Record<string, string | number | boolean | readonly string[] | undefined>): string => href(ctx.prefix, `/restaurants${query(params)}`);

/** The cities and their neighbourhoods, in the site's order. */
export interface Place {
  city: string;
  neighbourhoods: string[];
  count: number;
}
export function placesOf(rows: readonly Pick<T.Restaurant, "city" | "neighbourhood">[]): Place[] {
  const places: Place[] = [];
  for (const r of rows) {
    let p = places.find((x) => x.city === r.city);
    if (!p) places.push((p = { city: r.city, neighbourhoods: [], count: 0 }));
    p.count += 1;
    if (!p.neighbourhoods.includes(r.neighbourhood)) p.neighbourhoods.push(r.neighbourhood);
  }
  return places;
}

/** Seating times a visitor can ask for: on the half hour, lunch to late. */
export const ASK_TIMES = Array.from({ length: 22 }, (_, i) => rules.clockOf(12 * 60 + i * 30));

const options = (items: readonly { value: string; label: string }[], value: string | undefined): Html => items.map((o) => `<option${attrs({ value: o.value, selected: o.value === value })}>${esc(o.label)}</option>`).join("");
export const partyOptions = (max: number, value: number): Html => options(Array.from({ length: max }, (_, i) => ({ value: String(i + 1), label: i === 0 ? "1 guest" : `${i + 1} guests` })), String(value));

/**
 * The site's search: where (a city, or a neighbourhood of one), the date, the time and the party. One GET form of
 * native controls; it works the same with scripts off.
 */
export function tableSearch(ctx: PageCtx, places: readonly Place[], v: { where?: string | undefined; date?: string | undefined; time?: string | undefined; partySize?: number | undefined }, o: { compact?: boolean; submit?: string } = {}): Html {
  const where = `<option value="">All six cities</option>${places
    .map((p) => `<optgroup label="${esc(p.city)}"><option${attrs({ value: p.city, selected: v.where === p.city })}>All of ${esc(p.city)}</option>${p.neighbourhoods.map((n) => `<option${attrs({ value: `${p.city}/${n}`, selected: v.where === `${p.city}/${n}` })}>${esc(n)}, ${esc(p.city)}</option>`).join("")}</optgroup>`)
    .join("")}`;
  const field = (iconName: string, label: string, control: Html, cls = "") => `<div class="search-bar__field${cls}">${icon(iconName, "icon search-bar__icon")}<label><span class="search-bar__label">${esc(label)}</span>${control}</label></div>`;
  return `<form class="search-bar tt-search${o.compact ? " search-bar--compact" : ""}" method="get" action="${esc(href(ctx.prefix, "/restaurants"))}" role="search" aria-label="Find a table">
${field("pin", "Where", `<select name="where">${where}</select>`, " tt-search__where")}
${field("calendar", "Date", `<input type="date" name="date"${attrs({ value: v.date ?? ctx.today, min: ctx.today, max: rules.lastBookableDate() })}>`)}
${field("clock", "Time", `<select name="time">${options(ASK_TIMES.map((t) => ({ value: t, label: t })), v.time ?? "19:30")}</select>`)}
${field("users", "Party", `<select name="partySize">${partyOptions(20, v.partySize ?? 2)}</select>`)}
<div class="search-bar__submit"><button class="btn btn--primary btn--lg" type="submit">${icon("search", "icon icon--sm")}<span>${esc(o.submit ?? "Find a table")}</span></button></div></form>`;
}

/** A restaurant's free seating times near the time asked, as buttons that open its page at that time. */
export function slotButtons(ctx: PageCtx, c: Pick<rules.RestaurantCard, "id" | "open" | "times" | "name">, l: Looking): Html {
  if (!l.date || c.times === undefined) return "";
  if (c.open === false) return `<p class="tt-slots__none">${icon("clock", "icon icon--sm")}<span>Closed on ${esc(shortDay(l.date))}</span></p>`;
  if (c.times.length === 0) return `<p class="tt-slots__none">${icon("clock", "icon icon--sm")}<span>No table for ${l.partySize} near ${esc(l.time ?? "")}. <a class="link" href="${esc(restaurantHref(ctx, c.id, { ...l, time: undefined }, "#book"))}">See the whole day</a></span></p>`;
  return `<ul class="tt-slots" aria-label="Free tables at ${esc(c.name)}">${c.times.map((t) => `<li><a class="tt-slot" href="${esc(restaurantHref(ctx, c.id, { ...l, time: t }, "#book"))}">${esc(t)}</a></li>`).join("")}</ul>`;
}

/** One restaurant in a list: its picture, what and where it is, what it costs, and its free tables for the party asked. */
export function restaurantCard(ctx: PageCtx, c: rules.RestaurantCard, o: { photo: Photo; looking: Looking; variant?: "row" | "tile"; note?: string | undefined; level?: 2 | 3 }): Html {
  const link = restaurantHref(ctx, c.id, o.looking.date ? o.looking : undefined);
  const tags = [...c.dietary.map((d) => DIETARY[d]), ...c.features.map((f) => FEATURE[f].label)].slice(0, o.variant === "tile" ? 3 : 5);
  const h = `h${o.level ?? 3}`;
  const when = o.looking.date && c.times !== undefined ? `<div class="tt-card__slots"><p class="tt-card__slots-head">Tables for ${o.looking.partySize} · ${esc(shortDay(o.looking.date))}</p>${slotButtons(ctx, c, o.looking)}</div>` : "";
  return `<article class="tt-card tt-card--${o.variant ?? "row"}" data-id="${esc(c.id)}"><a class="tt-card__media" href="${esc(link)}" tabindex="-1" aria-hidden="true">${picture(pic(ctx, o.photo))}</a>
<div class="tt-card__body"><p class="tt-card__eyebrow">${esc(CUISINE[c.cuisine])} · ${esc(o.variant === "tile" ? c.city : `${c.neighbourhood}, ${c.city}`)}</p>
<${h} class="tt-card__name"><a href="${esc(link)}">${esc(c.name)}</a></${h}>
<p class="tt-card__meta">${rating(c.rating, c.reviews)}<span class="tt-dot" aria-hidden="true">·</span>${priceBand(c.priceBand)}<span class="tt-dot" aria-hidden="true">·</span><span class="tt-spend">$${c.typicalSpend} a head</span></p>
${o.note ? `<p class="tt-card__note">${esc(o.note)}</p>` : `<p class="tt-card__text">${esc(c.description)}</p>`}
${tags.length ? `<ul class="tt-tags">${tags.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}${when}</div></article>`;
}

/** A drawing for where there is no photograph: a plate, a knife and a fork. */
export const plateDrawing = (cls = "tt-drawing"): Html =>
  `<svg class="${esc(cls)}" viewBox="0 0 120 80" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="60" cy="40" r="26"/><circle cx="60" cy="40" r="18" opacity=".5"/><path d="M22 18v18M18 18v10a4 4 0 0 0 8 0V18M22 40v24M98 18c-4 2-6 9-6 18h6v28"/></g></svg>`;
