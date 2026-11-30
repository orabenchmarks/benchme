import { esc, type Html } from "../html.js";
import { icon } from "../icons.js";
import { picture, score, type Picture } from "./basics.js";

/** What a detail page is made of: the gallery, the facts, the reviews. */

/**
 * A mosaic of photographs: the first large, up to four more beside it. Every one is a link to the photograph
 * itself, so it opens with scripts off; with scripts on the kit shows them in a viewer (`data-ui="gallery"`).
 */
export function gallery(o: { images: readonly Picture[]; label: string }): Html {
  const shown = o.images.slice(0, 5);
  const rest = o.images.slice(5);
  const cell = (p: Picture, i: number) =>
    `<a class="gallery__cell" href="${esc(p.src)}" data-index="${i}">${picture(p, { eager: i === 0 })}${i === shown.length - 1 && rest.length > 0 ? `<span class="gallery__more">+${rest.length} more</span>` : ""}</a>`;
  return `<div class="gallery gallery--${shown.length}" data-ui="gallery" aria-label="${esc(o.label)}">${shown.map(cell).join("")}${rest.map((p, i) => `<a class="gallery__cell gallery__cell--hidden" href="${esc(p.src)}" data-index="${shown.length + i}" data-alt="${esc(p.alt)}" hidden></a>`).join("")}</div>`;
}

export interface Fact {
  icon: string;
  label: string;
  /** A second line: the detail. */
  value?: string;
}

/** Facts with an icon each: "list" one under another, "grid" in columns (amenities), "strip" in a row (the key facts under a title). */
export function facts(items: readonly Fact[], variant: "list" | "grid" | "strip" = "grid"): Html {
  return `<ul class="facts facts--${variant}">${items.map((f) => `<li class="fact">${icon(f.icon)}<span class="fact__text"><span class="fact__label">${esc(f.label)}</span>${f.value ? `<span class="fact__value">${esc(f.value)}</span>` : ""}</span></li>`).join("")}</ul>`;
}

export interface ReviewItem {
  author: string;
  /** Who they travelled as, where they are from: a short line beside the name. */
  about?: string;
  /** Already written as the page shows it ("12 January 2027"). */
  date: string;
  /** Out of ten. */
  rating: number;
  title: string;
  body: string;
}

/** How a property's reviews are spread: a score, the word for it, and how many reviews gave each band. */
export function reviewSummary(o: { score: number; word: string; count: number; bands: readonly { label: string; count: number }[] }): Html {
  const most = Math.max(1, ...o.bands.map((b) => b.count));
  return `<div class="review-summary">${score({ value: o.score, word: o.word, count: o.count, size: "lg" })}<ul class="review-bands">${o.bands
    .map((b) => `<li><span class="review-bands__label">${esc(b.label)}</span><span class="review-bands__bar"><span style="width:${Math.round((b.count / most) * 100)}%"></span></span><span class="review-bands__count">${b.count}</span></li>`)
    .join("")}</ul></div>`;
}

/** Reviews, one under another. `pager` is markup (the list is paged by the page that holds it). */
export function reviewList(o: { reviews: readonly ReviewItem[]; pager?: Html; empty?: string }): Html {
  if (o.reviews.length === 0) return `<p class="reviews__empty">${esc(o.empty ?? "No reviews yet.")}</p>`;
  const items = o.reviews
    .map(
      (r) => `<li class="review"><div class="review__head">${score({ value: r.rating, size: "sm" })}<h3 class="review__title">${esc(r.title)}</h3></div>
<p class="review__body">${esc(r.body)}</p><p class="review__meta"><span class="review__author">${esc(r.author)}</span>${r.about ? `<span>${esc(r.about)}</span>` : ""}<span>${esc(r.date)}</span></p></li>`,
    )
    .join("");
  return `<ul class="reviews">${items}</ul>${o.pager ?? ""}`;
}
