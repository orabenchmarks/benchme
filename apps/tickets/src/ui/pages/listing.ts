import type { TicketsEvent } from "@benchme/scenarios";
import { appliedFilters, attrs, date, emptyState, esc, href, icon, pager, plural, sortBar, type Html, type PageCtx, type PageSlice } from "@benchme/site-ui";
import type { EventSummary } from "../../services/catalog.js";
import type { ShowtimeView, VenueView } from "../../services/views.js";
import { ACCESS_LABEL, FORMAT_LABEL, KIND_LABEL, KIND_PLURAL, addDays, ageBadge, dayLabel, dotted, eventHref, languageLine, posterOf, runtime, timeButton } from "../parts.js";

/** What a listing is asked for, as its address carries it. */
export interface ListingQuery {
  query?: string | undefined;
  city?: string | undefined;
  when?: string | undefined;
  date?: string | undefined;
  kind?: string | undefined;
  genre?: string | undefined;
  format?: string | undefined;
  access?: string | undefined;
  venue?: string | undefined;
  sort: "soonest" | "title" | "price-low";
  page?: string | undefined;
}

export const WHEN: readonly { value: string; label: string }[] = [
  { value: "today", label: "Today" },
  { value: "tomorrow", label: "Tomorrow" },
  { value: "weekend", label: "This weekend" },
  { value: "week", label: "Next 7 days" },
];
export const KINDS = ["film", "live", "concert", "theatre", "comedy", "family"] as const;
export const SORTS = [
  { value: "soonest", label: "Soonest first" },
  { value: "title", label: "Title, A to Z" },
  { value: "price-low", label: "Price, lowest first" },
] as const;

export interface ListingData {
  q: ListingQuery;
  slice: PageSlice<EventSummary>;
  events: Map<string, TicketsEvent>;
  times: Map<string, ShowtimeView[]>;
  cities: readonly string[];
  genres: readonly string[];
  venues: readonly VenueView[];
  /** For an empty list: what dropping each filter would find. */
  hints: readonly { label: string; count: number; href: string }[];
  problem?: string | undefined;
}

/** The query as an address keeps it, without `drop` and without the page: what a filter link or a sort form starts from. */
export function listingParams(q: ListingQuery, drop: readonly (keyof ListingQuery)[] = []): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of ["query", "city", "when", "date", "kind", "genre", "format", "access", "venue", "sort"] as const) {
    const v = q[key];
    if (v && !drop.includes(key) && !(key === "sort" && v === "soonest")) out[key] = v;
  }
  return out;
}

const qs = (params: Record<string, string>): string => {
  const s = new URLSearchParams(params).toString();
  return s ? `?${s}` : "";
};

function radios(name: string, legend: string, options: readonly { value: string; label: string }[], value: string | undefined, any: string): Html {
  const opts = [{ value: "", label: any }, ...options]
    .map((o) => `<label class="check"><input${attrs({ type: "radio", name, value: o.value, checked: (value ?? "") === o.value })}><span class="check__body"><span class="check__label">${esc(o.label)}</span></span></label>`)
    .join("");
  return `<fieldset class="filter-group"><legend class="filter-group__legend">${esc(legend)}</legend>${opts}</fieldset>`;
}

function selectGroup(name: string, legend: string, options: readonly { value: string; label: string }[], value: string | undefined, any: string): Html {
  return `<fieldset class="filter-group"><legend class="filter-group__legend"><label for="f-${name}">${esc(legend)}</label></legend><select class="field__input field__select" id="f-${name}" name="${name}"><option value="">${esc(any)}</option>${options.map((o) => `<option${attrs({ value: o.value, selected: o.value === value })}>${esc(o.label)}</option>`).join("")}</select></fieldset>`;
}

/** The filters beside the list: one GET form, applied as it changes when scripts run, by its button when they do not. */
function rail(ctx: PageCtx, d: ListingData): Html {
  const q = d.q;
  const venues = d.venues.filter((v) => !q.city || v.city.toLowerCase() === q.city.toLowerCase());
  const applied = (["city", "when", "date", "kind", "genre", "format", "access", "venue"] as const).filter((k) => q[k]).length;
  const hidden = [q.query ? `<input type="hidden" name="query" value="${esc(q.query)}">` : "", q.sort !== "soonest" ? `<input type="hidden" name="sort" value="${esc(q.sort)}">` : ""].join("");
  // A day of its own, picked from a calendar, wins over the quick choices.
  const day = `<label class="tk-datefield"><span>Or a day</span><input class="field__input" type="date" name="date"${q.date ? ` value="${esc(q.date)}"` : ""} min="${esc(ctx.today)}" max="${esc(addDays(ctx.today, 20))}"></label>`;
  const groups = [
    selectGroup("city", "City", d.cities.map((c) => ({ value: c, label: c })), q.city, "All six cities"),
    radios("when", "When", WHEN, q.date ? undefined : q.when, "Any day").replace("</fieldset>", `${day}</fieldset>`),
    radios("kind", "What", KINDS.map((k) => ({ value: k, label: k === "live" ? "Anything live" : (KIND_PLURAL[k] ?? k) })), q.kind, "Everything"),
    selectGroup("genre", "Genre", d.genres.map((g) => ({ value: g, label: g[0]?.toUpperCase() + g.slice(1) })), q.genre, "Any genre"),
    radios("format", "Format", (["2d", "3d", "large", "live"] as const).map((f) => ({ value: f, label: f === "large" ? "Vista large format" : (FORMAT_LABEL[f] ?? f) })), q.format, "Any format"),
    radios("access", "Accessible showings", (["captioned", "audio-described", "relaxed"] as const).map((a) => ({ value: a, label: ACCESS_LABEL[a] ?? a })), q.access, "Any showing"),
    selectGroup("venue", "Venue", venues.map((v) => ({ value: v.id, label: q.city ? v.name : `${v.name}, ${v.city}` })), q.venue, "Any venue"),
  ].join("");
  return `<aside class="filters tk-filters" aria-label="Filters" data-ui="filters"><details class="filters__details" open><summary class="filters__summary">${icon("filter", "icon icon--sm")}<span>Filters</span>${applied ? `<span class="filters__count">${applied}</span>` : ""}</summary>
<form class="filters__form" method="get" action="${esc(href(ctx.prefix, "/whats-on"))}" data-ui="live-filter">${hidden}${groups}
<div class="filters__actions"><button class="btn btn--primary btn--sm" type="submit">Apply filters</button><a class="link" href="${esc(href(ctx.prefix, `/whats-on${qs(q.query ? { query: q.query } : {})}`))}">Clear all</a></div></form></details></aside>`;
}

/** An event in the list: its poster, what it is, and its next showtimes by day and venue. */
function row(ctx: PageCtx, s: EventSummary, e: TicketsEvent | undefined, times: readonly ShowtimeView[]): Html {
  // The first day it is on, three venues at most: the rest is one click away on the event's own page.
  const day = times[0]?.date;
  const here = times.filter((t) => t.date === day);
  const venues = [...new Set(here.map((t) => t.venue.id))];
  const shownVenues = venues.slice(0, 3);
  const shown = day
    ? `<div class="tk-row__day"><p class="tk-row__date">${esc(dayLabel(day, ctx.today))}<span>${esc(date(day, "short"))}</span></p>${shownVenues
        .map((v) => {
          const at = here.filter((t) => t.venue.id === v).slice(0, 6);
          return `<div class="tk-row__venue"><p class="tk-row__vname">${esc(at[0]?.venue.name ?? "")}<span>${esc(at[0]?.venue.city ?? "")}</span></p><div class="tk-times">${at.map((t) => timeButton(ctx, t)).join("")}</div></div>`;
        })
        .join("")}${venues.length > shownVenues.length ? `<p class="tk-row__also">Also at ${esc(plural(venues.length - shownVenues.length, "more venue"))} that day</p>` : ""}</div>`
    : "";
  const more = `<a class="arrow-link tk-row__more" href="${esc(eventHref(ctx, s.id))}#showtimes"><span>${s.showings > 1 ? `All ${s.showings} ${s.kind === "film" ? "showtimes" : "dates"}` : "Details and tickets"}</span>${icon("arrow-right", "icon icon--sm")}</a>`;
  return `<article class="tk-row" data-id="${esc(s.id)}"><a class="tk-row__poster" href="${esc(eventHref(ctx, s.id))}" tabindex="-1" aria-hidden="true">${posterOf(ctx, e ?? s)}</a>
<div class="tk-row__body"><p class="tk-row__kind">${esc(KIND_LABEL[s.kind] ?? s.kind)} · ${esc(s.genre)}</p><h2 class="tk-row__title"><a href="${esc(eventHref(ctx, s.id))}">${esc(s.title)}</a></h2>
<p class="tk-row__facts">${ageBadge(s.ageRule)}<span>${esc(dotted([runtime(s.runtimeMinutes), s.kind === "film" ? languageLine(s) : null, s.formats.map((f) => FORMAT_LABEL[f] ?? f).join(" / ")]))}</span></p>
${e?.tagline ? `<p class="tk-row__tagline">${esc(e.tagline)}</p>` : ""}
<div class="tk-row__times">${shown || `<p class="tk-muted">No showtimes left that match.</p>`}${more}</div></div>
<div class="tk-row__aside">${s.fromPrice !== null ? `<p class="tk-row__price"><span>from</span> <strong>$${esc(s.fromPrice.toFixed(2))}</strong></p>` : ""}<p class="tk-row__where">${esc(s.cities.join(", "))}</p></div></article>`;
}

function chipsOf(ctx: PageCtx, d: ListingData): Html {
  const q = d.q;
  const label: Partial<Record<keyof ListingQuery, string>> = {
    query: q.query ? `“${q.query}”` : undefined,
    city: q.city,
    when: WHEN.find((w) => w.value === q.when)?.label,
    date: q.date ? date(q.date, "short") : undefined,
    kind: q.kind ? (q.kind === "live" ? "Live" : KIND_PLURAL[q.kind]) : undefined,
    genre: q.genre,
    format: q.format ? (q.format === "large" ? "Vista" : FORMAT_LABEL[q.format]) : undefined,
    access: q.access ? ACCESS_LABEL[q.access] : undefined,
    venue: q.venue ? (d.venues.find((v) => v.id === q.venue)?.name ?? q.venue) : undefined,
  };
  return appliedFilters(
    (Object.keys(label) as (keyof ListingQuery)[]).flatMap((k) => (label[k] ? [{ label: label[k] as string, removeHref: href(ctx.prefix, `/whats-on${qs(listingParams(q, [k, ...(k === "city" ? (["venue"] as const) : [])]))}`) }] : [])),
  );
}

/** The heading a listing has, from what it is narrowed to. */
export function listingTitle(q: ListingQuery, venues: readonly VenueView[]): string {
  const what = q.kind ? (q.kind === "live" ? "Live shows" : q.kind === "film" ? "Films" : (KIND_PLURAL[q.kind] ?? "Events")) : "What's on";
  const venue = q.venue ? venues.find((v) => v.id === q.venue)?.name : undefined;
  const where = venue ? ` at ${venue}` : q.city ? ` in ${q.city}` : "";
  const when = q.when ? ` ${WHEN.find((w) => w.value === q.when)?.label.toLowerCase() ?? ""}` : q.date ? ` on ${date(q.date, "short")}` : "";
  return q.query ? `Results for “${q.query}”` : `${what}${where}${when}`.replace(/ today$/, " today").trim();
}

export function listingPage(ctx: PageCtx, d: ListingData): Html {
  const { q, slice } = d;
  const params = listingParams(q);
  const count = slice.total === 0 ? "Nothing matches" : `${plural(slice.total, "event")}${slice.pages > 1 ? ` · showing ${slice.from}–${slice.to}` : ""}`;
  const hiddenForSort = listingParams(q, ["sort"]);
  const sort = sortBar({ action: href(ctx.prefix, "/whats-on"), count, name: "sort", value: q.sort, options: SORTS, hidden: hiddenForSort });
  const empty = emptyState({
    icon: "search",
    title: d.problem ? "That search could not be read" : "Nothing on matches all of that",
    text: d.problem ?? (d.hints.length ? "Each filter narrows the list further. Here is what you would find with one of them taken off:" : "Nothing is on that matches those words. Try a title, a genre, or a performer's or director's name, or browse everything on."),
    action: `${d.hints.length ? `<ul class="tk-hints">${d.hints.map((h) => `<li><a class="tk-hint" href="${esc(h.href)}">Without ${esc(h.label)}<span>${esc(plural(h.count, "event"))}</span></a></li>`).join("")}</ul>` : ""}<a class="btn btn--secondary" href="${esc(href(ctx.prefix, "/whats-on"))}">See everything on</a>`,
  });
  const list = slice.items.length ? `<div class="tk-rows">${slice.items.map((s) => row(ctx, s, d.events.get(s.id), d.times.get(s.id) ?? [])).join("")}</div>` : empty;
  const pages = pager({ page: slice.page, pages: slice.pages, hrefFor: (n) => href(ctx.prefix, `/whats-on${qs({ ...params, ...(n > 1 ? { page: String(n) } : {}) })}`), label: "Pages of results" });
  return `<div class="tk-listing-head"><div class="container"><p class="tk-eyebrow">${esc(q.city ? `${q.city} · ` : "")}Tickets for films and live events</p><h1 class="tk-listing-head__title">${esc(listingTitle(q, d.venues))}</h1>${chipsOf(ctx, d)}</div></div>
<div class="container listing tk-listing">${rail(ctx, d)}<section class="listing__results" aria-label="Results"><div data-live-region="results">${sort}${list}${pages}</div></section></div>`;
}
