import { button, href, notFound, picture as img, type Html, type PageCtx } from "@benchme/site-ui";
import { TAKEOFF, WING_SUNSET } from "../../photos.js";
import { picture } from "../parts.js";

/** A route line drawn across the top of the page that is not there: a flight that went somewhere else. */
const LOST = `<svg class="tm-lost" viewBox="0 0 600 120" aria-hidden="true"><path d="M20 100 C 160 10, 330 10, 470 70" fill="none" stroke="currentColor" stroke-width="2.5" stroke-dasharray="7 8"/><circle cx="20" cy="100" r="7" fill="currentColor"/><g transform="translate(478 74) rotate(28)"><path d="M-14 0 L14 0 M2 -12 L8 0 L2 12 M-12 -5 L-8 0 L-12 5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></g><text x="530" y="112" font-size="26" fill="currentColor" font-family="inherit">?</text></svg>`;

export function notFoundPage(ctx: PageCtx, what = "That page"): Html {
  return LOST + notFound({
    title: `${what} is not here`,
    text: "It may have moved, or the address may be mistyped. These will get you somewhere.",
    actions: `${button({ label: "Book a flight", href: href(ctx.prefix, "/") })}${button({ label: "My trips", href: href(ctx.prefix, "/trips"), variant: "secondary" })}${button({ label: "Help centre", href: href(ctx.prefix, "/help"), variant: "secondary" })}`,
  });
}

/** What sits beside the sign-in and sign-up cards on a wide screen. */
export function authAside(ctx: PageCtx, which: "signIn" | "signUp"): Html {
  const photo = picture(ctx, which === "signIn" ? WING_SUNSET : TAKEOFF);
  return `<figure class="tm-auth-aside">${img(photo)}<figcaption><p class="eyebrow">${which === "signIn" ? "Tallowmere Tailwind" : "Your account"}</p><p class="tm-auth-aside__line">${which === "signIn" ? "Your trips, your travel credit and your tier, applied to every price before you pay." : "Every trip you book, your travel credit and your saved cards, in one place. Prices are shown in full before you pay."}</p></figcaption></figure>`;
}
