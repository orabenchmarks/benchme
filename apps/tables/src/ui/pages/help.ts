import { tablesRules as rules, type TablesTypes as T } from "@benchme/scenarios";
import { articleLayout, esc, href, icon, type Html, type PageCtx } from "@benchme/site-ui";
import { usd } from "../words.js";

/**
 * The help centre: how booking here works, in plain words, written from the same values the rules enforce (the
 * booking window, the hold's five minutes, each restaurant's own deposit, cancellation, children and party terms).
 * One registered topic a page; a new topic is a new entry.
 */
export interface HelpTopic {
  slug: string;
  title: string;
  icon: string;
  intro: string;
  body(ctx: PageCtx, rows: readonly T.Restaurant[]): Html;
}

const range = (values: readonly number[], unit: (n: number) => string): string => {
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  return lo === hi ? unit(lo) : `${unit(lo)} to ${unit(hi)}`;
};
const link = (ctx: PageCtx, path: string, label: string) => `<a href="${esc(href(ctx.prefix, path))}">${esc(label)}</a>`;
const HOLD_MINUTES = rules.HOLD_SECONDS / 60;

/**
 * A worked example from the rows, with the rules' own sum: a restaurant that asks a deposit both for a larger party
 * and at a busy hour, and what a party that meets both pays there.
 */
function depositExample(ctx: PageCtx, rows: readonly T.Restaurant[]): Html {
  for (const r of rows) {
    const size = r.policy.deposits.find((d) => d.trigger === "party-size");
    const busy = r.policy.deposits.find((d) => d.trigger === "prime-time");
    if (!size || size.trigger !== "party-size" || !busy || busy.trigger !== "prime-time" || size.minParty > r.policy.maxOnlineParty) continue;
    const day = busy.days[busy.days.length - 1] as T.Weekday;
    const date = Array.from({ length: 14 }, (_, i) => rules.addDays(ctx.today, i + 7)).find((d) => rules.weekdayOf(d) === day) as string;
    const deposit = rules.depositFor(r, { date, time: busy.from, partySize: size.minParty, area: "dining-room" });
    if (!deposit) continue;
    const both = usd((size.perPerson + busy.perPerson) * size.minParty);
    return `<div class="tt-example"><p class="tt-book__label">An example</p><p>${link(ctx, `/restaurants/${r.id}`, r.name)} asks ${usd(size.perPerson)} a person for ${size.minParty} or more, and ${usd(busy.perPerson)} a person on ${day[0]?.toUpperCase()}${day.slice(1)}s from ${busy.from}. A table for ${size.minParty} at ${busy.from} on a ${day[0]?.toUpperCase()}${day.slice(1)} meets both: the deposit is <strong>${usd(deposit.total)}</strong>, the higher of the two once, not ${both}.</p></div>`;
  }
  return "";
}

export const HELP_TOPICS: readonly HelpTopic[] = [
  {
    slug: "booking",
    title: "How booking works",
    icon: "calendar",
    intro: "Find a table, hold it while you check the details, then book it. Booking with us is free.",
    body: (ctx) => `<h2>Finding a table</h2><p>Search by city or neighbourhood, date, time and party, or open a restaurant and choose a day in its booking box. Seating times are on the hour and the half hour, and tables can be booked from today up to ${rules.BOOKING_WINDOW_DAYS} days ahead. A time shown as full has no table for your party in any part of the room; you can join its waitlist instead.</p>
<h2>Holding a table</h2><p>When you choose a table we hold it for you for ${HOLD_MINUTES} minutes while you add the occasion, a note for the restaurant and, where one is asked, a payment. Nobody else can take it in that time. You hold one table at a time: holding another lets the first one go.</p>
<h2>Booking it</h2><p>A table is booked when you confirm it. If the restaurant asks for something up front (a ${link(ctx, "/help/deposits", "deposit")}, or a ${link(ctx, "/help/set-menus", "set menu")} paid in advance) it is charged then, once, and shown to you before you pay. Your reservation and its number are then under ${link(ctx, "/reservations", "Your reservations")}.</p>
<h2>How long the table is yours</h2><p>Each restaurant keeps a table for a set time that depends on the size of the party, usually two hours for two. It is shown with every table we offer you.</p>`,
  },
  {
    slug: "deposits",
    title: "Deposits",
    icon: "card",
    intro: "Some restaurants hold a table on a deposit. It is shown before you pay, comes off your bill, and comes back if you cancel in time.",
    body: (ctx, rows) => {
      const withDeposit = rows.filter((r) => r.policy.deposits.length > 0);
      const per = withDeposit.flatMap((r) => r.policy.deposits.map((d) => d.perPerson));
      return `<p>${withDeposit.length} of our ${rows.length} restaurants ask a deposit for some tables, from ${per.length ? range(per, usd) : "$0"} a person. Each restaurant sets its own, for one or more of these reasons:</p>
<ul><li><strong>A larger party.</strong> From a party size the restaurant names, every guest's place carries a deposit.</li><li><strong>A busy hour.</strong> Tables on the evenings and at the times the restaurant names.</li><li><strong>A part of the room.</strong> A chef's counter or a private room may be booked only with a deposit.</li></ul>
<p>Where more than one applies, the restaurant takes the higher, once: never two deposits on one table. The deposit is charged when you book, to a saved card or a new one, and comes off your bill on the night.</p>${depositExample(ctx, rows)}
<h2>Getting it back</h2><p>Cancel before the restaurant's free-cancellation time and the whole deposit comes back to the card it was paid with. Inside that time the restaurant keeps it. See ${link(ctx, "/help/cancellations-and-changes", "cancelling and changing")}.</p>
<p>A restaurant can change its deposit for dates not yet booked. The amount you see when you hold a table is the amount you pay; if it changed while you were deciding, we say so and nothing is charged.</p>`;
    },
  },
  {
    slug: "cancellations-and-changes",
    title: "Cancelling and changing",
    icon: "refresh",
    intro: "Each restaurant sets how long before your table you can cancel for free. Your reservation page always says what cancelling now would give back.",
    body: (ctx, rows) => {
      const windows = rows.map((r) => r.policy.cancellation.freeUntilHours);
      const refused = rows.filter((r) => r.policy.changes.insideWindow === "refused").length;
      return `<h2>Cancelling</h2><p>Cancelling is free up to a number of hours before your table that each restaurant sets: here, ${range(windows, (n) => `${n} hours`)}. Cancel in time and everything you paid comes back. Inside that time, the restaurant keeps what was paid. A set or tasting menu has its own, usually longer, time.</p>
<p>Open the reservation under ${link(ctx, "/reservations", "Your reservations")}: it says until when cancelling is free, and exactly what cancelling now would give back and keep, before you confirm. A cancelled reservation cannot be restored.</p>
<h2>Changing a reservation</h2><p>You can move a reservation to another date, time, part of the room or size of party, subject to what is free. We hold the new table first and show what the change does to the money before you confirm:</p>
<ul><li>If the changed booking asks more (a larger party over the deposit size, a busy hour), you pay the difference.</li><li>If it asks less, the difference comes back to your card, outside the free-cancellation time.</li><li>Inside that time, ${refused} of our restaurants take no change at all; the others will still move you where they have room, but give nothing back.</li></ul>
<p>The occasion and the note for the restaurant can be changed at any time.</p>`;
    },
  },
  {
    slug: "set-menus",
    title: "Set and tasting menus",
    icon: "utensils",
    intro: "Booked for a seating, paid for in full when you book, with their own cancellation terms.",
    body: (_ctx, rows) => {
      const menus = rows.flatMap((r) => r.setMenus);
      return `<p>${menus.length} set and tasting menus are on offer, each served on certain days at fixed seatings, for a party between the sizes it names. You book a seating, not a table, and pay for the menu in full when you book.</p>
<h2>What you pay</h2><p>The menu's price for each guest; the drinks pairing, where there is one, only if you ask for it; and the restaurant's service charge on both, where the restaurant adds one for a party of your size. We show it line by line before you pay.</p>
<h2>Cancelling a menu</h2><p>A menu can be cancelled for a full refund until its own time before the seating: ${menus.length ? range(menus.map((m) => m.refundableUntilHours), (n) => `${n} hours`) : "72 hours"} here. After that the payment is kept. Changing a prepaid menu follows the same time.</p>`;
    },
  },
  {
    slug: "children",
    title: "Children",
    icon: "child",
    intro: "Tell us how many of your party are under 12 when you look for a table: some seats and some hours are not for them.",
    body: (_ctx, rows) => {
      const outBy = rows.filter((r) => r.policy.children.outBy).length;
      const notAt = rows.filter((r) => r.policy.children.notSeatedIn.length > 0).length;
      const chairs = rows.filter((r) => r.features.includes("high-chairs")).length;
      return `<p>Children are welcome at every restaurant we list. Two things depend on the restaurant, and the tables we offer you already take them into account once you say how many of your party are under 12:</p>
<ul><li><strong>Where they sit.</strong> ${notAt} restaurants do not seat under-12s at a bar or a chef's counter.</li><li><strong>How late.</strong> ${outBy} restaurants ask parties with under-12s to have left by an hour they name, so we offer only tables that end by then.</li></ul>
<p>${chairs} restaurants have high chairs: ask for one in the note when you book. Children count towards the size of your party, for the table and for any deposit.</p>`;
    },
  },
  {
    slug: "large-parties",
    title: "Larger parties and private dining",
    icon: "users",
    intro: "Each restaurant books parties online up to its own limit. Beyond it, many take a private dining request.",
    body: (_ctx, rows) => {
      const limits = rows.map((r) => r.policy.maxOnlineParty);
      const private_ = rows.filter((r) => r.policy.privateDining);
      return `<p>Online bookings are for up to ${range(limits, String)} guests, depending on the restaurant: its page says how many. A larger table may be two pushed together, which we show when we offer it. Larger parties often carry a deposit.</p>
<h2>Private dining</h2><p>${private_.length} restaurants take larger parties by private dining request, up to ${private_.length ? Math.max(...private_.map((r) => r.policy.privateDining?.maxParty ?? 0)) : 0} guests, usually with a minimum spend a head. Send one from the restaurant's booking box when your party is over its online limit.</p>
<p>A request is not a booking: nothing is charged, no table is held, and the restaurant answers it itself. Your requests are listed under your reservations.</p>`;
    },
  },
  {
    slug: "waitlist",
    title: "The waitlist",
    icon: "clock",
    intro: "When a seating time has no table for your party, you can join its waitlist.",
    body: (ctx) => `<p>A seating time shown as full has no table for your party in any part of the room. Choose it and you can join its waitlist: it costs nothing and holds nothing. The waitlist is per restaurant, date and seating time.</p>
<h2>Your place in line</h2><p>Your places in line are under ${link(ctx, "/reservations/waitlist", "Waitlists and requests")}, each with its position: 1 is next. You move up when someone ahead of you leaves the line. A place in line is not a booking, so keep looking for a table elsewhere if you need one for certain.</p>
<h2>Leaving the line</h2><p>You can leave a waitlist at any time from the same page. You cannot join the line for a time that still has a table: book it instead.</p>`,
  },
  {
    slug: "payments",
    title: "Payments",
    icon: "lock",
    intro: "One payment when you book, when a restaurant asks one. Refunds go back to the card that paid.",
    body: (ctx) => `<p>Booking a table is free. Where a restaurant asks something up front, a deposit or a prepaid menu, it is charged once, when you book, and shown before you pay. You can pay with a card saved to your account or a new one, which is used for that payment only.</p>
<h2>When a card is refused</h2><p>If the bank declines the card, or it has expired, nothing is charged and nothing is booked; your table stays held for the rest of its ${HOLD_MINUTES} minutes so you can try another card.</p>
<h2>Changes and refunds</h2><p>A change that asks more is charged as a second payment; one that asks less is refunded against what you paid, the latest payment first. Cancelling in time refunds everything. Refunds go back to the card that paid. Manage your cards under ${link(ctx, "/account/payment-methods", "Payment methods")}.</p>`,
  },
  {
    slug: "terms",
    title: "Terms of booking",
    icon: "receipt",
    intro: "The short version: the restaurant's own terms apply to your table, and we show them before you book.",
    body: () => `<p>Thistlecombe Tables books tables on behalf of the restaurants listed. Each restaurant sets its menus, prices, deposits, cancellation and change terms, its rules for children and larger parties, and its dress code; they are shown on its page and with every table we offer. By booking you accept them.</p>
<p>We charge no booking fee. Amounts are in US dollars. A reservation is for the party, date, time and part of the room shown on it; arriving late may shorten your table. Please cancel a reservation you cannot keep: another party may be waiting for it.</p>`,
  },
  {
    slug: "privacy",
    title: "Privacy and cookies",
    icon: "shield",
    intro: "What we keep about you, and why.",
    body: () => `<p>We keep your name, email address, phone number and saved cards to book tables in your name, and your reservations to show you your history. We pass the restaurant your name, your party and your note for the table you book. We never sell what we keep.</p>
<p>We use a cookie to keep you signed in and another to remember your answer to our cookie notice. With your say-so we also count which pages are used. You can ask for your account to be closed at any time.</p>`,
  },
];

export const helpTopic = (slug: string): HelpTopic | undefined => HELP_TOPICS.find((t) => t.slug === slug);
const nav = (ctx: PageCtx) => [{ label: "Help centre", href: href(ctx.prefix, "/help") }, ...HELP_TOPICS.map((t) => ({ label: t.title, href: href(ctx.prefix, `/help/${t.slug}`) }))];

export function helpIndexPage(ctx: PageCtx): Html {
  const cards = HELP_TOPICS.map((t) => `<li><a class="tt-help-card" href="${esc(href(ctx.prefix, `/help/${t.slug}`))}">${icon(t.icon)}<span class="tt-help-card__title">${esc(t.title)}</span><span class="tt-help-card__text">${esc(t.intro)}</span></a></li>`).join("");
  return articleLayout({ eyebrow: "Help centre", title: "How can we help?", intro: "Booking, deposits, cancelling and the rest, in plain words. Each restaurant's own terms are on its page.", nav: nav(ctx), current: href(ctx.prefix, "/help"), body: `<ul class="tt-help-cards">${cards}</ul>` });
}

export function helpTopicPage(ctx: PageCtx, topic: HelpTopic, rows: readonly T.Restaurant[]): Html {
  const others = HELP_TOPICS.filter((t) => t.slug !== topic.slug).slice(0, 3);
  const more = `<aside class="tt-help-more"><p class="tt-book__label">Also in help</p><ul>${others.map((t) => `<li>${link(ctx, `/help/${t.slug}`, t.title)}</li>`).join("")}</ul><p>Still stuck? Each restaurant's page has its own house rules, and your reservation page says exactly what applies to your booking.</p></aside>`;
  return articleLayout({ eyebrow: "Help centre", title: topic.title, intro: topic.intro, nav: nav(ctx), current: href(ctx.prefix, `/help/${topic.slug}`), body: `${topic.body(ctx, rows)}${more}` });
}
