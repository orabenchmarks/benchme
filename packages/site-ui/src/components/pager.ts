import { esc, type Html } from "../html.js";
import { icon } from "../icons.js";

/** How many items a results page shows, on every site (docs/scenarios/cuj-v2-build.md: at most 12). */
export const PAGE_SIZE = 12;

/** How many pages `total` items make at `per` a page: at least one, so an empty list still has a first page. */
export function pageCount(total: number, per: number = PAGE_SIZE): number {
  return Math.max(1, Math.ceil(Math.max(0, total) / Math.max(1, per)));
}

/** A page number as asked for, held to the pages there are: anything that is not one is the first. */
export function clampPage(asked: unknown, pages: number): number {
  const n = typeof asked === "string" && /^\d+$/.test(asked) ? Number(asked) : typeof asked === "number" && Number.isInteger(asked) ? asked : 1;
  return Math.min(Math.max(1, n), Math.max(1, pages));
}

export interface PageSlice<T> {
  items: T[];
  page: number;
  pages: number;
  total: number;
  /** The first and last item's place in the whole list, counted from one; both 0 when it is empty. */
  from: number;
  to: number;
}

/** One page of a list held whole. */
export function pageOf<T>(all: readonly T[], asked: unknown, per: number = PAGE_SIZE): PageSlice<T> {
  const pages = pageCount(all.length, per);
  const page = clampPage(asked, pages);
  const items = all.slice((page - 1) * per, page * per);
  return { items, page, pages, total: all.length, from: items.length ? (page - 1) * per + 1 : 0, to: (page - 1) * per + items.length };
}

/**
 * The page numbers a pager shows: the first, the last, the current and its neighbours, with `null` where numbers
 * are skipped. Seven pages or fewer are shown whole.
 */
export function pageWindow(page: number, pages: number): (number | null)[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const shown = new Set([1, pages, page - 1, page, page + 1].filter((n) => n >= 1 && n <= pages));
  // Never skip a single number: showing it is as short as the gap.
  if (shown.has(3)) shown.add(2);
  if (shown.has(pages - 2)) shown.add(pages - 1);
  const out: (number | null)[] = [];
  let last = 0;
  for (const n of [...shown].sort((a, b) => a - b)) {
    if (n - last > 1) out.push(null);
    out.push(n);
    last = n;
  }
  return out;
}

/** The pager under a list: previous, the page numbers, next. Plain links, so paging works with scripts off. Nothing for a single page. */
export function pager(o: { page: number; pages: number; hrefFor: (page: number) => string; label?: string }): Html {
  if (o.pages <= 1) return "";
  const step = (to: number, label: string, glyph: string, rel: string) =>
    to >= 1 && to <= o.pages
      ? `<a class="pager__step" href="${esc(o.hrefFor(to))}" rel="${rel}">${rel === "prev" ? icon(glyph, "icon icon--sm") : ""}<span>${label}</span>${rel === "next" ? icon(glyph, "icon icon--sm") : ""}</a>`
      : `<span class="pager__step pager__step--off" aria-hidden="true">${rel === "prev" ? icon(glyph, "icon icon--sm") : ""}<span>${label}</span>${rel === "next" ? icon(glyph, "icon icon--sm") : ""}</span>`;
  const numbers = pageWindow(o.page, o.pages)
    .map((n) => (n === null ? '<span class="pager__gap" aria-hidden="true">…</span>' : n === o.page ? `<span class="pager__page" aria-current="page">${n}</span>` : `<a class="pager__page" href="${esc(o.hrefFor(n))}" aria-label="Page ${n}">${n}</a>`))
    .join("");
  return `<nav class="pager" aria-label="${esc(o.label ?? "Pages")}">${step(o.page - 1, "Previous", "chevron-left", "prev")}<span class="pager__pages">${numbers}</span>${step(o.page + 1, "Next", "chevron-right", "next")}</nav>`;
}
