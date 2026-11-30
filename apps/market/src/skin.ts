import { esc, href, icon, logoLink, mobileMenu, registerIcons, type Html, type PageCtx, type Skin } from "@benchme/site-ui";

/**
 * Halden Audio: a direct-to-consumer audio brand that sells on measurements. Precise and confident: white and
 * carbon with one electric blue, Space Grotesk set tight over Inter, pills for buttons, products on grey wells. The
 * same store as `apps/shops` shows (its mark, its palette, its copy), on the cuj-v2 kit: the tokens are here, and
 * what makes the pages Halden's is in public/css/market.css (classes prefixed hd-).
 *
 * Its header is its own: the collections beside the logo, a search box, the account and the basket with its count.
 */
registerIcons({
  truck: '<path d="M2.500 6.500h11v9.500h-11zM13.500 9.500h4l3 3.500v3h-7"/><circle cx="7" cy="17.500" r="1.800"/><circle cx="17" cy="17.500" r="1.800"/>',
  return: '<path d="M8.500 5 4 9.500 8.500 14"/><path d="M4 9.500h10.500a5 5 0 0 1 0 10H9"/>',
  box: '<path d="m3.500 7.500 8.500-4 8.500 4v9l-8.500 4-8.500-4v-9Z"/><path d="m3.500 7.500 8.500 4 8.500-4M12 11.500v9"/>',
  headphones: '<path d="M4.500 15.500V12a7.500 7.500 0 0 1 15 0v3.500"/><rect x="3.500" y="14" width="4" height="6" rx="1.500"/><rect x="16.500" y="14" width="4" height="6" rx="1.500"/>',
  gift: '<rect x="3.500" y="9" width="17" height="4" rx="1"/><path d="M5 13v7.500h14V13M12 9v11.500M12 9c-1.500-3.500-6-4-6-1.500S9 9 12 9Zm0 0c1.500-3.500 6-4 6-1.500S15 9 12 9Z"/>',
  wave: '<path d="M2.500 12c2-5 4-5 6 0s4 5 6 0 4-5 7 0"/>',
  battery: '<rect x="2.500" y="8" width="17" height="8.500" rx="2"/><path d="M21.500 11v2.500M6 11v2.500M9.500 11v2.500"/>',
  droplet: '<path d="M12 3.500c3.500 4 5.500 6.800 5.500 9.800a5.500 5.500 0 0 1-11 0c0-3 2-5.800 5.500-9.800Z"/>',
  bluetooth: '<path d="m7 7.500 10 9-5 4v-17l5 4-10 9"/>',
  feather: '<path d="M19.500 4.500c-6 0-11 4-11 10v5M8.500 15h6.500M5 19.500l7-7M19.500 4.500c0 4-1.500 7-4.500 9"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16v4ZM13.500 6.500l4 4"/>',
  trash: '<path d="M4.500 7h15M9.500 7V4.500h5V7M6.500 7l1 13h9l1-13M10 11v5.500M14 11v5.500"/>',
});

/** The mark: an H whose crossbar is one period of a sine wave, on the accent tile. The words take the colour of where they sit. */
const MARK = '<rect width="32" height="32" rx="10" fill="#3B5BFD"/><path d="M10 8.500v15M22 8.500v15" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round"/><path d="M10 16c2-3.400 4-3.400 6 0s4 3.400 6 0" fill="none" stroke="#FFFFFF" stroke-width="2.400" stroke-linecap="round"/>';
const LOGO = `<svg class="hd-logo" viewBox="0 0 190 32" role="img" aria-label="Halden Audio" focusable="false">${MARK}<text x="41" y="22.500" fill="currentColor" font-size="20" font-weight="700" letter-spacing="-0.400">Halden<tspan dx="6" class="hd-logo__sub" font-weight="500">Audio</tspan></text></svg>`;

export const COLLECTION_NAV = [
  { label: "Headphones", href: "/collections/headphones" },
  { label: "Earbuds", href: "/collections/earbuds" },
  { label: "Speakers", href: "/collections/speakers" },
  { label: "Accessories", href: "/collections/accessories" },
  { label: "Bundles", href: "/collections/bundles" },
  { label: "Sale", href: "/collections/all?onSale=1" },
] as const;

export const ACCOUNT_LINKS = [
  { label: "Your orders", href: "/orders" },
  { label: "Returns", href: "/returns" },
  { label: "Account", href: "/account" },
  { label: "Addresses", href: "/account/addresses" },
  { label: "Payment methods", href: "/account/payment-methods" },
  { label: "Gift cards and credit", href: "/account/wallet" },
] as const;

/** A collection's panel under its link in the header: what it is, how many, and a few of its products. */
export interface MenuPanel {
  href: string;
  name: string;
  blurb: string;
  count: number;
  products: readonly { href: string; name: string; meta: string; price: string; image: string }[];
}

/** What the header shows that changes with the visitor and the shelf: the basket's count, and each collection's panel (by its link). */
export interface HeaderState {
  basketCount: number;
  menu?: ReadonlyMap<string, MenuPanel>;
}

/** A collection's panel: opened by hovering or focusing its link on a wide screen; on a phone the menu has the plain links. */
function panel(p: MenuPanel): Html {
  const items = p.products
    .map((x) => `<li><a class="hd-mega__product" href="${esc(x.href)}"><span class="hd-mega__media"><img src="${esc(x.image)}" alt="" loading="lazy" decoding="async"></span><span class="hd-mega__name">${esc(x.name)}</span><span class="hd-mega__meta">${esc(x.meta)}</span><span class="hd-mega__price">${esc(x.price)}</span></a></li>`)
    .join("");
  return `<div class="hd-mega"><div class="container hd-mega__inner"><div class="hd-mega__intro"><p class="hd-mega__title">${esc(p.name)}</p><p class="hd-mega__blurb">${esc(p.blurb)}</p><a class="hd-arrow-link" href="${esc(p.href)}">Shop all ${p.count} ${esc(p.name.toLowerCase())}${icon("arrow-right", "icon icon--sm hd-arrow")}</a></div><ul class="hd-mega__products">${items}</ul></div></div>`;
}

const next = (ctx: PageCtx): string => (ctx.path && ctx.path !== "/" ? `?next=${encodeURIComponent(ctx.path)}` : "");

function account(ctx: PageCtx): Html {
  if (!ctx.user) return `<a class="icon-btn hd-header__account" href="${esc(href(ctx.prefix, `/login${next(ctx)}`))}" aria-label="Sign in">${icon("user")}</a>`;
  const first = ctx.user.name.split(" ")[0] ?? ctx.user.name;
  const links = ACCOUNT_LINKS.map((l) => `<li><a class="account-menu__link" href="${esc(href(ctx.prefix, l.href))}">${esc(l.label)}</a></li>`).join("");
  return `<details class="account-menu"><summary class="header-link hd-header__who" aria-label="Your account, ${esc(first)}">${icon("user")}<span>${esc(first)}</span></summary>
<div class="account-menu__panel"><p class="account-menu__who">${esc(ctx.user.name)}<span>${esc(ctx.user.email)}</span></p><ul>${links}</ul>
<form method="post" action="${esc(href(ctx.prefix, "/logout"))}"><button class="account-menu__link account-menu__out" type="submit">Sign out</button></form></div></details>`;
}

/** Logo left, the collections beside it; search, account and basket on the right (the search is an icon on a narrow screen). */
export function haldenHeader(ctx: PageCtx, skin: Skin, state: HeaderState): Html {
  const nav = skin.nav
    .map((l) => {
      const p = state.menu?.get(l.href);
      return `<li class="hd-nav__item"><a class="site-nav__link hd-nav__link${l.label === "Sale" ? " hd-nav__link--sale" : ""}" href="${esc(href(ctx.prefix, l.href))}">${esc(l.label)}</a>${p ? panel(p) : ""}</li>`;
    })
    .join("");
  const count = state.basketCount;
  return `<header class="site-header hd-header"><div class="container site-header__bar">${mobileMenu(ctx, skin)}${logoLink(ctx, skin)}
<nav class="site-nav hd-nav" aria-label="Collections"><ul>${nav}</ul></nav>
<div class="header-actions hd-header__actions"><form class="hd-search" method="get" action="${esc(href(ctx.prefix, "/search"))}" role="search"><label class="visually-hidden" for="header-search">Search products</label><input id="header-search" class="hd-search__input" type="search" name="query" placeholder="Search products" autocomplete="off"><button class="hd-search__go" type="submit" aria-label="Search">${icon("search", "icon icon--sm")}</button></form>
<a class="icon-btn hd-search-link" href="${esc(href(ctx.prefix, "/search"))}" aria-label="Search">${icon("search")}</a>${account(ctx)}
<a class="icon-btn hd-bag" href="${esc(href(ctx.prefix, "/basket"))}" aria-label="Basket, ${count} ${count === 1 ? "item" : "items"}" data-basket-count="${count}">${icon("bag")}${count > 0 ? `<span class="hd-bag__count" aria-hidden="true">${count > 99 ? "99+" : count}</span>` : ""}</a></div></div></header>`;
}

export const haldenSkin: Skin = {
  id: "market",
  brand: {
    name: "Halden Audio",
    tagline: "Tuned by ear. Proven on the bench.",
    logo: LOGO,
    favicon: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">${MARK}</svg>`,
  },
  palette: {
    bg: "#FFFFFF",
    surface: "#FFFFFF",
    surfaceAlt: "#F4F5F7",
    fg: "#0E0F12",
    muted: "#5A5F6B",
    border: "#E3E5EA",
    accent: "#3B5BFD",
    accentFg: "#FFFFFF",
    highlight: "#C8321F",
    dark: "#0E0F12",
    darkFg: "#FFFFFF",
  },
  radius: "10px",
  type: { display: "space-grotesk", body: "inter" },
  stylesheets: ["css/market.css"],
  voice: {
    announcement: "Free standard shipping on orders of $75 or more · 45-day returns",
    cookieNotice: "We use cookies to keep your basket and checkout working and, if you accept, to understand how the shop is used.",
    footnote: "© 2027 Halden Audio · Velmora. Prices are in US dollars; sales tax is added at checkout.",
    newsletter: { title: "The Halden newsletter", text: "New releases and listening notes from the bench, a couple of times a month.", button: "Sign up" },
  },
  nav: COLLECTION_NAV,
  utility: [
    { label: "Contact", href: "/help/contact" },
    { label: "Shipping", href: "/help/shipping" },
    { label: "Returns", href: "/help/returns" },
  ],
  account: { label: "Basket", href: "/basket", icon: "bag", links: ACCOUNT_LINKS },
  footer: {
    about: "Headphones, earbuds and speakers from a workshop of acoustic engineers. Every unit is measured against one reference curve before it ships.",
    columns: [
      { title: "Shop", links: [...COLLECTION_NAV.slice(0, 5), { label: "Everything", href: "/collections/all" }] },
      { title: "Help", links: [{ label: "Help centre", href: "/help" }, { label: "Shipping and delivery", href: "/help/shipping" }, { label: "Returns and exchanges", href: "/help/returns" }, { label: "Warranty", href: "/help/warranty" }, { label: "Your order", href: "/help/orders" }, { label: "Contact us", href: "/help/contact" }] },
      { title: "Good to know", links: [{ label: "Promo codes and offers", href: "/help/promotions" }, { label: "Gift cards and store credit", href: "/help/gift-cards" }, { label: "Payments", href: "/help/payments" }, { label: "What fits what", href: "/help/compatibility" }, { label: "Stock and back-orders", href: "/help/stock" }, { label: "Price matching", href: "/help/price-match" }, { label: "How we tune", href: "/help/about" }] },
    ],
    legal: [
      { label: "Terms of sale", href: "/help/terms" },
      { label: "Privacy and cookies", href: "/help/privacy" },
    ],
  },
};
