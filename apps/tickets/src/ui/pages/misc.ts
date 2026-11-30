import { button, esc, href, icon, notFound, type Html, type PageCtx } from "@benchme/site-ui";
import { foyerPhoto } from "../parts.js";

export function notFoundPage(ctx: PageCtx, what = "That page"): Html {
  return `<div class="tk-404">${notFound({
    code: "404 · Not showing",
    title: `${what} is not on`,
    text: "It may have finished its run, or the address may be mistyped. These will get you somewhere.",
    actions: `${button({ label: "What's on", href: href(ctx.prefix, "/whats-on"), icon: "ticket" })}${button({ label: "Cinemas and venues", href: href(ctx.prefix, "/venues"), variant: "secondary" })}${button({ label: "Help centre", href: href(ctx.prefix, "/help"), variant: "secondary" })}`,
  })}</div>`;
}

/** What sits beside the sign-in and sign-up cards on a wide screen. */
export function authAside(ctx: PageCtx, which: "signIn" | "signUp"): Html {
  const photo = foyerPhoto(ctx);
  const lines = which === "signIn"
    ? ["Your e-tickets in one place", "Exchange or refund in a few clicks", "Saved cards for a faster checkout"]
    : ["Choose seats and pay in under a minute", "E-tickets by email and under My tickets", "Join Reel Club for no booking fees"];
  return `<figure class="tk-auth-aside"><img src="${esc(photo.src)}" alt="${esc(photo.alt)}" loading="lazy"><figcaption><p class="tk-eyebrow">${which === "signIn" ? "Welcome back" : "New to Orrowen"}</p><ul>${lines.map((l) => `<li>${icon("check", "icon icon--sm")}<span>${esc(l)}</span></li>`).join("")}</ul></figcaption></figure>`;
}
