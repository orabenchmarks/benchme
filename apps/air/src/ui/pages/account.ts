import type { Account } from "@benchme/site-kit";
import { button, date, definitions, esc, href, icon, panel, picture as img, type Html, type PageCtx } from "@benchme/site-ui";
import type { CreditBalance, Membership } from "../../domain/ports.js";
import { WING_SUNSET } from "../../photos.js";
import { moment, picture, usd } from "../parts.js";

/** The account: Tallowmere Tailwind and travel credit first (what an airline account is for), then the profile, then API access. */
export function accountPage(ctx: PageCtx, d: { account: Account; membership: Membership | null; credits: CreditBalance; token: { value: string | null; uses: string[] } | null }): Html {
  const m = d.membership;
  const card = m
    ? `<section class="tm-card tm-card--${esc(m.tier)}"><div class="tm-card__media">${img(picture(ctx, WING_SUNSET))}</div><div class="tm-card__body"><p class="tm-card__brand">Tallowmere Tailwind</p><p class="tm-card__tier">${esc(m.tierName)}</p><p class="tm-card__number">${esc(m.memberNumber)}</p><p class="tm-card__name">${esc(d.account.name)} · member since ${m.since}</p></div></section>
<div class="tm-benefits"><h2>What ${esc(m.tierName)} gives you</h2>${m.benefits.length ? `<ul>${m.benefits.map((b) => `<li>${icon("check", "icon icon--sm")}<span>${esc(b)}, on every fare, for everyone you book.</span></li>`).join("")}</ul>` : `<p>Breeze is where everyone starts: your number is on every booking, and your trips and cards are in one place. Gale adds a first checked bag and standard seats free.</p>`}<p><a class="link" href="${esc(href(ctx.prefix, "/tailwind"))}">How Tailwind works</a></p></div>`
    : `<div class="tm-benefits"><h2>No Tailwind number on this account</h2><p>Your trips and saved cards are kept here all the same. <a class="link" href="${esc(href(ctx.prefix, "/tailwind"))}">How Tailwind works</a></p></div>`;
  const credits = d.credits.credits.length
    ? `<p class="tm-balance">${icon("receipt", "icon")}<span>Travel credit to spend <strong>${esc(usd(d.credits.balance))}</strong></span></p><ul class="tm-credits">${d.credits.credits
        .map((c) => `<li><span class="tm-credits__what"><strong>${esc(c.reason)}</strong><span>${esc(c.id)} · issued ${esc(moment(c.issuedAt))}${c.tripId ? ` · <a class="link" href="${esc(href(ctx.prefix, `/trips/${encodeURIComponent(c.tripId)}`))}">trip ${esc(c.tripId)}</a>` : ""}</span></span><span class="tm-credits__left">${esc(usd(c.remaining))}<span>of ${esc(usd(c.amount))}</span></span></li>`)
        .join("")}</ul><p class="tm-muted">Credit is spent on a new booking when you ask for it on the review page, oldest first.</p>`
    : `<p class="tm-muted">No travel credit. Credit comes from a cancelled Standard fare, or a change to a cheaper flight on Flex.</p>`;
  const a = d.account;
  const rows = [
    { label: "Name", value: a.name },
    { label: "Email", value: a.email },
    { label: "Phone", value: a.phone ?? "Not given" },
    { label: "Date of birth", value: a.birthDate ? date(a.birthDate) : "Not given" },
    { label: "Address", value: a.address ? `${a.address.line1}, ${a.address.city} ${a.address.postcode}` : "Not given" },
  ];
  const household = a.household?.length ? panel({ title: "Who you travel with", intro: "Their dates of birth decide the fare each pays: under 2 on a lap, 2 to 11 a child.", body: definitions(a.household.map((h) => ({ label: `${h.relation[0]?.toUpperCase() ?? ""}${h.relation.slice(1)}`, value: `${h.name}, born ${date(h.birthDate)}` }))) }) : "";
  const token = d.token
    ? panel({
        title: "API access",
        intro: `A token signs requests in as you: send it as "Authorization: Bearer <token>" ${d.token.uses.join(", or ")}.`,
        body: `<p class="tm-token">${d.token.value ? `<code>${esc(d.token.value)}</code>` : "No token yet."}</p><form method="post" action="${esc(href(ctx.prefix, "/account/token"))}">${button({ label: d.token.value ? "Replace the token" : "Create a token", variant: "secondary", size: "sm" })}</form>`,
      })
    : "";
  return `<div class="tm-account">${panel({ title: "Tallowmere Tailwind", body: `<div class="tm-member-card">${card}</div>` })}${panel({ title: "Travel credit", body: credits })}${panel({ title: "Your details", body: definitions(rows) })}${household}${token}</div>`;
}
