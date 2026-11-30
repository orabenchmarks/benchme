import type { MarketPolicy } from "@benchme/scenarios";
import { articleLayout, button, esc, href, icon, notFound, type Html, type PageCtx } from "@benchme/site-ui";
import type { PolicySummary, StoreView } from "../../db/catalog-repo.js";
import { ARROW, collectionHref, eyebrow, helpHref } from "../parts.js";

/** The help pages the store writes itself, beside the policies its rows carry (which state exactly what its rules enforce). */
interface OwnPage {
  topic: string;
  title: string;
  summary: string;
  body: (store: StoreView) => string;
}

const SUPPORT_EMAIL = "support@haldenaudio.example";

const OWN: readonly OwnPage[] = [
  {
    topic: "contact",
    title: "Contact us",
    summary: "How to reach the people who answer.",
    body: (s) => `Our support team answers the phone and the email themselves, Monday to Friday, 8 am to 6 pm. There is no queue of menus.

## Phone

${s.supportPhone}

## Email

${SUPPORT_EMAIL}. We answer within one business day.

## Before you write

Most questions about an order are answered on the order itself, in your account: where it is, its tracking number, and what can still be done with it. The pages in this help centre state every rule we work to, with the numbers.

## Where we are

Our workshop and warehouse are in ${s.warehouseCity}. Every order ships from there. We have no shop to visit.`,
  },
  {
    topic: "payments",
    title: "Payments",
    summary: "The cards we take, when a card is charged, and where a refund goes.",
    body: () => `We take Visa, Mastercard and American Express. Pay with a card saved on your account, or type a card in for one order: a card typed in is charged once and not saved.

## When a card is charged

Nothing is charged until you place the order. The review step shows the price of the order, itemised, and holds it for 15 minutes; placing the order charges exactly that. If the price no longer holds (the time ran out, the basket changed, a price or the stock moved), nothing is charged and the checkout asks you to review the order again.

A gift card pays first, then store credit if you choose to use it, and the card pays the rest. If they cover the whole order, the card is not charged at all.

## A card that is refused

A card the bank declines, a card without the funds, or a card past its expiry date is refused, and nothing is charged: the order is not placed, the price stays held, and you can pay with another card.

## Refunds

A cancelled order is refunded in full, each part to where it came from: the card, the gift card, the store credit. A return is refunded to the card it was paid with, unless you choose store credit; what a gift card or store credit paid comes back as store credit. A card is never refunded more than it was charged.

## Saved cards

Add or remove saved cards on your account. A saved card is shown by its brand, its last four digits and its expiry; its number is never shown again. The card saved first is offered first at checkout, and a card past its expiry date cannot be saved.`,
  },
  {
    topic: "about",
    title: "How we tune",
    summary: "One reference curve, and a bench every unit crosses.",
    body: (s) => `Halden Audio is a workshop of acoustic engineers in ${s.warehouseCity}. We make headphones, earbuds and speakers, and we sell them ourselves.

## Tuned by ear

Every product starts in our listening room. We tune it by ear against music we know well, until a voice sounds like a voice and a kick drum stops where the drummer stopped it.

## Proven on the bench

Then it goes on the bench. Every Halden product is measured against a single reference curve, so a song sounds like the same song on our earbuds, our headphones and our speakers. Drivers are matched in pairs, and every finished unit is measured before it is packed. If it misses the curve, it does not ship.

## Made to be kept

Cushions, cables and tips wear out before drivers do, so we sell them as spares, made for particular models. The page "What fits what" lists which part fits which model.`,
  },
  {
    topic: "privacy",
    title: "Privacy and cookies",
    summary: "What we keep, and why.",
    body: () => `We keep what running a shop needs: your account, your addresses, your orders and returns, and the cards you choose to save. We do not sell any of it.

## Cookies

One cookie keeps you signed in, and one remembers your answer to the cookie notice. Both are necessary for the shop to work. If you choose "Accept all" we also count which pages are visited, without tying the count to you.

## Saved cards

A saved card is shown to you by its brand, its last four digits and its expiry. Its number is never shown again, on any page.

## Your account

You can see everything we hold for you in your account. To have an account closed, contact us.`,
  },
  {
    topic: "terms",
    title: "Terms of sale",
    summary: "The terms an order is placed on.",
    body: () => `An order is placed when you confirm payment at the end of checkout. The price is the one shown on the review step: the items, less any promo code, plus shipping and the sales tax of the city it ships to.

## Prices

Prices are in US dollars. A sale price is the price while the sale lasts. The price of an order is fixed when it is quoted at checkout and held for fifteen minutes.

## After you order

An order can be cancelled or changed while it is processing, and returned within 45 days of delivery; the pages "Your order" and "Returns and exchanges" state the rules. Clearance items are final sale.

## Warranty

Every product is covered against defects for at least 12 months from delivery. The page "Warranty" states what it covers.`,
  },
];

export const ownPage = (topic: string): OwnPage | undefined => OWN.find((p) => p.topic === topic.trim().toLowerCase());

/**
 * A page's plain text as markup: paragraphs separated by a blank line, "## " starting a subheading, a promo code set
 * off at the head of its line, an accessory beside the models it fits. Whatever a paragraph is drawn as, its words
 * are the text's own (help.test.ts): a reader of the text alone reads the policy as written.
 */
export function prose(body: string): Html {
  return body
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      if (block.startsWith("## ")) return `<h2 id="${esc(block.slice(3).toLowerCase().replace(/[^a-z0-9]+/g, "-"))}">${esc(block.slice(3))}</h2>`;
      // "X fits: A; B; C." (what fits what): the accessory beside the models it fits, one to a chip. The words read
      // the same with the styles off: the semicolons and the full stop are kept for whoever reads the text alone.
      const fits = /^([^:\n]+) fits: (.+)\.$/s.exec(block);
      if (fits) {
        const models = (fits[2] ?? "").split("; ");
        const chips = models.map((m, i) => `<li>${esc(m)}<span class="visually-hidden">${i < models.length - 1 ? ";" : "."}</span></li>`).join(" ");
        return `<div class="hd-fitrow"><p class="hd-fitrow__what"><strong>${esc(fits[1] ?? "")}</strong> fits:</p> <ul class="hd-fitrow__models">${chips}</ul></div>`;
      }
      const code = /^([A-Z][A-Z0-9]{3,15}): (.+)$/s.exec(block);
      return code ? `<p class="hd-offer"><span class="hd-code">${esc(code[1] ?? "")}</span><span class="visually-hidden">:</span> ${esc(code[2] ?? "")}</p>` : `<p>${esc(block)}</p>`;
    })
    .join("\n");
}

const navOf = (ctx: PageCtx, policies: readonly PolicySummary[]) => [{ label: "Help centre", href: href(ctx.prefix, "/help") }, ...policies.map((p) => ({ label: p.title, href: helpHref(ctx, p.topic) })), ...OWN.map((p) => ({ label: p.title, href: helpHref(ctx, p.topic) }))];

/** One help page: a policy from the store's rows, or one of the store's own. */
export function helpTopicPage(ctx: PageCtx, page: Pick<MarketPolicy, "topic" | "title" | "summary" | "body">, policies: readonly PolicySummary[]): Html {
  return articleLayout({ eyebrow: "Help centre", title: page.title, intro: page.summary, nav: navOf(ctx, policies), current: helpHref(ctx, page.topic), body: prose(page.body) });
}

const TOPIC_ICON: Readonly<Record<string, string>> = { payments: "card", shipping: "truck", returns: "return", warranty: "shield", promotions: "tag", "gift-cards": "gift", orders: "box", "price-match": "receipt", stock: "clock", compatibility: "headphones", contact: "phone", about: "wave", privacy: "lock", terms: "info" };

export function helpIndexPage(ctx: PageCtx, policies: readonly PolicySummary[], store: StoreView): Html {
  const card = (p: { topic: string; title: string; summary: string }) => `<li><a class="hd-helpcard" href="${esc(helpHref(ctx, p.topic))}">${icon(TOPIC_ICON[p.topic] ?? "info")}<span class="hd-helpcard__title">${esc(p.title)}</span><span class="hd-helpcard__text">${esc(p.summary)}</span><span class="hd-helpcard__go">Read${ARROW}</span></a></li>`;
  return `<div class="container hd-helpindex"><header class="hd-helpindex__head">${eyebrow("Help centre")}<h1 class="hd-helpindex__title">How can we help?</h1><p class="hd-helpindex__intro">Every rule we work to, with the numbers: what shipping costs, what can come back and by when, how a refund is worked out.</p></header>
<h2 class="hd-helpindex__group">Ordering, paying, delivery and returns</h2><ul class="hd-helpcards hd-helpcards--five">${[...policies, ...OWN.filter((p) => p.topic === "payments")].map(card).join("")}</ul>
<h2 class="hd-helpindex__group">About the shop</h2><ul class="hd-helpcards hd-helpcards--small">${OWN.filter((p) => p.topic !== "payments").map(card).join("")}</ul>
<aside class="hd-helpindex__contact"><div><h2>Still stuck?</h2><p>Call ${esc(store.supportPhone)}, Monday to Friday, 8 am to 6 pm. Or start from your order: most answers are on it.</p></div><div class="hd-helpindex__actions">${button({ label: "Your orders", href: href(ctx.prefix, "/orders"), variant: "light" })}${button({ label: "Contact us", href: helpHref(ctx, "contact"), variant: "ghost" })}</div></aside></div>`;
}

export function notFoundPage(ctx: PageCtx, what = "That page"): Html {
  return notFound({
    title: `${what} is not here`,
    text: "It may have moved, or the address may be mistyped. The range is all still here.",
    actions: `${button({ label: "Shop everything", href: collectionHref(ctx, "all") })}${button({ label: "Search", href: href(ctx.prefix, "/search"), variant: "secondary" })}${button({ label: "Help centre", href: href(ctx.prefix, "/help"), variant: "secondary" })}`,
  });
}

/** What sits beside the sign-in and sign-up cards: the store, in its own voice. */
export function authAside(which: "signIn" | "signUp"): Html {
  const lines =
    which === "signUp"
      ? ["Your basket is kept with your account, on any device", "Orders, tracking and returns in one place", "Saved addresses and cards make checkout short"]
      : ["Your basket, as you left it", "Where your orders are, and what you can still do with them", "Your saved addresses, cards, gift cards and credit"];
  return `<div class="hd-auth-aside">${eyebrow("Halden Audio", "hd-eyebrow--on-dark")}<p class="hd-auth-aside__title">Tuned by ear. Proven on the bench.</p><ul>${lines.map((l) => `<li>${icon("check", "icon icon--sm")}<span>${esc(l)}</span></li>`).join("")}</ul></div>`;
}
