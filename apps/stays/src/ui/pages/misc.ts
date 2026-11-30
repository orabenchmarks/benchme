import type { StaysPromo, StaysPromoRule } from "@benchme/scenarios";
import type { Account } from "@benchme/site-kit";
import { button, date, definitions, esc, href, icon, notFound, panel, picture as img, type Html, type PageCtx } from "@benchme/site-ui";
import { BREAKFAST, LOUNGE } from "../../photos.js";
import { picture } from "../parts.js";

const RULE: { [K in StaysPromoRule["kind"]]: (rule: Extract<StaysPromoRule, { kind: K }>) => string } = {
  "min-nights": (r) => `Stays of ${r.nights} nights or more.`,
  city: (r) => `Stays in ${r.city}.`,
  "check-in-between": (r) => `Stays that begin between ${date(r.from)} and ${date(r.to)}.`,
  "first-booking": () => "Your first booking with us.",
};
const ruleLine = (rule: StaysPromoRule): string => (RULE[rule.kind] as (r: StaysPromoRule) => string)(rule);

/** The offers page: the codes that can be used today, each with every rule it has. The site's rules refuse a code used any other way. */
export function offersPage(ctx: PageCtx, promos: readonly StaysPromo[]): Html {
  const cards = promos
    .map(
      (p) => `<article class="ls-offer"><p class="ls-offer__off">${p.off.kind === "percent" ? `${p.off.value}%` : `$${p.off.value}`}<span>off</span></p><div class="ls-offer__body"><h2 class="ls-offer__title">${esc(p.label)}</h2>
<ul>${p.rules.map((r) => `<li>${esc(ruleLine(r))}</li>`).join("")}<li>Off the room rate, not extras, taxes or fees.</li><li>Use it by ${esc(date(p.validUntil))}.</li></ul></div>
<p class="ls-offer__code"><span>Code</span><strong class="ls-code">${esc(p.code)}</strong></p></article>`,
    )
    .join("");
  return `<div class="container ls-page-head"><p class="eyebrow">Offers</p><h1>Codes you can use today</h1><p>Enter a code on the review step, before you pay. One code a booking.</p></div>
<div class="container ls-offers">${cards}
<section class="ls-offers__rules"><h2>How codes work</h2><ul><li>A code comes off the room rate of your stay, never below zero.</li><li>A code cannot be used with a Saver (non-refundable) rate.</li><li>A code can be used together with your member rate; each is worked out on the room rate.</li><li>One code a booking. A code past its last day is refused.</li></ul>
<p>${button({ label: "Find a stay", href: href(ctx.prefix, "/search") })}</p></section></div>`;
}

/** The account's profile, and its API token where the workspace has a door a token opens. */
export function profilePage(ctx: PageCtx, d: { account: Account; token: { value: string | null; uses: string[] } | null }): Html {
  const a = d.account;
  const rows = [
    { label: "Name", value: a.name },
    { label: "Email", value: a.email },
    { label: "Phone", value: a.phone ?? "Not given" },
    { label: "Date of birth", value: a.birthDate ? date(a.birthDate) : "Not given" },
    { label: "Address", value: a.address ? `${a.address.line1}, ${a.address.city} ${a.address.postcode}` : "Not given" },
  ];
  const household = a.household?.length
    ? panel({ title: "Travelling with you", intro: "The people you usually book for.", body: definitions(a.household.map((m) => ({ label: m.relation[0]?.toUpperCase() + m.relation.slice(1), value: `${m.name}, born ${date(m.birthDate)}` }))) })
    : "";
  const token = d.token
    ? panel({
        title: "API access",
        intro: `A token signs requests in as you: send it as "Authorization: Bearer <token>" ${d.token.uses.join(", or ")}.`,
        body: `<p class="ls-token">${d.token.value ? `<code>${esc(d.token.value)}</code>` : "No token yet."}</p><form method="post" action="${esc(href(ctx.prefix, "/account/token"))}">${button({ label: d.token.value ? "Replace the token" : "Create a token", variant: "secondary", size: "sm" })}</form>`,
      })
    : "";
  return `${panel({ title: "Your details", body: definitions(rows) })}${household}${panel({ title: "Membership", body: `<p class="ls-member-line">${icon("key")}<span><strong>Larchmere member.</strong> Member rates show on every price while you are signed in.</span></p>` })}${token}`;
}

export function notFoundPage(ctx: PageCtx, what = "That page"): Html {
  return notFound({
    title: `${what} is not here`,
    text: "It may have moved, or the address may be mistyped. These will get you somewhere.",
    actions: `${button({ label: "Find a stay", href: href(ctx.prefix, "/search") })}${button({ label: "Destinations", href: href(ctx.prefix, "/destinations"), variant: "secondary" })}${button({ label: "Help centre", href: href(ctx.prefix, "/help"), variant: "secondary" })}`,
  });
}

/** What sits beside the sign-in and sign-up cards on a wide screen. */
export function authAside(ctx: PageCtx, which: "signIn" | "signUp"): Html {
  const photo = picture(ctx, which === "signIn" ? LOUNGE : BREAKFAST);
  return `<figure class="ls-auth-aside">${img(photo)}<figcaption><p class="eyebrow">Larchmere members</p><p class="ls-auth-aside__line">${which === "signIn" ? "Your trips, your saved cards, and a lower rate at participating stays." : "Join free. Member rates are up to 12% off the room rate, from your first booking."}</p></figcaption></figure>`;
}
