import { accountMenu, esc, href, icon, logoLink, mobileMenu, type Html, type PageCtx, type Skin } from "@benchme/site-ui";

/**
 * Thistlecombe Tables: a guide to sixty restaurants in six cities, and the place to book them. Editorial and warm:
 * a paper cream, an oxblood for what matters, brass for the small things, Playfair Display set large over Manrope.
 * Its header is its own (a search box and a row of the six cities, as a city guide is read), built from the kit's
 * parts; its stylesheet (public/css/tables.css, classes prefixed tt-) carries what makes it look like itself.
 */
const MARK = `<svg class="tt-mark" viewBox="0 0 40 40" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 16V4.5M20 16l-4.2-10.6M20 16l4.2-10.6M20 16 11.6 7.8M20 16l8.4-8.2M20 27.5V37.5"/></g><g fill="currentColor"><path d="M12.6 16.4h14.8c.7 0 1.2.7 1 1.4-1.4 4.4-4.3 8.2-8.4 9.9-4.1-1.7-7-5.5-8.4-9.9-.2-.7.3-1.4 1-1.4Z"/><path d="M20 34c-2.900-.4-5.300-2.100-6.400-5 2.900.2 5.300 1.900 6.400 5ZM20 34c2.900-.4 5.300-2.100 6.400-5-2.900.2-5.300 1.900-6.400 5Z"/></g><path d="m15 18.600 5 4.600 5-4.600M17.200 18.400l2.800 2.600 2.800-2.600" fill="none" stroke="var(--logo-cut, #FBF7F1)" stroke-width="1" stroke-linecap="round"/></svg>`;

const FAVICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" rx="9" fill="#7B1E2E"/><g fill="none" stroke="#FBF1E4" stroke-width="2.2" stroke-linecap="round"><path d="M20 16V5.500M20 16l-4-10M20 16l4-10M20 16l-8-7.800M20 16l8-7.800M20 27.500V35"/></g><path d="M12.600 16.400h14.800c.7 0 1.200.7 1 1.400-1.400 4.400-4.300 8.200-8.400 9.900-4.100-1.700-7-5.500-8.400-9.900-.2-.7.3-1.400 1-1.400Z" fill="#FBF1E4"/></svg>`;

const CITIES = ["Velmora", "Ostrand", "Quillhaven", "Brenmoor", "Tessalind", "Karrow"] as const;

/** The header: the logo, a search box, who is signed in; under them the six cities and the guide's collections. */
function header(ctx: PageCtx, skin: Skin): Html {
  const nav = skin.nav.map((l) => `<li><a class="tt-citynav__link" href="${esc(href(ctx.prefix, l.href))}">${esc(l.label)}</a></li>`).join("");
  return `<header class="site-header tt-header"><div class="container site-header__bar tt-header__bar">${mobileMenu(ctx, skin)}${logoLink(ctx, skin)}
<form class="tt-header__search" method="get" action="${esc(href(ctx.prefix, "/restaurants"))}" role="search" aria-label="Search restaurants"><label class="visually-hidden" for="tt-header-q">Search restaurants</label>${icon("search", "icon icon--sm")}<input id="tt-header-q" type="search" name="q" placeholder="A restaurant, a cuisine, a neighbourhood" autocomplete="off"><button class="btn btn--primary btn--sm" type="submit">Search</button></form>
<div class="header-actions">${accountMenu(ctx, skin)}</div></div></header>
<nav class="tt-citynav" aria-label="Cities and collections"><div class="container"><ul>${nav}</ul></div></nav>`;
}

export const tablesSkin: Skin = {
  id: "tables",
  brand: {
    name: "Thistlecombe Tables",
    tagline: "A guide to the restaurants of six cities, and a table at any of them, booked in a minute.",
    logo: `<span class="tt-logo">${MARK}<span class="tt-logo__word">Thistlecombe <em>Tables</em></span></span>`,
    favicon: FAVICON,
  },
  palette: {
    bg: "#FBF7F1",
    surface: "#FFFDF9",
    surfaceAlt: "#F3EADF",
    fg: "#26181A",
    muted: "#6C5F5C",
    border: "#E6DACB",
    accent: "#7B1E2E",
    accentFg: "#FFF7EE",
    highlight: "#8E5F12",
    dark: "#241214",
    darkFg: "#F5EBDD",
  },
  radius: "4px",
  type: { display: "playfair-display", body: "manrope" },
  stylesheets: ["css/tables.css"],
  voice: {
    announcement: "Booking is free. Whatever a restaurant asks up front, a deposit or a set menu, is shown before you pay.",
    cookieNotice: "We use cookies to keep you signed in and to remember your last search. With your say-so, also to learn which pages are useful.",
    footnote: "© 2027 Thistlecombe Tables Ltd. Prices are in US dollars. Restaurants set their own menus, deposits and terms.",
    newsletter: { title: "The Thistlecombe letter", text: "One email a month: a city, the tables worth booking in it, and what is new on the menus.", button: "Subscribe" },
  },
  nav: [
    ...CITIES.map((city) => ({ label: city, href: `/restaurants?city=${city}` })),
    { label: "Tasting menus", href: "/collections/tasting-menus" },
    { label: "Terraces", href: "/collections/terraces" },
    { label: "Private dining", href: "/help/large-parties" },
  ],
  utility: [
    { label: "Help", href: "/help" },
    { label: "Deposits", href: "/help/deposits" },
    { label: "Cancelling", href: "/help/cancellations-and-changes" },
  ],
  account: {
    label: "Reservations",
    href: "/reservations",
    icon: "calendar",
    links: [
      { label: "Your reservations", href: "/reservations" },
      { label: "Waitlists and requests", href: "/reservations/waitlist" },
      { label: "Profile", href: "/account" },
      { label: "Payment methods", href: "/account/payment-methods" },
    ],
  },
  footer: {
    about: "We book tables at sixty restaurants we would send a friend to, across six cities. No booking fee, no sponsored places at the top of a list.",
    columns: [
      { title: "Find a table", links: [{ label: "All restaurants", href: "/restaurants" }, { label: "Open tonight", href: "/collections/open-tonight" }, { label: "Tasting menus", href: "/collections/tasting-menus" }, { label: "Good for groups", href: "/collections/groups" }, { label: "Terraces", href: "/collections/terraces" }] },
      { title: "Your booking", links: [{ label: "Your reservations", href: "/reservations" }, { label: "Cancelling and changing", href: "/help/cancellations-and-changes" }, { label: "Deposits", href: "/help/deposits" }, { label: "Payments", href: "/help/payments" }, { label: "The waitlist", href: "/help/waitlist" }] },
      { title: "Good to know", links: [{ label: "How booking works", href: "/help/booking" }, { label: "Set and tasting menus", href: "/help/set-menus" }, { label: "Children", href: "/help/children" }, { label: "Larger parties", href: "/help/large-parties" }, { label: "Help centre", href: "/help" }] },
    ],
    legal: [
      { label: "Terms", href: "/help/terms" },
      { label: "Privacy and cookies", href: "/help/privacy" },
    ],
  },
  header,
};
