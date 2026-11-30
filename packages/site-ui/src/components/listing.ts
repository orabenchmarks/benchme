import { attrs, cx, esc, type Html } from "../html.js";
import { icon } from "../icons.js";
import { badge, chips, picture, type Picture, type Tone } from "./basics.js";
import { check, type Option } from "./forms.js";

/** What a listing page is made of: the cards, the rail of filters beside them, the bar above them. */

export interface ResultCard {
  href: string;
  image: Picture;
  /** A small line above the title: what kind of thing it is, where. */
  eyebrow?: string;
  title: string;
  /** Markup beside the title (stars). */
  titleAside?: Html;
  /** Lines under the title: where it is, what it has. */
  meta?: readonly string[];
  chips?: readonly string[];
  badges?: readonly { label: string; tone?: Tone }[];
  /** Markup that sits with the price (a review score): beside it on a phone, above it on a wide screen. */
  aside?: Html;
  /** A line of good news under the body: free cancellation, breakfast included. */
  perks?: readonly string[];
  price?: { prefix?: string; amount: string; unit?: string; was?: string; note?: string };
  cta?: string;
  /** An id for whoever reads the page by its attributes. */
  id?: string;
}

/** One result of a search: the photograph, what it is, why you might want it, what it costs. "row" beside each other, "tile" stacked. */
export function resultCard(c: ResultCard, variant: "row" | "tile" = "row"): Html {
  const badges = c.badges?.length ? `<div class="result__badges">${c.badges.map((b) => badge(b.label, b.tone)).join("")}</div>` : "";
  const aside = c.aside ? `<div class="result__aside">${c.aside}</div>` : "";
  const price = c.price
    ? `<div class="result__price">${aside}${c.price.was ? `<s class="result__was">${esc(c.price.was)}</s>` : ""}<p class="result__amount">${c.price.prefix ? `<span class="result__prefix">${esc(c.price.prefix)}</span> ` : ""}<strong>${esc(c.price.amount)}</strong>${
        c.price.unit ? ` <span class="result__unit">${esc(c.price.unit)}</span>` : ""
      }</p>${c.price.note ? `<p class="result__note">${esc(c.price.note)}</p>` : ""}${c.cta ? `<span class="btn btn--primary btn--sm result__cta">${esc(c.cta)}</span>` : ""}</div>`
    : aside
      ? `<div class="result__price">${aside}</div>`
      : "";
  return `<article${attrs({ class: `result result--${variant}`, "data-id": c.id })}><a class="result__link" href="${esc(c.href)}">
<div class="result__media">${picture(c.image)}${badges}</div>
<div class="result__body"><div class="result__head">${c.eyebrow ? `<p class="result__eyebrow">${esc(c.eyebrow)}</p>` : ""}<h3 class="result__title">${esc(c.title)}${c.titleAside ? ` ${c.titleAside}` : ""}</h3></div>
${(c.meta ?? []).map((m) => `<p class="result__meta">${esc(m)}</p>`).join("")}${chips(c.chips ?? [])}${c.perks?.length ? `<ul class="result__perks">${c.perks.map((p) => `<li>${icon("check", "icon icon--sm")}<span>${esc(p)}</span></li>`).join("")}</ul>` : ""}</div>
${price}</a></article>`;
}

/** A photograph that is a link, with a name and a line under it: a destination, a collection. */
export function tile(o: { href: string; image: Picture; title: string; text?: string; meta?: string; cls?: string }): Html {
  return `<a class="${cx("tile", o.cls)}" href="${esc(o.href)}"><span class="tile__media">${picture(o.image)}</span><span class="tile__body"><span class="tile__title">${esc(o.title)}</span>${o.text ? `<span class="tile__text">${esc(o.text)}</span>` : ""}${
    o.meta ? `<span class="tile__meta">${esc(o.meta)}</span>` : ""
  }</span></a>`;
}

export type FilterGroup =
  | { kind: "checks"; legend: string; name: string; options: readonly (Option & { checked?: boolean; count?: number })[] }
  | { kind: "radios"; legend: string; name: string; options: readonly (Option & { checked?: boolean })[] }
  | { kind: "range"; legend: string; min: { name: string; label: string; value?: string | number | undefined }; max: { name: string; label: string; value?: string | number | undefined }; unit?: string }
  | { kind: "toggles"; legend: string; options: readonly { name: string; label: string; checked?: boolean; detail?: string }[] };

function filterGroup(g: FilterGroup): Html {
  let body = "";
  if (g.kind === "checks") body = g.options.map((o) => check({ label: o.label, name: g.name, value: o.value, checked: o.checked ?? false, ...(o.count !== undefined ? { aside: String(o.count) } : {}) })).join("");
  else if (g.kind === "radios") body = g.options.map((o) => check({ type: "radio", label: o.label, name: g.name, value: o.value, checked: o.checked ?? false })).join("");
  else if (g.kind === "toggles") body = g.options.map((o) => check({ label: o.label, name: o.name, value: "1", checked: o.checked ?? false, ...(o.detail ? { detail: o.detail } : {}) })).join("");
  else {
    const input = (r: { name: string; label: string; value?: string | number | undefined }) => `<label class="range__field"><span>${esc(r.label)}</span><input${attrs({ type: "number", name: r.name, value: r.value, min: 0, inputmode: "numeric", placeholder: g.unit })}></label>`;
    body = `<div class="range">${input(g.min)}<span class="range__dash" aria-hidden="true">–</span>${input(g.max)}</div>`;
  }
  return `<fieldset class="filter-group"><legend class="filter-group__legend">${esc(g.legend)}</legend>${body}</fieldset>`;
}

/**
 * The filters beside a list: one GET form. `hidden` carries what the search already holds (where, when, who), so
 * applying a filter keeps it. With scripts on the kit submits on every change and swaps the results in place
 * (`data-ui="live-filter"`, the region marked `data-live-region`); with scripts off, the Apply button does it.
 * The rail is a <details>, sent open: beside the list on a wide screen, and folded above it on a phone by the kit's
 * script (with scripts off it stays open there, long but whole).
 */
export function filterRail(o: { action: string; groups: readonly FilterGroup[]; hidden?: Readonly<Record<string, string | readonly string[]>>; clearHref: string; applied?: number; title?: string }): Html {
  const hidden = Object.entries(o.hidden ?? {})
    .flatMap(([k, v]) => (Array.isArray(v) ? v : [v]).map((x) => `<input type="hidden" name="${esc(k)}" value="${esc(x as string)}">`))
    .join("");
  return `<aside class="filters" aria-label="Filters" data-ui="filters"><details class="filters__details" open><summary class="filters__summary">${icon("filter", "icon icon--sm")}<span>${esc(o.title ?? "Filters")}</span>${o.applied ? `<span class="filters__count">${o.applied}</span>` : ""}</summary>
<form class="filters__form" method="get" action="${esc(o.action)}" data-ui="live-filter">${hidden}${o.groups.map(filterGroup).join("")}
<div class="filters__actions"><button class="btn btn--primary btn--sm" type="submit">Apply filters</button><a class="link" href="${esc(o.clearHref)}">Clear all</a></div></form></details></aside>`;
}

/** The bar over a list: how many there are, and how they are ordered. Its own small GET form, the rest of the search kept in `hidden`. */
export function sortBar(o: { action: string; count: string; name: string; options: readonly Option[]; value: string; hidden?: Readonly<Record<string, string | readonly string[]>> }): Html {
  const hidden = Object.entries(o.hidden ?? {})
    .flatMap(([k, v]) => (Array.isArray(v) ? v : [v]).map((x) => `<input type="hidden" name="${esc(k)}" value="${esc(x as string)}">`))
    .join("");
  return `<div class="sort-bar"><p class="sort-bar__count">${esc(o.count)}</p><form class="sort-bar__form" method="get" action="${esc(o.action)}" data-ui="auto-submit">${hidden}<label><span>Sort by</span>
<select name="${esc(o.name)}">${o.options.map((opt) => `<option${attrs({ value: opt.value, selected: opt.value === o.value })}>${esc(opt.label)}</option>`).join("")}</select></label><button class="btn btn--secondary btn--sm sort-bar__go" type="submit">Sort</button></form></div>`;
}

/** The filters in force, each a link that takes it off. */
export function appliedFilters(items: readonly { label: string; removeHref: string }[]): Html {
  if (items.length === 0) return "";
  return `<ul class="applied">${items.map((i) => `<li><a class="applied__chip" href="${esc(i.removeHref)}" aria-label="Remove filter: ${esc(i.label)}"><span>${esc(i.label)}</span>${icon("close", "icon icon--xs")}</a></li>`).join("")}</ul>`;
}
