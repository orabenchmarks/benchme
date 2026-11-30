import type { Account } from "@benchme/site-kit";
import { button, date, definitions, esc, href, icon, money, panel, plural, type Html, type PageCtx } from "@benchme/site-ui";
import type { MembershipView, OrderView } from "../../services/box-office.js";

/** The account's profile, and its API token where the workspace has a door a token opens. */
export function profilePage(ctx: PageCtx, d: { account: Account; member: boolean; token: { value: string | null; uses: string[] } | null }): Html {
  const a = d.account;
  const rows = [
    { label: "Name", value: a.name },
    { label: "Email", value: a.email },
    { label: "Phone", value: a.phone ?? "Not given" },
    { label: "Date of birth", value: a.birthDate ? date(a.birthDate) : "Not given" },
    { label: "Address", value: a.address ? `${a.address.line1}, ${a.address.city} ${a.address.postcode}` : "Not given" },
  ];
  const household = a.household?.length
    ? panel({ title: "Who you book for", intro: "The people on your account, for choosing the right ticket types.", body: definitions(a.household.map((m) => ({ label: `${m.relation[0]?.toUpperCase() ?? ""}${m.relation.slice(1)}`, value: `${m.name}, born ${date(m.birthDate)}` }))) })
    : "";
  const token = d.token
    ? panel({
        title: "API access",
        intro: `A token signs requests in as you: send it as "Authorization: Bearer <token>" ${d.token.uses.join(", or ")}.`,
        body: `<p class="tk-token">${d.token.value ? `<code>${esc(d.token.value)}</code>` : "No token yet."}</p><form method="post" action="${esc(href(ctx.prefix, "/account/token"))}">${button({ label: d.token.value ? "Replace the token" : "Create a token", variant: "secondary", size: "sm" })}</form>`,
      })
    : "";
  const club = panel({ title: "Reel Club", body: `<p class="tk-member-line">${icon("star")}<span>${d.member ? "<strong>You are a member.</strong> No booking fees, two free exchanges a month." : "Not a member. Members pay no booking fees and get two free exchanges every month."}</span><a class="link" href="${esc(href(ctx.prefix, "/account/membership"))}">${d.member ? "Your membership" : "About Reel Club"}</a></p>` });
  return `${panel({ title: "Your details", body: definitions(rows) })}${household}${club}${token}`;
}

/** What a member has saved, worked out from their orders: the booking fees not charged and the free exchanges' fees. */
export interface ClubSavings {
  fees: number;
  exchanges: number;
  orders: number;
}

export function membershipPage(ctx: PageCtx, d: { membership: MembershipView; savings: ClubSavings; upcoming: OrderView[] }): Html {
  const m = d.membership;
  if (!m.member) {
    return `<section class="tk-clubcard tk-clubcard--off"><div><p class="tk-eyebrow">${esc(m.name)}</p><h2 class="tk-clubcard__title">Not a member yet</h2><p>${esc(m.name)} is ${esc(money(m.monthly, { cents: true }))} a month, at every Orrowen cinema and stage.</p></div></section>
${panel({ title: "What members get", body: `<ul class="tk-perks"><li>${icon("check")}<span><strong>No booking fees</strong>, on films and live events.</span></li><li>${icon("check")}<span><strong>${m.freeExchangesPerMonth} free exchanges</strong> in each membership month.</span></li><li>${icon("check")}<span><strong>Member prices</strong> on some screenings, shown beside the usual one.</span></li></ul><p>${button({ label: "Read about Reel Club", href: href(ctx.prefix, "/help/reel-club"), variant: "secondary" })}</p>` })}`;
  }
  const used = m.freeExchangesPerMonth - m.freeExchangesLeft;
  const meter = Array.from({ length: m.freeExchangesPerMonth }, (_, i) => `<span class="tk-meter__dot${i < used ? " is-used" : ""}"></span>`).join("");
  const card = `<section class="tk-clubcard"><div class="tk-clubcard__face"><p class="tk-clubcard__brand">${icon("star", "icon icon--sm")}<span>${esc(m.name)}</span></p><p class="tk-clubcard__name">${esc(ctx.user?.name ?? "")}</p><p class="tk-clubcard__since">Member since ${esc(date(m.joinedOn ?? ""))}</p></div>
<div class="tk-clubcard__stats"><div class="tk-stat"><span class="tk-stat__n">${m.freeExchangesLeft}<small> of ${m.freeExchangesPerMonth}</small></span><span class="tk-stat__label">free exchanges left this month</span><span class="tk-meter">${meter}</span></div>
<div class="tk-stat"><span class="tk-stat__n">${esc(money(d.savings.fees + d.savings.exchanges, { cents: true }))}</span><span class="tk-stat__label">saved on ${esc(plural(d.savings.orders, "order"))}</span></div>
<div class="tk-stat"><span class="tk-stat__n">${esc(money(m.monthly, { cents: true }))}</span><span class="tk-stat__label">a month</span></div></div></section>`;
  const month = m.month ? `<p class="tk-muted">This membership month runs from ${esc(date(m.month.from))} to ${esc(date(m.month.to))}. Free exchanges start again on the day after.</p>` : "";
  const saved = panel({
    title: "Your savings",
    body: definitions([
      { label: "Booking fees not charged", value: money(d.savings.fees, { cents: true }) },
      { label: "Exchange fees not charged", value: money(d.savings.exchanges, { cents: true }) },
      { label: "Orders as a member", value: String(d.savings.orders) },
    ]),
  });
  const perks = panel({ title: "Your benefits", body: `<ul class="tk-perks"><li>${icon("check")}<span><strong>No booking fees</strong>, on films and live events.</span></li><li>${icon("check")}<span><strong>${m.freeExchangesPerMonth} free exchanges</strong> in each membership month.</span></li><li>${icon("check")}<span><strong>Member prices</strong> on some screenings, shown beside the usual one.</span></li></ul>${month}` });
  return `${card}${perks}${saved}${d.upcoming.length ? `<p>${button({ label: `Your ${plural(d.upcoming.length, "upcoming order")}`, href: href(ctx.prefix, "/account/orders"), variant: "secondary" })}</p>` : ""}`;
}
