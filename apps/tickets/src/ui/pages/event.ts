import type { TicketsEvent } from "@benchme/scenarios";
import { breadcrumb, button, date, esc, href, icon, money, plural, type Html, type PageCtx } from "@benchme/site-ui";
import type { EventSummary, PriceList } from "../../services/catalog.js";
import type { EventDetail, ShowtimeView } from "../../services/views.js";
import { FORMAT_LABEL, FORMAT_NOTE, KIND_LABEL, ACCESS_LABEL, ageBadge, artHref, dayLabel, dotted, eventHref, languageLine, posterOf, runtime, seatsHref, statusWord, timeButton, venueHref } from "../parts.js";

export interface EventData {
  event: EventDetail;
  /** Every showtime still to come, cancelled ones marked. */
  times: ShowtimeView[];
  city: string | undefined;
  day: string | undefined;
  /** For a live event: each night's prices by area. */
  prices: Map<string, PriceList>;
  related: { summary: EventSummary; event: TicketsEvent | undefined }[];
  /** The order this visit is choosing new seats for, when it is exchanging one. */
  exchange?: string | undefined;
}

const cap = (s: string) => `${s[0]?.toUpperCase() ?? ""}${s.slice(1)}`;

function heroBlock(ctx: PageCtx, d: EventData): Html {
  const e = d.event;
  const facts = [
    ageBadge(e.ageRule, { large: true }),
    `<span>${esc(runtime(e.runtimeMinutes))}${e.interval ? " incl. interval" : ""}</span>`,
    `<span>${esc(cap(e.genre))}</span>`,
    e.kind === "film" ? `<span>${esc(languageLine(e))}</span>` : "",
    `<span>${esc(e.formats.map((f) => FORMAT_LABEL[f] ?? f).join(" · "))}</span>`,
  ].filter(Boolean);
  const crumbs = breadcrumb([{ label: "What's on", href: href(ctx.prefix, "/whats-on") }, { label: e.kind === "film" ? "Films" : "Live", href: href(ctx.prefix, `/whats-on?kind=${e.kind === "film" ? "film" : "live"}`) }, { label: e.title }]);
  return `<section class="tk-ev-hero" data-section="hero"><img class="tk-ev-hero__art" src="${esc(artHref(ctx, e, "backdrop"))}" alt="" width="1600" height="900" fetchpriority="high"><div class="container tk-ev-hero__inner">${crumbs}
<div class="tk-ev-hero__grid"><div class="tk-ev-hero__poster">${posterOf(ctx, e, { eager: true })}</div><div class="tk-ev-hero__copy"><p class="tk-eyebrow">${esc(KIND_LABEL[e.kind] ?? e.kind)}${e.kind !== "film" ? ` · ${esc(e.genre)}` : ""}</p>
<h1 class="tk-ev-hero__title">${esc(e.title)}</h1><p class="tk-ev-hero__tagline">${esc(e.tagline)}</p><p class="tk-ev-hero__facts">${facts.join("")}</p>
<div class="tk-ev-hero__actions">${button({ label: e.kind === "film" ? "Choose a showtime" : "Choose a date", href: "#showtimes", size: "lg", icon: "ticket" })}<p class="tk-ev-hero__where">${icon("pin", "icon icon--sm")}<span>${esc(plural(e.venues.length, "venue"))} in ${esc([...new Set(e.venues.map((v) => v.city))].join(", ") || "no city yet")}</span></p></div></div></div></div></section>`;
}

/**
 * Showtimes one day at a time: the cities as tabs, the days as a strip, then each venue's times by format. `link`
 * gives the address of a city and day (the event's page, or an exchange's).
 */
export function showtimePicker(ctx: PageCtx, d: { times: readonly ShowtimeView[]; city: string | undefined; day: string | undefined; exchange?: string | undefined; link: (q: { city?: string | undefined; date?: string | undefined }) => string }): Html {
  const cities = [...new Set(d.times.map((t) => t.venue.city))].sort();
  const inCity = d.times.filter((t) => !d.city || t.venue.city === d.city);
  const days = [...new Set(inCity.map((t) => t.date))].sort();
  const day = d.day && days.includes(d.day) ? d.day : days[0];
  const q = (more: { date?: string | undefined }) => d.link({ city: d.city, date: day, ...more });
  const cityTabs = `<nav class="tk-tabs" aria-label="City"><ul>${[{ city: undefined as string | undefined, label: "All cities" }, ...cities.map((c) => ({ city: c, label: c }))]
    .map((c) => `<li><a class="tk-tab"${(c.city ?? "") === (d.city ?? "") ? ' aria-current="page"' : ""} href="${esc(`${d.link({ city: c.city })}#showtimes`)}">${esc(c.label)}</a></li>`)
    .join("")}</ul></nav>`;
  const strip = `<nav class="tk-days" aria-label="Day"><ul>${days
    .slice(0, 21)
    .map((x) => `<li><a class="tk-day"${x === day ? ' aria-current="date"' : ""} href="${esc(`${q({ date: x })}#showtimes`)}"><span class="tk-day__dow">${esc(dayLabel(x, ctx.today).replace(/ \d.*$/, ""))}</span><span class="tk-day__n">${esc(String(Number(x.slice(8))))}</span><span class="tk-day__m">${esc(date(x, "short").slice(-3))}</span></a></li>`)
    .join("")}</ul></nav>`;
  const today = inCity.filter((t) => t.date === day);
  const venues = [...new Set(today.map((t) => t.venue.id))];
  const groups = venues
    .map((v) => {
      const at = today.filter((t) => t.venue.id === v);
      const first = at[0] as ShowtimeView;
      const formats = [...new Set(at.map((t) => t.format))];
      return `<div class="tk-vgroup"><div class="tk-vgroup__head"><h3 class="tk-vgroup__name"><a href="${esc(venueHref(ctx, first.venue.id))}">${esc(first.venue.name)}</a></h3><p class="tk-vgroup__where">${esc(dotted([first.venue.neighbourhood, first.venue.city]))}</p></div>${formats
        .map((f) => `<div class="tk-vgroup__fmt"><p class="tk-vgroup__label">${esc(FORMAT_NOTE[f] ?? f)}</p><div class="tk-times">${at.filter((t) => t.format === f).map((t) => timeButton(ctx, t, { exchange: d.exchange, showFormat: false })).join("")}</div></div>`)
        .join("")}</div>`;
    })
    .join("");
  const legend = `<p class="tk-times-legend"><span><abbr>CC</abbr> Captioned</span><span><abbr>AD</abbr> Audio described</span><span><abbr>RX</abbr> Relaxed</span><span>Prices are an adult ticket, from</span></p>`;
  return `${cityTabs}${strip}<h3 class="tk-showtimes__day">${esc(day ? `${dayLabel(day, ctx.today)}${dayLabel(day, ctx.today).startsWith("To") ? `, ${date(day, "short")}` : ""}` : "")}</h3>${groups || `<p class="tk-muted">No showtimes on this day.</p>`}${legend}`;
}

function filmTimes(ctx: PageCtx, d: EventData): Html {
  return showtimePicker(ctx, { times: d.times, city: d.city, day: d.day, exchange: d.exchange, link: (q) => eventHref(ctx, d.event.id, { city: q.city, date: q.date, exchange: d.exchange }) });
}

function liveNights(ctx: PageCtx, d: EventData): Html {
  const nights = d.times.map((t) => {
    const status = statusWord(t);
    const list = d.prices.get(t.id);
    const tiers = (list?.tiers ?? []).filter((x) => x.prices.adult !== undefined);
    const prices = tiers.length
      ? `<ul class="tk-night__tiers">${tiers.map((x) => `<li class="${x.free === 0 ? "is-gone" : ""}"><span>${esc(x.name)}${x.onRequest ? " (on request)" : ""}</span><strong>${x.free === 0 ? "Sold out" : esc(money(x.prices.adult as number, { cents: true }))}</strong></li>`).join("")}</ul>`
      : "";
    const action =
      t.status === "on-sale"
        ? button({ label: "Choose seats", href: seatsHref(ctx, t.id, { exchange: d.exchange }), size: "sm" })
        : `<span class="tk-night__off">${esc(status?.word ?? "Not on sale")}</span>`;
    const change = t.change ? `<p class="tk-night__change">${icon("alert", "icon icon--sm")}<span>${t.change.kind === "cancelled" ? "Cancelled" : `Moved from ${date(t.change.from?.date ?? "", "short")} at ${t.change.from?.time ?? ""}`}: ${esc(t.change.reason)}</span></p>` : "";
    return `<li class="tk-night${t.status === "cancelled" ? " tk-night--cancelled" : ""}"><div class="tk-night__date"><span class="tk-night__dow">${esc(date(t.date, "short").slice(0, 3))}</span><span class="tk-night__d">${esc(String(Number(t.date.slice(8))))}</span><span class="tk-night__mon">${esc(date(t.date, "short").slice(-3))}</span></div>
<div class="tk-night__body"><p class="tk-night__when">${esc(t.time)} · doors ${esc(t.doorsTime)}${t.bandLabel !== "Standard" ? ` · <span class="tk-band">${esc(t.bandLabel)}</span>` : ""}${status && status.tone === "few" ? ` · <span class="tk-few">${esc(status.word)}</span>` : ""}</p><p class="tk-night__venue"><a href="${esc(venueHref(ctx, t.venue.id))}">${esc(t.venue.name)}</a>, ${esc(t.venue.city)}</p>${prices}${change}</div><div class="tk-night__action">${action}</div></li>`;
  });
  return nights.length ? `<ul class="tk-nights">${nights.join("")}</ul>` : `<p class="tk-muted">No dates left on sale.</p>`;
}

function about(ctx: PageCtx, d: EventData): Html {
  const e = d.event;
  const roles = [...new Set(e.people.map((p) => p.role))];
  const credits = roles.map((r) => `<div><dt>${esc(r === "Cast" ? "Starring" : r)}</dt><dd>${esc(e.people.filter((p) => p.role === r).map((p) => p.name).join(", "))}</dd></div>`).join("");
  const types = e.ticketTypeDetails.map((t) => `<li><span class="tk-ttype__name">${esc(t.label)}</span><span class="tk-ttype__who">${esc(t.whoFor)}${t.atTheDoor ? ` <em>${esc(t.atTheDoor)}</em>` : ""}</span></li>`).join("");
  const where = e.venues.map((v) => `<li><a href="${esc(venueHref(ctx, v.id))}">${esc(v.name)}</a><span>${esc(v.city)} · ${esc(plural(v.showings, e.kind === "film" ? "showing" : "night"))}, ${esc(v.firstDate === v.lastDate ? date(v.firstDate, "short") : `${date(v.firstDate, "short")} – ${date(v.lastDate, "short")}`)}</span></li>`).join("");
  return `<aside class="tk-about"><section class="tk-panel"><h2 class="tk-panel__title">${e.kind === "film" ? "About the film" : "About the show"}</h2><p class="tk-synopsis">${esc(e.synopsis)}</p><dl class="tk-credits">${credits}<div><dt>Runtime</dt><dd>${esc(runtime(e.runtimeMinutes))}${e.interval ? ", with an interval" : ""}</dd></div><div><dt>Language</dt><dd>${esc(languageLine(e))}</dd></div></dl></section>
<section class="tk-panel tk-panel--age"><h2 class="tk-panel__title">Who can come</h2><p class="tk-agebox">${ageBadge(e.ageRule, { large: true })}<span>${esc(e.ageStatement)}</span></p><a class="arrow-link" href="${esc(href(ctx.prefix, "/help/age-ratings"))}"><span>About age ratings</span>${icon("arrow-right", "icon icon--sm")}</a></section>
<section class="tk-panel"><h2 class="tk-panel__title">Tickets sold for it</h2><ul class="tk-ttypes">${types}</ul></section>
<section class="tk-panel"><h2 class="tk-panel__title">Where it's on</h2><ul class="tk-where">${where || "<li>No dates left.</li>"}</ul></section></aside>`;
}

export function eventPage(ctx: PageCtx, d: EventData): Html {
  const e = d.event;
  const changes = d.times.filter((t) => t.change);
  const note = changes.length
    ? `<div class="tk-changes">${changes
        .slice(0, 3)
        .map((t) => `<p class="notice notice--warn">${icon("alert")}<span class="notice__body"><strong>${esc(t.change?.kind === "cancelled" ? "Cancelled" : "Moved")}: ${esc(date(t.date, "short"))} at ${esc(t.time)}, ${esc(t.venue.name)}.</strong> ${esc(t.change?.reason ?? "")}${t.change?.kind === "rescheduled" && t.change.from ? ` It was first on ${esc(date(t.change.from.date, "short"))} at ${esc(t.change.from.time)}.` : ""}</span></p>`)
        .join("")}</div>`
    : "";
  const exchanging = d.exchange ? `<p class="notice notice--info">${icon("refresh")}<span class="notice__body"><strong>Exchanging order ${esc(d.exchange)}.</strong> Choose the new showtime; the seats you pick replace the ones you have.</span></p>` : "";
  const access = [...new Set(d.times.flatMap((t) => t.access))];
  const times = `<section class="tk-showtimes" id="showtimes" aria-labelledby="showtimes-title"><div class="tk-showtimes__head"><h2 class="tk-section-title" id="showtimes-title">${e.kind === "film" ? "Showtimes" : "Dates and tickets"}</h2>${access.length ? `<p class="tk-showtimes__acc">${icon("accessible", "icon icon--sm")}<span>${esc(access.map((a) => ACCESS_LABEL[a]).join(", "))} showings</span></p>` : ""}</div>${exchanging}${note}${e.kind === "film" ? filmTimes(ctx, d) : liveNights(ctx, d)}</section>`;
  const related = d.related.length
    ? `<section class="section tk-related"><div class="container"><h2 class="tk-section-title">You might also like</h2><ul class="tk-grid tk-grid--6">${d.related
        .map((r) => `<li class="tk-card"><a class="tk-card__link" href="${esc(eventHref(ctx, r.summary.id))}">${posterOf(ctx, r.event ?? r.summary)}<span class="tk-card__body"><span class="tk-card__title">${esc(r.summary.title)}</span><span class="tk-card__meta">${ageBadge(r.summary.ageRule)}<span>${esc(runtime(r.summary.runtimeMinutes))}</span></span></span></a></li>`)
        .join("")}</ul></div></section>`
    : "";
  return `${heroBlock(ctx, d)}<div class="container tk-ev-body">${times}${about(ctx, d)}</div>${related}`;
}
