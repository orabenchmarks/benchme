import { attrs, cx, esc, type Html } from "../html.js";
import { icon } from "../icons.js";
import type { NavLink } from "../skin.js";

/** The page shapes that are neither a listing nor a flow: account pages, policy pages, the sign-in card, what was not found; and the two overlays. */

/** An account page: the account's sections down the side, the page beside them. `main` is markup. */
export function accountLayout(o: { title: string; intro?: string; nav: readonly (NavLink & { icon?: string })[]; current: string; main: Html; aside?: Html }): Html {
  const items = o.nav
    .map((n) => `<li><a${attrs({ class: "side-nav__link", href: n.href, "aria-current": n.href === o.current ? "page" : undefined })}>${n.icon ? icon(n.icon, "icon icon--sm") : ""}<span>${esc(n.label)}</span></a></li>`)
    .join("");
  return `<div class="container account"><nav class="side-nav" aria-label="Account"><ul>${items}</ul></nav>
<div class="account__main"><header class="account__head"><div><h1 class="account__title">${esc(o.title)}</h1>${o.intro ? `<p class="account__intro">${esc(o.intro)}</p>` : ""}</div>${o.aside ?? ""}</header>${o.main}</div></div>`;
}

/** A help or policy page: the other pages down the side, the text beside them. `body` is markup: headings, paragraphs, lists, tables. */
export function articleLayout(o: { eyebrow?: string; title: string; intro?: string; nav: readonly NavLink[]; current: string; body: Html; navLabel?: string }): Html {
  const items = o.nav.map((n) => `<li><a${attrs({ class: "side-nav__link", href: n.href, "aria-current": n.href === o.current ? "page" : undefined })}>${esc(n.label)}</a></li>`).join("");
  return `<div class="container article"><nav class="side-nav" aria-label="${esc(o.navLabel ?? "Help")}"><ul>${items}</ul></nav>
<article class="article__main">${o.eyebrow ? `<p class="eyebrow">${esc(o.eyebrow)}</p>` : ""}<h1 class="article__title">${esc(o.title)}</h1>${o.intro ? `<p class="article__intro">${esc(o.intro)}</p>` : ""}<div class="prose">${o.body}</div></article></div>`;
}

/** A card in the middle of the page, with something beside it on a wide screen: sign in, sign up, verify. `body`, `footer` and `aside` are markup. */
export function authCard(o: { title: string; intro?: string; body: Html; footer?: Html; aside?: Html; error?: string | undefined; notice?: string | undefined }): Html {
  return `<div class="${cx("container auth", o.aside && "auth--split")}"><section class="auth__card"><h1 class="auth__title">${esc(o.title)}</h1>${o.intro ? `<p class="auth__intro">${esc(o.intro)}</p>` : ""}${
    o.error ? `<p class="notice notice--error auth__notice" role="alert">${icon("alert")}<span class="notice__body">${esc(o.error)}</span></p>` : ""
  }${o.notice ? `<p class="notice notice--ok auth__notice" role="status">${icon("check")}<span class="notice__body">${esc(o.notice)}</span></p>` : ""}${o.body}${o.footer ? `<div class="auth__footer">${o.footer}</div>` : ""}</section>${o.aside ? `<aside class="auth__aside">${o.aside}</aside>` : ""}</div>`;
}

/** What a page that is not there says: what happened, and where to go. `actions` is markup. */
export function notFound(o: { title: string; text: string; actions: Html; code?: string }): Html {
  return `<div class="container not-found"><p class="eyebrow">${esc(o.code ?? "404")}</p><h1 class="not-found__title">${esc(o.title)}</h1><p class="not-found__text">${esc(o.text)}</p><div class="not-found__actions">${o.actions}</div></div>`;
}

/**
 * A dialog that is in the page and hidden until something opens it (`data-open="<id>"`); the kit's script opens and
 * closes it and keeps the keyboard inside it. With scripts off it stays hidden, so nothing a visitor needs may live
 * only in one. `body` is markup.
 */
export function modal(o: { id: string; title: string; body: Html; size?: "sm" | "md" | "lg" }): Html {
  return `<div class="overlay overlay--modal" id="${esc(o.id)}" data-ui="overlay" hidden><div class="overlay__backdrop" data-close></div><div class="overlay__panel overlay__panel--${o.size ?? "md"}" role="dialog" aria-modal="true" aria-labelledby="${esc(o.id)}-title" tabindex="-1">
<header class="overlay__head"><h2 class="overlay__title" id="${esc(o.id)}-title">${esc(o.title)}</h2><button class="icon-btn" type="button" data-close aria-label="Close">${icon("close")}</button></header><div class="overlay__body">${o.body}</div></div></div>`;
}

/** The same, sliding in from the side: filters on a phone, a basket. */
export function drawer(o: { id: string; title: string; body: Html; side?: "left" | "right" }): Html {
  return `<div class="overlay overlay--drawer overlay--${o.side ?? "right"}" id="${esc(o.id)}" data-ui="overlay" hidden><div class="overlay__backdrop" data-close></div><div class="overlay__panel" role="dialog" aria-modal="true" aria-labelledby="${esc(o.id)}-title" tabindex="-1">
<header class="overlay__head"><h2 class="overlay__title" id="${esc(o.id)}-title">${esc(o.title)}</h2><button class="icon-btn" type="button" data-close aria-label="Close">${icon("close")}</button></header><div class="overlay__body">${o.body}</div></div></div>`;
}

/** A message for the kit's script to show as a toast once the page has loaded; with scripts off it is a line of the page. */
export function toast(o: { message: string; tone?: "ok" | "error" | "info" }): Html {
  return `<p class="toast-source" data-ui="toast" data-tone="${o.tone ?? "ok"}">${esc(o.message)}</p>`;
}
