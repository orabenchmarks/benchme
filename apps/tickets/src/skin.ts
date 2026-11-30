import { accountMenu, esc, href, icon, logoLink, mobileMenu, type PageCtx, type Skin } from "@benchme/site-ui";
import { SITE_NAME } from "./site.js";

/**
 * Orrowen: cinemas and live events in six cities. A night out, not a form: near-black like a dark auditorium, one
 * vermilion for what is pressed, a marquee gold for the small things that should be seen, Anton set large and in
 * capitals over Inter, Oswald for the labels a box office prints. Its own stylesheet (public/css/tickets.css, classes
 * prefixed tk-) carries what makes it look like itself; the posters' own lettering is in public/css/posters.css.
 *
 * The kit's tokens carry the palette; the typefaces are the app's own (public/fonts, SIL Open Font License): the
 * skin names Inter for both of the kit's slots and the stylesheet sets the display face over it.
 */
const STUB = "M4 9a3 3 0 0 1 3-3h26a3 3 0 0 1 3 3v6.5a4.5 4.5 0 0 0 0 9V31a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3v-6.5a4.5 4.5 0 0 0 0-9V9Z";
const MARK = `<svg class="tk-logo__mark" viewBox="0 0 40 40" aria-hidden="true" focusable="false"><path d="${STUB}" fill="currentColor"/><circle cx="20" cy="20" r="7.2" fill="none" stroke="var(--logo-cut, #0B0B10)" stroke-width="3.4"/><path d="M28.5 10v3M28.5 17.5v5M28.5 27v3" stroke="var(--logo-cut, #0B0B10)" stroke-width="1.6" stroke-linecap="round"/></svg>`;

const nav = [
  { label: "What's on", href: "/whats-on" },
  { label: "Films", href: "/whats-on?kind=film" },
  { label: "Live", href: "/whats-on?kind=live" },
  { label: "Cinemas & venues", href: "/venues" },
  { label: "Reel Club", href: "/reel-club" },
] as const;

/** The header: the mark, the main links, a search of everything on, and the account. A skin's own, from the kit's parts. */
function header(ctx: PageCtx, skin: Skin): string {
  const links = skin.nav.map((l) => `<li><a class="site-nav__link" href="${esc(href(ctx.prefix, l.href))}">${esc(l.label)}</a></li>`).join("");
  const search = `<form class="tk-search" method="get" action="${esc(href(ctx.prefix, "/whats-on"))}" role="search" aria-label="Search what's on"><label class="visually-hidden" for="tk-search-q">Search films, shows and people</label>${icon("search", "icon icon--sm")}<input id="tk-search-q" name="query" type="search" placeholder="Films, shows, people" autocomplete="off"></form>`;
  return `<header class="site-header tk-header"><div class="container site-header__bar">${mobileMenu(ctx, skin)}${logoLink(ctx, skin)}
<nav class="site-nav" aria-label="Main"><ul>${links}</ul></nav>${search}
<div class="header-actions">${accountMenu(ctx, skin)}</div></div></header>`;
}

export const ticketsSkin: Skin = {
  id: "tickets",
  brand: {
    name: SITE_NAME,
    tagline: "Films, concerts, theatre and comedy in six cities. Choose your seats, pay what you see.",
    logo: `<span class="tk-logo">${MARK}<span class="tk-logo__word">Orrowen</span></span>`,
    favicon: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" rx="8" fill="#0B0B10"/><path d="${STUB}" fill="#FF4D2E"/><circle cx="20" cy="20" r="7.2" fill="none" stroke="#0B0B10" stroke-width="3.4"/></svg>`,
  },
  palette: {
    bg: "#0B0B10",
    surface: "#15151D",
    surfaceAlt: "#101016",
    fg: "#F5F2EA",
    muted: "#A39F97",
    border: "#2A2933",
    accent: "#E8402A",
    accentFg: "#FFFFFF",
    highlight: "#FFC857",
    dark: "#060609",
    darkFg: "#EFEAE0",
  },
  radius: "6px",
  type: { display: "inter", body: "inter" },
  stylesheets: ["css/tickets.css", "css/posters.css"],
  voice: {
    announcement: "Reel Club members pay no booking fees and get two free exchanges every month.",
    cookieNotice: "We use cookies to keep you signed in and to hold your seats while you pay. With your say-so, also to learn which pages help.",
    footnote: "© 2027 Orrowen Cinemas & Live Ltd. Prices are in US dollars and include tax.",
    newsletter: { title: "The Friday reel", text: "What opens this week, the nights worth booking early, nothing else. Every Friday.", button: "Sign up" },
  },
  nav,
  utility: [
    { label: "Help", href: "/help" },
    { label: "Refunds & exchanges", href: "/help/refunds-and-exchanges" },
    { label: "Accessibility", href: "/help/accessibility" },
  ],
  account: {
    label: "My tickets",
    href: "/account/orders",
    icon: "ticket",
    links: [
      { label: "My tickets", href: "/account/orders" },
      { label: "Reel Club", href: "/account/membership" },
      { label: "Account", href: "/account" },
      { label: "Payment methods", href: "/account/payment-methods" },
    ],
  },
  footer: {
    about: "Twelve cinemas and nine live venues across six cities. Every seat on the map is a real seat, and the price you see is the price you pay.",
    columns: [
      { title: "What's on", links: [{ label: "Films", href: "/whats-on?kind=film" }, { label: "Concerts", href: "/whats-on?kind=concert" }, { label: "Theatre", href: "/whats-on?kind=theatre" }, { label: "Comedy", href: "/whats-on?kind=comedy" }, { label: "Family", href: "/whats-on?kind=family" }] },
      { title: "Your tickets", links: [{ label: "My tickets", href: "/account/orders" }, { label: "Refunds and exchanges", href: "/help/refunds-and-exchanges" }, { label: "Cancelled and moved events", href: "/help/cancelled-and-moved-events" }, { label: "Prices and fees", href: "/help/prices-and-booking-fees" }] },
      { title: "Visiting", links: [{ label: "Cinemas and venues", href: "/venues" }, { label: "Accessibility", href: "/help/accessibility" }, { label: "Age ratings", href: "/help/age-ratings" }, { label: "Help centre", href: "/help" }] },
    ],
    legal: [
      { label: "Terms of sale", href: "/help/terms" },
      { label: "Privacy and cookies", href: "/help/privacy" },
    ],
  },
  header,
};
