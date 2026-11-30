import { STAYS_HORIZON_DAYS, STAYS_MAX_NIGHTS, type StaysCityTax } from "@benchme/scenarios";
import { articleLayout, esc, href, icon, money, type Html, type PageCtx } from "@benchme/site-ui";

/**
 * The help and policy pages. They state the rules the site enforces (packages/scenarios/src/sites2/stays), in the
 * words a guest needs, and nowhere else are those rules restated: not in a tool's description, not in a tooltip.
 * A rule that changes in the code changes here in the same commit; the stays tests hold the two together.
 */
export interface HelpFacts {
  cityTaxes: readonly StaysCityTax[];
}

interface Topic {
  slug: string;
  title: string;
  intro: string;
  icon: string;
  body: (ctx: PageCtx, facts: HelpFacts) => Html;
}

const a = (ctx: PageCtx, path: string, label: string) => `<a href="${esc(href(ctx.prefix, path))}">${esc(label)}</a>`;

export const HELP_TOPICS: readonly Topic[] = [
  {
    slug: "cancellation",
    title: "Cancellation",
    intro: "What you get back depends on the rate you booked and the day you cancel. The terms are on every rate before you book, and on your booking afterwards.",
    icon: "shield",
    body: (ctx) => `<h2>The three kinds of terms</h2>
<div class="table-wrap"><table><thead><tr><th>Rate</th><th>Cancel on or before the deadline</th><th>Cancel after it</th></tr></thead><tbody>
<tr><td><strong>Flexible</strong> and <strong>Bed &amp; breakfast</strong> (hotels, boutique hotels, guesthouses)</td><td>Everything back.</td><td>Everything back but the first night's room rate.</td></tr>
<tr><td><strong>Standard</strong> (apartments)</td><td>Half back.</td><td>Nothing back.</td></tr>
<tr><td><strong>Saver</strong> (non-refundable)</td><td colspan="2">Nothing back, whenever you cancel.</td></tr></tbody></table></div>
<h2>The deadline</h2>
<p>Each place sets its deadline as a number of days before check-in: 1, 2 or 3 days at hotels, 3 or 7 at guesthouses, 7 or 14 at apartments. The date itself is printed on the rate when you choose your dates, and on your booking. Cancelling <em>on</em> the deadline date still counts as before it.</p>
<h2>The first night</h2>
<p>When a flexible booking is cancelled after its deadline, the property keeps the first night's room rate as it was on your booking (the rate of that night on your rate plan, before any member rate or promo code). Everything else you paid comes back: the other nights, the city tax, fees and extras.</p>
<h2>Once the stay has begun</h2>
<p>You can cancel up to and including the day of check-in. From the day after check-in a booking can no longer be cancelled here.</p>
<h2>Refunds</h2>
<p>Refunds go back to the card that was charged, the same day. A cancelled booking cannot be restored: to stay after all, book again at the price of the day.</p>
<p>See also ${a(ctx, "/help/changes", "changing a booking")}.</p>`,
  },
  {
    slug: "changes",
    title: "Changing a booking",
    intro: "You can move a booking to other dates or to another room of the same place. You pay, or get back, the difference in price.",
    icon: "refresh",
    body: (ctx) => `<h2>What can be changed</h2>
<ul><li>The dates, the room type, or both, at the same place.</li><li>The rate plan, the guests and the extras stay as they are. To change those, cancel and book again.</li><li>A <strong>Saver</strong> (non-refundable) booking cannot be changed at all.</li></ul>
<h2>What it costs</h2>
<p>The new stay is priced as a new booking would be today, on your rate plan, with your extras. You pay the difference if it costs more, and the difference is refunded if it costs less.</p>
<ul><li><strong>Up to the booking's cancellation deadline</strong> a change is free: you pay only the difference.</li><li><strong>After the deadline</strong> the place's late-change fee is added: between $15 and $30, shown on the place's page under "Good to know" and on the quote before you confirm.</li></ul>
<p>The deadline is the one on your booking as it stands, counted from its current check-in date.</p>
<h2>When changes close</h2>
<p>Changes can be made until the day before check-in. On the day of check-in the booking can still be cancelled, but not changed.</p>
<h2>Promo codes</h2>
<p>A promo code stays on the booking if it still applies to the new stay. If it does not (the new stay is too short, say), the new price is worked out without it, and the quote says so.</p>
<p>See also ${a(ctx, "/help/cancellation", "cancellation")}.</p>`,
  },
  {
    slug: "payments",
    title: "Payments",
    intro: "The whole stay is charged when you book. We take Visa, Mastercard and American Express.",
    icon: "card",
    body: (ctx) => `<h2>When you are charged</h2><p>In full, at the moment you book. The price is the one on the review page: the room rate, any extras you added, the city tax and the place's fees. Nothing is added afterwards and nothing is collected at the property.</p>
<h2>Prices are held for fifteen minutes</h2><p>When you continue to payment, the price is fixed for fifteen minutes. If it runs out, go back a step for a fresh price. If the last room goes or the rate changes in the meantime, the booking is not made, nothing is charged, and we tell you which it was.</p>
<h2>Saved cards</h2><p>Members can keep cards on their account under ${a(ctx, "/account/payment-methods", "Payment methods")}. The first one listed is offered first at checkout; you can choose another, or pay with a card you type in, which is not saved.</p>
<h2>If a card is refused</h2><p>Nothing is charged and nothing is booked. Your price is still held: choose another card and pay again.</p>
<h2>Refunds</h2><p>Refunds for a cancellation or a cheaper change go back to the card that was charged.</p>`,
  },
  {
    slug: "taxes-and-fees",
    title: "Taxes and fees",
    intro: "Every price shown with dates is the whole price. This is what is in it.",
    icon: "receipt",
    body: (_ctx, facts) => `<h2>City tax</h2><p>Each city sets a visitor tax per adult, per night. Children under 12 pay none.</p>
<div class="table-wrap"><table><thead><tr><th>City</th><th>Per adult, per night</th></tr></thead><tbody>${facts.cityTaxes.map((t) => `<tr><td>${esc(t.city)}</td><td>${t.perAdultPerNight > 0 ? esc(money(t.perAdultPerNight, { cents: true })) : "No city tax"}</td></tr>`).join("")}</tbody></table></div>
<h2>Fees a place may declare</h2><ul><li><strong>Cleaning fee</strong>: apartments, once a stay.</li><li><strong>Service charge</strong>: five-star hotels, each night. Boutique hotels charge none.</li><li><strong>Pet fee</strong>: once a stay, when a pet comes, where pets are welcome.</li></ul><p>A place's fees are listed on its page under "Good to know".</p>
<h2>Weekends and events</h2><p>Friday and Saturday nights cost more than weekday nights: between 15% and 30% more, by place. While a city has an event on, every place in it costs more on those nights. Both are already in the nightly rates you are shown.</p>
<h2>VAT and currency</h2><p>Prices are in US dollars and include VAT.</p>`,
  },
  {
    slug: "children-and-pets",
    title: "Children and pets",
    intro: "Who counts as a child, where children and pets are welcome, and what they cost.",
    icon: "paw",
    body: () => `<h2>Children</h2><ul><li>A child is anyone <strong>under 12 on the day the stay begins</strong>. Anyone 12 or over is booked as an adult.</li><li>Children stay free in the room's existing beds, and pay no city tax. They count towards how many people a room sleeps.</li><li>On a bed-and-breakfast rate, breakfast is charged for adults only.</li><li>A few boutique hotels are for adults only; their pages say so, and they cannot be booked with children.</li></ul>
<h2>How many a room takes</h2><p>Every room says how many it sleeps and how many of those may be adults: a family room that sleeps four may take two adults and two children but not four adults.</p>
<h2>Pets</h2><ul><li>Pets are welcome only where a place's page says so.</li><li>There is a pet fee once a stay, between $15 and $35 by place, whatever the number of pets.</li><li>Each place takes one or two pets a room.</li></ul>`,
  },
  {
    slug: "accessibility",
    title: "Accessibility",
    intro: "What step-free means here, and how to find it.",
    icon: "accessible",
    body: (ctx) => `<h2>Step-free entrance</h2><p>A place marked step-free can be entered from the street to its reception and lift without steps.</p>
<h2>Step-free rooms</h2><p>A room marked step-free is reached without steps and has a roll-in shower. Hotels usually call it the Accessible Double. Not every place with a step-free entrance has a step-free room: check the room itself.</p>
<h2>Finding one</h2><p>Tick "Step-free room" in the filters of ${a(ctx, "/search?stepFree=1", "any search")}: only rooms marked step-free are then priced and listed.</p>`,
  },
  {
    slug: "member-rates",
    title: "Member rates",
    intro: "Sign in and many places charge you less. That is all there is to it.",
    icon: "key",
    body: (ctx) => `<h2>How it works</h2><ul><li>Anyone with an account is a member. ${a(ctx, "/signup", "Joining")} is free.</li><li>Participating places take 8%, 10% or 12% off the room rate for members. A place's page says which.</li><li>The member rate comes off the room rate only: not extras, the city tax or fees.</li><li>It applies on every rate plan the place sells, and you see it on every price as soon as you are signed in.</li></ul>
<h2>With a promo code</h2><p>A member rate and a promo code can be used together. Each is worked out on the room rate, not on what is left after the other.</p>`,
  },
  {
    slug: "booking-rules",
    title: "What can be booked",
    intro: "How far ahead, how long, and how short.",
    icon: "calendar",
    body: () => `<ul><li>A stay can begin today or on any day up to ${STAYS_HORIZON_DAYS} days ahead.</li><li>A stay is at most ${STAYS_MAX_NIGHTS} nights.</li><li>Apartments ask for at least two or three nights; everywhere else, one. A place's page says which.</li><li>When a room type is sold out on any one night of your dates, it cannot be booked for those dates.</li><li>You need an account to book. Your booking is kept on it.</li></ul>`,
  },
  {
    slug: "privacy",
    title: "Privacy and cookies",
    intro: "What we keep, and why.",
    icon: "lock",
    body: () => `<h2>What we keep</h2><p>Your account (name, email, phone, address), your bookings and the cards you choose to save. Card numbers are never shown again after you type them: we show the brand and the last four digits.</p>
<h2>Cookies</h2><p>One cookie keeps you signed in, and one remembers your answer to the cookie notice. If you accept all, we also count which pages are read. Nothing is shared with advertisers.</p>`,
  },
  {
    slug: "terms",
    title: "Terms",
    intro: "The short version of what you agree to when you book.",
    icon: "receipt",
    body: (ctx) => `<p>When you book, you make a contract with the place you are staying at, on the rate plan and cancellation terms shown before you paid. Larchmere Stays takes the payment on its behalf and passes on refunds under those terms.</p>
<p>The rules that decide what a booking costs and what comes back are set out on these pages: ${a(ctx, "/help/cancellation", "cancellation")}, ${a(ctx, "/help/changes", "changes")}, ${a(ctx, "/help/taxes-and-fees", "taxes and fees")}, ${a(ctx, "/help/payments", "payments")}.</p>`,
  },
];

const NAV = (ctx: PageCtx) => [{ label: "Help centre", href: href(ctx.prefix, "/help") }, ...HELP_TOPICS.map((t) => ({ label: t.title, href: href(ctx.prefix, `/help/${t.slug}`) }))];

export function helpIndexPage(ctx: PageCtx): Html {
  const cards = HELP_TOPICS.map((t) => `<li><a class="ls-help-card" href="${esc(href(ctx.prefix, `/help/${t.slug}`))}">${icon(t.icon)}<span class="ls-help-card__title">${esc(t.title)}</span><span class="ls-help-card__text">${esc(t.intro)}</span></a></li>`).join("");
  return articleLayout({ eyebrow: "Help centre", title: "How can we help?", intro: "The rules behind every price, change and refund, in plain words.", nav: NAV(ctx), current: href(ctx.prefix, "/help"), body: `<ul class="ls-help-cards">${cards}</ul>` });
}

export function helpTopicPage(ctx: PageCtx, topic: Topic, facts: HelpFacts): Html {
  return articleLayout({ eyebrow: "Help centre", title: topic.title, intro: topic.intro, nav: NAV(ctx), current: href(ctx.prefix, `/help/${topic.slug}`), body: topic.body(ctx, facts) });
}

export const helpTopic = (slug: string): Topic | undefined => HELP_TOPICS.find((t) => t.slug === slug);
