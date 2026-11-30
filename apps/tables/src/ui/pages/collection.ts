import type { tablesRules as rules } from "@benchme/scenarios";
import { breadcrumb, emptyState, esc, href, pager, plural, type Html, type PageCtx, type PageSlice } from "@benchme/site-ui";
import type { Collection } from "../collections.js";
import { COLLECTIONS } from "../collections.js";
import { PhotoPicker, type PhotoBook } from "../photos.js";
import { restaurantCard, searchHref, type Looking } from "../parts.js";

export interface CollectionData {
  collection: Collection;
  slice: PageSlice<{ card: rules.RestaurantCard; note: string }>;
  photos: PhotoBook;
  looking: Looking;
}

/** One of the guide's collections as a page of its own: the list, a page at a time, and the other collections. */
export function collectionPage(ctx: PageCtx, d: CollectionData): Html {
  const c = d.collection;
  const picker = new PhotoPicker();
  const others = COLLECTIONS.filter((x) => x.slug !== c.slug).map((x) => `<li><a class="tt-chip" href="${esc(href(ctx.prefix, `/collections/${x.slug}`))}">${esc(x.title)}</a></li>`).join("");
  const list = d.slice.total === 0
    ? emptyState({ icon: "calendar", title: "Nothing to show here today", text: "Every restaurant in this collection is full or closed. Try another day from the search.", action: `<a class="btn btn--primary" href="${esc(searchHref(ctx, {}))}">Search all restaurants</a>` })
    : `<div class="tt-tiles tt-tiles--page">${d.slice.items.map(({ card, note }) => restaurantCard(ctx, card, { photo: picker.take(d.photos.candidates(card.id, card.cuisine)), looking: d.looking, variant: "tile", note: note || undefined, level: 2 })).join("")}</div>${pager({ page: d.slice.page, pages: d.slice.pages, hrefFor: (n) => href(ctx.prefix, `/collections/${c.slug}${n > 1 ? `?page=${n}` : ""}`), label: `Pages of ${c.title.toLowerCase()}` })}`;
  return `<div class="container tt-collection">${breadcrumb([{ label: "Home", href: href(ctx.prefix, "/") }, { label: "Collections" }, { label: c.title }])}
<header class="tt-page-head"><p class="eyebrow">${esc(c.eyebrow)}</p><h1>${esc(c.title)}</h1><p>${esc(c.intro(ctx.today))}</p><p class="tt-page-head__count">${esc(plural(d.slice.total, "restaurant"))}</p></header>
${list}<nav class="tt-more" aria-label="Other collections"><p class="tt-book__label">More from the guide</p><ul class="tt-chips">${others}</ul></nav></div>`;
}
