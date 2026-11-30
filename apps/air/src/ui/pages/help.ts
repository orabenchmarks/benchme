import { air } from "@benchme/scenarios";
import { articleLayout, button, esc, href, icon, picture as img, type Html, type PageCtx } from "@benchme/site-ui";
import type { PolicySummary } from "../../domain/ports.js";
import { LOUNGE, TERMINAL, WING_BLUE } from "../../photos.js";
import { picture } from "../parts.js";

/** The help centre and the policy pages, written from the rows' own articles: what the rules enforce is what these say. */

const TOPIC_ICON: Readonly<Record<string, string>> = {
  "fare-rules": "ticket",
  "changes-and-refunds": "refresh",
  disruptions: "alert",
  baggage: "bag",
  seats: "seat",
  "children-and-infants": "child",
  extras: "sparkle",
  tailwind: "star",
  "taxes-and-fees": "receipt",
  connections: "clock",
  "special-requests": "phone",
  payment: "card",
};
const GROUPS: readonly { title: string; ids: readonly string[] }[] = [
  { title: "Before you book", ids: ["fare-rules", "taxes-and-fees", "connections", "payment"] },
  { title: "Your trip", ids: ["changes-and-refunds", "disruptions", "seats", "baggage", "extras"] },
  { title: "Who travels", ids: ["children-and-infants", "special-requests", "tailwind"] },
];

/** The site's own pages beside the airline's articles. */
export const OWN_PAGES: readonly { id: string; title: string; summary: string }[] = [
  { id: "terms", title: "Conditions of carriage", summary: "The agreement a ticket is." },
  { id: "privacy", title: "Privacy and cookies", summary: "What we keep, and why." },
];

const helpNav = (ctx: PageCtx, list: readonly PolicySummary[]) => [...list, ...OWN_PAGES].map((p) => ({ label: p.title, href: href(ctx.prefix, `/help/${p.id}`) }));

export function helpIndexPage(ctx: PageCtx, list: readonly PolicySummary[], phone: string | null): Html {
  const by = new Map(list.map((p) => [p.id, p]));
  const card = (p: PolicySummary) => `<a class="tm-topic" href="${esc(href(ctx.prefix, `/help/${p.id}`))}">${icon(TOPIC_ICON[p.id] ?? "info", "icon tm-topic__icon")}<span class="tm-topic__title">${esc(p.title)}</span><span class="tm-topic__text">${esc(p.summary)}</span></a>`;
  const grouped = GROUPS.map((g) => {
    const items = g.ids.map((id) => by.get(id)).filter((p): p is PolicySummary => p !== undefined);
    return items.length ? `<section class="tm-topics__group"><h2>${esc(g.title)}</h2><div class="tm-topics">${items.map(card).join("")}</div></section>` : "";
  }).join("");
  const rest = list.filter((p) => !GROUPS.some((g) => g.ids.includes(p.id)));
  const quick = [
    { icon: "ticket", title: "Manage a trip", text: "Change flights, add bags, cancel", href: "/trips" },
    { icon: "clock", title: "Flight status", text: "On time, delayed or cancelled", href: "/status" },
    { icon: "alert", title: "Flight cancelled?", text: "Rebook free or get your money back", href: "/help/disruptions" },
  ];
  return `<section class="tm-helphero"><div class="tm-helphero__media">${img(picture(ctx, TERMINAL), { eager: true })}</div><div class="container tm-helphero__inner"><p class="eyebrow">Help centre</p><h1>How can we help?</h1><p>Every fee and every rule we hold you to is written on these pages.</p>
<div class="tm-quick">${quick.map((q) => `<a class="tm-quick__item" href="${esc(href(ctx.prefix, q.href))}">${icon(q.icon, "icon")}<span><strong>${esc(q.title)}</strong>${esc(q.text)}</span></a>`).join("")}</div></div></section>
<div class="container tm-help">${grouped}${rest.length ? `<section class="tm-topics__group"><h2>More</h2><div class="tm-topics">${rest.map(card).join("")}</div></section>` : ""}
<section class="tm-callus">${icon("phone", "icon")}<div><h2>What we arrange by phone</h2><p>Unaccompanied minors, pets in the cabin and groups of ten or more are booked with us by phone, not on the website.</p></div>${phone ? `<p class="tm-callus__number">${esc(phone)}</p>` : ""}</section></div>`;
}

const table = (rows: readonly (readonly [string, string])[]): Html => `<table class="tm-ptable"><tbody>${rows.map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`).join("")}</tbody></table>`;
const cap = (s: string) => `${s[0]?.toUpperCase() ?? ""}${s.slice(1)}`;

/**
 * A paragraph as the page sets it, from the article's own words. A run of "Basic: 0. Standard: 1. Flex: 2." becomes a
 * small table, as does a list of prices after a colon ("…: first bag $38, second $50, third $80"); the rest of the
 * paragraph stays a paragraph. Nothing is added: every cell is a piece of the sentence it came from.
 */
function paragraph(text: string): Html {
  const sentences = text.split(/(?<=\.)\s+(?=[A-Z])/);
  const pairs: [string, string][] = [];
  for (const sentence of sentences) {
    const m = /^([A-Z][A-Za-z ]{1,24}):\s*([^:]+?)\.$/.exec(sentence);
    if (!m || pairs.length !== sentences.indexOf(sentence)) break;
    pairs.push([m[1] as string, m[2] as string]);
  }
  if (pairs.length >= 3) {
    const rest = sentences.slice(pairs.length).join(" ");
    return `${table(pairs)}${rest ? `<p>${esc(rest)}</p>` : ""}`;
  }
  const priced = /^(.*?):\s*(.+?)\.?$/.exec(text);
  if (priced) {
    const items = (priced[2] ?? "").split(/,\s*(?:and\s+)?|\s+and\s+/).map((part) => /^(.+?)\s+(\$\d+(?:\.\d\d)?)$/.exec(part.trim()));
    if (items.length >= 3 && items.every((m) => m !== null)) return `<p>${esc(priced[1] ?? "")}:</p>${table(items.map((m) => [cap(m?.[1] ?? ""), m?.[2] ?? ""] as const))}`;
  }
  return `<p>${esc(text)}</p>`;
}

export function articleBody(a: air.PolicyArticle): Html {
  return a.sections.map((s) => `<h2 id="${esc(s.heading.toLowerCase().replace(/[^a-z0-9]+/g, "-"))}">${esc(s.heading)}</h2>${s.body.map(paragraph).join("")}`).join("");
}

export function articlePage(ctx: PageCtx, a: air.PolicyArticle, list: readonly PolicySummary[]): Html {
  const related = `<aside class="tm-related"><p>${icon("info", "icon icon--sm")}<span>These rules are the ones your booking is held to. Your own trip, and what each change would cost it, is in <a class="link" href="${esc(href(ctx.prefix, "/trips"))}">My trips</a>.</span></p></aside>`;
  return articleLayout({ eyebrow: "Help centre", title: a.title, intro: a.summary, nav: helpNav(ctx, list), current: href(ctx.prefix, `/help/${a.id}`), body: `${articleBody(a)}${related}`, navLabel: "Help topics" });
}

export function ownPage(ctx: PageCtx, id: "terms" | "privacy", list: readonly PolicySummary[]): Html {
  const body =
    id === "terms"
      ? `<h2>The agreement</h2><p>A ticket is an agreement between the people named on it and Tallowmere Air Ltd to carry them, and the bags booked for them, on the flights shown on the booking.</p>
<h2>The rules of your fare</h2><p>What a fare includes, and what changing or cancelling it costs, are set out on the help pages, and they are the rules every booking is held to: <a href="${esc(href(ctx.prefix, "/help/fare-rules"))}">Fares and what they include</a>, <a href="${esc(href(ctx.prefix, "/help/changes-and-refunds"))}">Changing or cancelling a trip</a>, <a href="${esc(href(ctx.prefix, "/help/disruptions"))}">If we cancel or delay your flight</a> and <a href="${esc(href(ctx.prefix, "/help/baggage"))}">Baggage</a>.</p>
<h2>Names and documents</h2><p>Every passenger flies with a passport or ID that matches the name on the booking. A trip cannot be passed to someone else.</p>
<h2>Prices</h2><p>Prices are in US dollars and include the taxes and airport fees of every flight. Nothing is added after you pay.</p>`
      : `<h2>What we keep</h2><p>Your account: your name, email, phone, date of birth and the people you book for. Your trips and what they cost. Saved cards, kept by the last four digits and the expiry; the full number is used to take a payment and never shown again.</p>
<h2>Cookies</h2><p>One cookie keeps you signed in, one remembers your answer to the cookie notice, and one lets the pages' own tools work. With your say-so, we also count which pages are visited, and nothing else.</p>
<h2>Fare alerts</h2><p>An email address given for fare alerts is used for nothing else, and every alert says how to stop them.</p>`;
  const title = id === "terms" ? "Conditions of carriage" : "Privacy and cookies";
  return articleLayout({ eyebrow: "Help centre", title, intro: id === "terms" ? "The agreement a ticket is, in plain words." : "What we keep, and why.", nav: helpNav(ctx, list), current: href(ctx.prefix, `/help/${id}`), body, navLabel: "Help topics" });
}

const ROWS: readonly { label: string; value: (f: air.FareFamilyInfo) => string; yes: (f: air.FareFamilyInfo) => boolean }[] = [
  { label: "Cabin", value: (f) => (f.cabin === "business" ? "Business" : "Economy"), yes: () => true },
  { label: "Cabin bag", value: () => "1, up to 8 kg", yes: () => true },
  { label: "Checked bags", value: (f) => (f.checkedBags ? `${f.checkedBags} included, 23 kg each` : "None included; add them when you book"), yes: (f) => f.checkedBags > 0 },
  { label: "Seats", value: (f) => f.seats, yes: (f) => f.id !== "basic" },
  { label: "Changes", value: (f) => f.changes, yes: (f) => f.id !== "basic" },
  { label: "Refunds", value: (f) => f.refunds, yes: (f) => f.id === "flex" || f.id === "business" },
];

/** The fare families compared, then the fare rules in full. */
export function faresPage(ctx: PageCtx, article: air.PolicyArticle | null, families: readonly air.FareFamilyInfo[]): Html {
  const head = `<tr><th scope="col"><span class="visually-hidden">What you get</span></th>${families.map((f) => `<th scope="col" class="${f.id === "standard" ? "is-featured" : ""}">${esc(f.name)}${f.id === "standard" ? `<span class="tm-fare__flag">Most chosen</span>` : ""}</th>`).join("")}</tr>`;
  const rows = ROWS.map((r) => `<tr><th scope="row">${esc(r.label)}</th>${families.map((f) => `<td class="${r.yes(f) ? "is-yes" : "is-no"}${f.id === "standard" ? " is-featured" : ""}">${icon(r.yes(f) ? "check" : "minus", "icon icon--sm")}<span>${esc(r.value(f))}</span></td>`).join("")}</tr>`).join("");
  return `<section class="tm-rhead"><div class="container"><p class="eyebrow">Fares</p><h1 class="tm-rhead__title">Four fares, one rule book</h1><p class="tm-rhead__facts"><span>Every fare can be cancelled for a full refund for 24 hours after booking</span></p></div></section>
<div class="container tm-farespage"><div class="tm-compare-wrap"><table class="tm-compare"><thead>${head}</thead><tbody>${rows}</tbody></table></div>
<div class="tm-farespage__cta">${button({ label: "Search flights", href: href(ctx.prefix, "/") })}<a class="link" href="${esc(href(ctx.prefix, "/help/changes-and-refunds"))}">Changing or cancelling a trip</a><a class="link" href="${esc(href(ctx.prefix, "/help/baggage"))}">Baggage</a><a class="link" href="${esc(href(ctx.prefix, "/help/seats"))}">Seats</a></div>
${article ? `<article class="tm-farerules prose"><h2 class="tm-farerules__title">${esc(article.title)}</h2>${articleBody(article)}</article>` : ""}</div>`;
}

export function tailwindPage(ctx: PageCtx, article: air.PolicyArticle | null, signedIn: boolean): Html {
  const breeze = article?.sections.find((s) => /breeze/i.test(s.heading));
  const gale = article?.sections.find((s) => /gale/i.test(s.heading));
  const tier = (cls: string, name: string, body: readonly string[]) => `<article class="tm-tiercard tm-tiercard--${cls}"><p class="tm-tiercard__brand">Tallowmere Tailwind</p><h2 class="tm-tiercard__name">${esc(name)}</h2>${body.map((b) => `<p>${esc(b)}</p>`).join("")}</article>`;
  return `<section class="tm-twhero"><div class="tm-twhero__media">${img(picture(ctx, WING_BLUE), { eager: true })}</div><div class="container tm-twhero__inner"><p class="eyebrow">Tallowmere Tailwind</p><h1>Fly more. Carry more.</h1><p>${esc(article?.summary ?? "")}</p><p class="tm-twhero__actions">${signedIn ? button({ label: "Your membership", href: href(ctx.prefix, "/account") }) : `${button({ label: "Create an account", href: href(ctx.prefix, "/signup"), attrs: { class: "btn btn--primary tm-btn-sun" } })}${button({ label: "Sign in", href: href(ctx.prefix, "/login?next=%2Faccount"), variant: "ghost" })}`}</p></div></section>
<div class="container tm-tw"><div class="tm-tiers2">${breeze ? tier("breeze", breeze.heading, breeze.body) : ""}${gale ? tier("gale", gale.heading, gale.body) : ""}</div>
<section class="tm-tw__how"><div class="tm-tw__media">${img(picture(ctx, LOUNGE))}</div><div class="prose"><h2>How the benefits apply</h2><p>Sign in before you book, and the price you are shown is yours: Gale's free first bag and free standard seats are in it as soon as you add a bag or choose a seat.</p><p>The benefits cover everyone on a trip booked from your account, on every fare including Basic.</p><p><a href="${esc(href(ctx.prefix, "/help/tailwind"))}">The Tailwind rules in full</a></p></div></section></div>`;
}
