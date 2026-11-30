import type { TicketsHelpTopic } from "@benchme/scenarios";
import { articleLayout, button, esc, href, icon, type Html, type PageCtx } from "@benchme/site-ui";
import type { HelpSummary } from "../../services/catalog.js";

/** Pages of the site's own besides the topics the rows carry: what a footer links to on every site. */
export const STATIC_PAGES: readonly TicketsHelpTopic[] = [
  {
    slug: "terms",
    title: "Terms of sale",
    summary: "What you agree to when you buy tickets.",
    body: [
      "Tickets are sold by Orrowen Cinemas & Live Ltd for the showing, seats and price shown when you pay.",
      "- A ticket admits one person to the showing it names, at the seat or in the area it names.",
      "- Prices include tax. The booking fee and any extras are shown before you pay and are part of the order.",
      "- What can be exchanged or refunded, and until when, is set out under Refunds and exchanges and is shown on each order.",
      "- Age ratings apply to every showing. Staff may ask for proof of age, and may refuse entry to anyone the rating does not admit.",
      "Your tickets are sent to the email address on your account and kept under My tickets.",
    ].join("\n"),
  },
  {
    slug: "privacy",
    title: "Privacy and cookies",
    summary: "What we keep and why.",
    body: [
      "We keep what an order needs: your name, your email address, your orders and the cards you choose to save.",
      "Cookies",
      "- A session cookie keeps you signed in.",
      "- A cookie remembers your answer to the cookie notice.",
      "- With your say-so, a cookie lets us count which pages are visited. Nothing is shared with advertisers.",
      "Card numbers are kept for charging only and are never shown again, on any page or in any email.",
    ].join("\n"),
  },
];

/** A topic's body as the page reads it: a short line with no full stop is a heading, "- " lines are a list, the rest paragraphs. */
export function bodyHtml(body: string): Html {
  const out: string[] = [];
  let list: string[] = [];
  const flush = () => {
    if (list.length) out.push(`<ul>${list.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>`);
    list = [];
  };
  for (const line of body.split("\n").map((l) => l.trim()).filter(Boolean)) {
    if (line.startsWith("- ")) {
      list.push(line.slice(2));
      continue;
    }
    flush();
    out.push(line.length < 40 && !/[.:!?]$/.test(line) ? `<h2>${esc(line)}</h2>` : `<p>${esc(line)}</p>`);
  }
  flush();
  return out.join("");
}

const ICONS: Readonly<Record<string, string>> = {
  "refunds-and-exchanges": "refresh",
  "prices-and-booking-fees": "tag",
  "ticket-types": "ticket",
  "age-ratings": "users",
  seating: "door",
  accessibility: "accessible",
  "reel-club": "star",
  extras: "cup",
  "doors-and-times": "clock",
  "cancelled-and-moved-events": "alert",
};

export function helpIndexPage(ctx: PageCtx, topics: readonly HelpSummary[]): Html {
  const cards = topics
    .map((t) => `<li><a class="tk-help-card" href="${esc(href(ctx.prefix, `/help/${t.slug}`))}">${icon(ICONS[t.slug] ?? "info")}<span class="tk-help-card__title">${esc(t.title)}</span><span class="tk-help-card__text">${esc(t.summary)}</span></a></li>`)
    .join("");
  return `<div class="tk-help-head"><div class="container"><p class="tk-eyebrow">Help centre</p><h1 class="tk-help-head__title">How can we help?</h1><p class="tk-help-head__text">Everything about choosing seats, paying, changing your plans and coming along.</p></div></div>
<div class="container tk-help"><ul class="tk-help-grid">${cards}</ul><section class="tk-help-contact"><h2 class="tk-section-title">Already booked?</h2><p>Your orders, e-tickets and what you can still change are under My tickets.</p>${button({ label: "My tickets", href: href(ctx.prefix, "/account/orders"), icon: "ticket" })}</section></div>`;
}

export function helpTopicPage(ctx: PageCtx, topic: TicketsHelpTopic, topics: readonly HelpSummary[]): Html {
  const nav = [...topics, ...STATIC_PAGES].map((t) => ({ label: t.title, href: href(ctx.prefix, `/help/${t.slug}`) }));
  return articleLayout({ eyebrow: "Help centre", title: topic.title, intro: topic.summary, nav, current: href(ctx.prefix, `/help/${topic.slug}`), body: bodyHtml(topic.body), navLabel: "Help topics" });
}
