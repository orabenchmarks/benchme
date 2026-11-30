import { button, href, notFound, picture as img, type Html, type PageCtx } from "@benchme/site-ui";
import { TAKEOFF, WING_SUNSET } from "../../photos.js";
import { picture } from "../parts.js";

export function notFoundPage(ctx: PageCtx, what = "That page"): Html {
  return notFound({
    title: `${what} is not here`,
    text: "It may have moved, or the address may be mistyped. These will get you somewhere.",
    actions: `${button({ label: "Book a flight", href: href(ctx.prefix, "/") })}${button({ label: "My trips", href: href(ctx.prefix, "/trips"), variant: "secondary" })}${button({ label: "Help centre", href: href(ctx.prefix, "/help"), variant: "secondary" })}`,
  });
}

/** What sits beside the sign-in and sign-up cards on a wide screen. */
export function authAside(ctx: PageCtx, which: "signIn" | "signUp"): Html {
  const photo = picture(ctx, which === "signIn" ? WING_SUNSET : TAKEOFF);
  return `<figure class="tm-auth-aside">${img(photo)}<figcaption><p class="eyebrow">Tallowmere Tailwind</p><p class="tm-auth-aside__line">${which === "signIn" ? "Your trips, your travel credit and your tier, applied to every price before you pay." : "Join free. Every account is a Tailwind membership, and Gale members check a first bag free."}</p></figcaption></figure>`;
}
