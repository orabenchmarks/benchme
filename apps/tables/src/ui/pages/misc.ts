import type { Account } from "@benchme/site-kit";
import { button, date, definitions, esc, href, icon, notFound, panel, picture, type Html, type PageCtx } from "@benchme/site-ui";
import { HERO_DAY, editorial } from "../photos.js";
import { pic, plateDrawing } from "../parts.js";

export function notFoundPage(ctx: PageCtx, what = "That page"): Html {
  return `<div class="tt-404">${plateDrawing("tt-404__drawing")}${notFound({
    title: `${what} is not on the menu`,
    text: "It may have moved, or the address may be mistyped. These will get you to a table.",
    actions: `${button({ label: "Find a table", href: href(ctx.prefix, "/restaurants") })}${button({ label: "Your reservations", href: href(ctx.prefix, "/reservations"), variant: "secondary" })}${button({ label: "Help centre", href: href(ctx.prefix, "/help"), variant: "secondary" })}`,
  })}</div>`;
}

/** What sits beside the sign-in and sign-up cards on a wide screen. */
export function authAside(ctx: PageCtx, which: "signIn" | "signUp"): Html {
  const photo = pic(ctx, which === "signIn" ? HERO_DAY : editorial(1));
  return `<figure class="tt-auth-aside">${picture(photo)}<figcaption><p class="eyebrow">Thistlecombe Tables</p><p class="tt-auth-aside__line">${which === "signIn" ? "Your reservations, your places in line and your saved cards, in one place." : "Booking is free. An account keeps your reservations, so you can change or cancel them any time."}</p></figcaption></figure>`;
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
  const token = d.token
    ? panel({
        title: "API access",
        intro: `A token signs requests in as you: send it as "Authorization: Bearer <token>" ${d.token.uses.join(", or ")}.`,
        body: `<p class="tt-token">${d.token.value ? `<code>${esc(d.token.value)}</code>` : "No token yet."}</p><form method="post" action="${esc(href(ctx.prefix, "/account/token"))}">${button({ label: d.token.value ? "Replace the token" : "Create a token", variant: "secondary", size: "sm" })}</form>`,
      })
    : "";
  return `${panel({ title: "Your details", intro: "The name a restaurant books your table in, and how it can reach you.", body: definitions(rows) })}${panel({ title: "Your cards", body: `<p class="tt-line">${icon("card")}<span>Cards you save are offered first when a table asks for a deposit or a set menu is paid in advance. <a class="link" href="${esc(href(ctx.prefix, "/account/payment-methods"))}">Manage payment methods</a></span></p>` })}${token}`;
}
