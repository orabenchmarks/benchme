import type { TicketsHelpTopic } from "@benchme/scenarios";
import { button, esc, href, icon, type Html, type PageCtx } from "@benchme/site-ui";
import { bodyHtml } from "./help.js";

/** Reel Club, as the membership is explained to someone thinking of it: what it costs, what it gives, the small print from the help topic. */
export function clubPage(ctx: PageCtx, topic: TicketsHelpTopic | null): Html {
  const perks = [
    { icon: "receipt", title: "No booking fees", text: "On every order, for films and live events alike. A family of four saves up to $6.00 at the cinema and $11.00 at a concert." },
    { icon: "refresh", title: "Two free exchanges a month", text: "Plans change. Move an order to another time, another seat or another film twice in each membership month without the exchange fee." },
    { icon: "tag", title: "Member prices", text: "Some screenings have a member price, shown beside the usual one wherever you see a showtime." },
  ];
  return `<section class="tk-clubhero"><div class="container tk-clubhero__inner"><div class="tk-clubhero__copy"><p class="tk-eyebrow">Orrowen Reel Club</p><h1 class="tk-clubhero__title">Go more often.<br>Pay less to book.</h1><p class="tk-clubhero__text">One membership for twelve cinemas and nine stages in six cities. $9.99 a month.</p>
<div class="tk-clubhero__actions">${ctx.user ? button({ label: "Your membership", href: href(ctx.prefix, "/account/membership"), variant: "light", size: "lg" }) : button({ label: "Sign in to see your membership", href: href(ctx.prefix, "/login?next=%2Faccount%2Fmembership"), variant: "light", size: "lg" })}</div></div>
<div class="tk-club__card tk-club__card--big" aria-hidden="true"><span class="tk-club__chip">REEL CLUB</span><span class="tk-club__name">${esc(ctx.user?.name ?? "Your name here")}</span><span class="tk-club__no">MEMBER · 0427 1193</span></div></div></section>
<section class="section"><div class="container"><ul class="tk-perk-grid">${perks.map((p) => `<li class="tk-perk">${icon(p.icon)}<h2 class="tk-perk__title">${esc(p.title)}</h2><p>${esc(p.text)}</p></li>`).join("")}</ul>
${topic ? `<div class="tk-club-small prose"><h2>The small print</h2>${bodyHtml(topic.body)}</div>` : ""}</div></section>`;
}
