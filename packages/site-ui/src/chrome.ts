import { esc, href, type Html } from "./html.js";
import { icon } from "./icons.js";
import type { NavLink, PageCtx, Skin } from "./skin.js";

/**
 * What surrounds every page: the announcement bar, the header, the footer, the cookie notice. Each is a function a
 * skin can call to build a header or footer of its own, and the defaults below are made of them. All of it works
 * with scripts off: the phone menu and the account menu are <details>, the cookie notice and sign-out are forms.
 */

const links = (ctx: PageCtx, items: readonly NavLink[], cls: string): Html => items.map((l) => `<li><a class="${cls}" href="${esc(href(ctx.prefix, l.href))}">${esc(l.label)}</a></li>`).join("");

/** Where a sign-in on this page comes back to. */
const next = (ctx: PageCtx): string => (ctx.path && ctx.path !== "/" ? `?next=${encodeURIComponent(ctx.path)}` : "");

export function logoLink(ctx: PageCtx, skin: Skin, cls = "logo"): Html {
  return `<a class="${cls}" href="${esc(href(ctx.prefix, "/"))}" aria-label="${esc(skin.brand.name)}: home">${skin.brand.logo}</a>`;
}

export function announcementBar(ctx: PageCtx, skin: Skin): Html {
  return `<div class="announcement"><div class="container announcement__inner"><p>${esc(skin.voice.announcement)}</p><ul class="announcement__links">${links(ctx, skin.utility, "announcement__link")}</ul></div></div>`;
}

/** The header's account corner: who is signed in and what they can open, or the way in. */
export function accountMenu(ctx: PageCtx, skin: Skin): Html {
  const trips = `<a class="header-link" href="${esc(href(ctx.prefix, skin.account.href))}">${icon(skin.account.icon)}<span>${esc(skin.account.label)}</span></a>`;
  if (!ctx.user) {
    return `${trips}<a class="header-link" href="${esc(href(ctx.prefix, `/login${next(ctx)}`))}">${icon("user")}<span>Sign in</span></a><a class="btn btn--primary btn--sm header-join" href="${esc(href(ctx.prefix, "/signup"))}">Join</a>`;
  }
  const first = ctx.user.name.split(" ")[0] ?? ctx.user.name;
  return `${trips}<details class="account-menu"><summary class="header-link">${icon("user")}<span>${esc(first)}</span>${icon("chevron-down", "icon icon--sm")}</summary>
<div class="account-menu__panel"><p class="account-menu__who">${esc(ctx.user.name)}<span>${esc(ctx.user.email)}</span></p>
<ul>${links(ctx, skin.account.links, "account-menu__link")}</ul>
<form method="post" action="${esc(href(ctx.prefix, "/logout"))}"><button class="account-menu__link account-menu__out" type="submit">Sign out</button></form></div></details>`;
}

/** The phone-width menu: a <details>, so it opens with no script at all. */
export function mobileMenu(ctx: PageCtx, skin: Skin): Html {
  const account = ctx.user
    ? `${links(ctx, skin.account.links, "mobile-menu__link")}<li><form method="post" action="${esc(href(ctx.prefix, "/logout"))}"><button class="mobile-menu__link" type="submit">Sign out</button></form></li>`
    : `<li><a class="mobile-menu__link" href="${esc(href(ctx.prefix, `/login${next(ctx)}`))}">Sign in</a></li><li><a class="mobile-menu__link" href="${esc(href(ctx.prefix, "/signup"))}">Create an account</a></li>`;
  return `<details class="mobile-menu"><summary class="icon-btn" aria-label="Menu">${icon("menu")}</summary>
<nav class="mobile-menu__panel" aria-label="Menu"><ul class="mobile-menu__main">${links(ctx, skin.nav, "mobile-menu__link")}</ul><ul class="mobile-menu__more">${account}${links(ctx, skin.utility, "mobile-menu__link")}</ul></nav></details>`;
}

export function siteHeader(ctx: PageCtx, skin: Skin): Html {
  return `<header class="site-header"><div class="container site-header__bar">${mobileMenu(ctx, skin)}${logoLink(ctx, skin)}
<nav class="site-nav" aria-label="Main"><ul>${links(ctx, skin.nav, "site-nav__link")}</ul></nav>
<div class="header-actions">${accountMenu(ctx, skin)}</div></div></header>`;
}

/** The header of a paid flow: the logo, that the page is secure, and one way out. Nothing else to wander off to. */
export function flowHeader(ctx: PageCtx, skin: Skin, back?: NavLink): Html {
  return `<header class="site-header site-header--flow"><div class="container site-header__bar">${logoLink(ctx, skin)}<p class="secure-note">${icon("lock", "icon icon--sm")}<span>Secure checkout</span></p>${
    back ? `<a class="header-link" href="${esc(href(ctx.prefix, back.href))}">${esc(back.label)}</a>` : ""
  }</div></header>`;
}

export function newsletterForm(ctx: PageCtx, skin: Skin): Html {
  const n = skin.voice.newsletter;
  return `<form class="newsletter" method="post" action="${esc(href(ctx.prefix, "/newsletter"))}"><input type="hidden" name="next" value="${esc(ctx.path)}"><label class="visually-hidden" for="newsletter-email">Email address</label>
<input id="newsletter-email" name="email" type="email" placeholder="Email address" autocomplete="email" required><button class="btn btn--primary" type="submit">${esc(n.button)}</button></form>`;
}

export function siteFooter(ctx: PageCtx, skin: Skin): Html {
  const columns = skin.footer.columns.map((c) => `<div class="footer-col"><h2 class="footer-col__title">${esc(c.title)}</h2><ul>${links(ctx, c.links, "footer-link")}</ul></div>`).join("");
  return `<footer class="site-footer"><div class="container">
<div class="site-footer__top"><div class="site-footer__brand">${logoLink(ctx, skin, "logo logo--footer")}<p>${esc(skin.footer.about)}</p></div>
<div class="footer-cols">${columns}<div class="footer-col footer-col--news"><h2 class="footer-col__title">${esc(skin.voice.newsletter.title)}</h2><p>${esc(skin.voice.newsletter.text)}</p>${newsletterForm(ctx, skin)}</div></div></div>
<div class="site-footer__bottom"><p class="fine-print">${esc(skin.voice.footnote)}</p><ul class="footer-legal">${links(ctx, skin.footer.legal, "footer-link")}</ul></div>
</div></footer>`;
}

export function flowFooter(ctx: PageCtx, skin: Skin): Html {
  return `<footer class="site-footer site-footer--flow"><div class="container site-footer__bottom"><p class="fine-print">${esc(skin.voice.footnote)}</p><ul class="footer-legal">${links(ctx, skin.footer.legal, "footer-link")}</ul></div></footer>`;
}

/** The cookie notice: two buttons of one form, shown until the visitor answers. The site keeps the answer in a cookie of its own. */
export function cookieNotice(ctx: PageCtx, skin: Skin): Html {
  if (ctx.consent) return "";
  return `<form class="cookie-notice" method="post" action="${esc(href(ctx.prefix, "/preferences/cookies"))}" data-ui="cookie-notice" aria-label="Cookies">
<input type="hidden" name="next" value="${esc(ctx.path)}"><p>${esc(skin.voice.cookieNotice)} <a href="${esc(href(ctx.prefix, "/help/privacy"))}">Privacy and cookies</a></p>
<div class="cookie-notice__actions"><button class="btn btn--ghost btn--sm" type="submit" name="choice" value="necessary">Only necessary</button><button class="btn btn--light btn--sm" type="submit" name="choice" value="all">Accept all</button></div></form>`;
}
