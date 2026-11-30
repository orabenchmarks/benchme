import { accountMenu, esc, href, icon, logoLink, mobileMenu, siteFooter, type Html, type PageCtx, type Skin } from "@benchme/site-ui";
import { SITE } from "./site.js";

/**
 * Calvenor Health: a health group's patient site. Calm and clear: white paper, a deep teal, one soft apricot for
 * the small warm things, Plus Jakarta Sans throughout at a generous size, corners rounded like a well-made app,
 * buttons as pills. Its own stylesheet (public/css/care.css, classes prefixed cv-) carries what makes it look like
 * itself; everything else is the kit's.
 */
const CROSS = "M20 8.500a4 4 0 0 1 4 4V16h3.500a4 4 0 0 1 0 8H24v3.500a4 4 0 0 1-8 0V24h-3.500a4 4 0 0 1 0-8H16v-3.500a4 4 0 0 1 4-4Z";
const MARK = `<svg viewBox="0 0 40 40" aria-hidden="true" focusable="false"><rect width="40" height="40" rx="12" fill="currentColor"/><path d="${CROSS}" fill="var(--logo-cut, #fff)"/><circle cx="20" cy="20" r="3.400" fill="#F2A277"/></svg>`;

/** The header: the kit's parts, with the way in to booking where a shop would have its basket. */
function header(ctx: PageCtx, skin: Skin): Html {
  const next = ctx.path && ctx.path !== "/" ? `?next=${encodeURIComponent(ctx.path)}` : "";
  const links = skin.nav.map((l) => `<li><a class="site-nav__link" href="${esc(href(ctx.prefix, l.href))}">${esc(l.label)}</a></li>`).join("");
  const corner = ctx.user
    ? accountMenu(ctx, skin)
    : `<a class="header-link" href="${esc(href(ctx.prefix, `/login${next}`))}">${icon("user")}<span>Sign in</span></a><a class="btn btn--primary btn--sm cv-header-cta" href="${esc(href(ctx.prefix, "/find"))}">Book a visit</a>`;
  return `<header class="site-header"><div class="container site-header__bar">${mobileMenu(ctx, skin)}${logoLink(ctx, skin)}
<nav class="site-nav" aria-label="Main"><ul>${links}</ul></nav>
<div class="header-actions">${corner}</div></div></header>`;
}

/** The footer: the line every page of a health site carries, then the kit's footer. */
function footer(ctx: PageCtx, skin: Skin): Html {
  return `<aside class="cv-emergency" aria-label="Emergencies"><div class="container cv-emergency__inner">${icon("alert")}<p><strong>If this is an emergency, call your local emergency number.</strong> This site is for appointments, costs and refills. It cannot help in an emergency.</p></div></aside>${siteFooter(ctx, skin)}`;
}

export const careSkin: Skin = {
  id: "care",
  brand: {
    name: SITE,
    tagline: "Find a clinician, see what a visit costs, book in person or by video, and ask for a refill, in six cities.",
    logo: `<span class="cv-logo">${MARK}<span class="cv-logo__word">Calvenor<span class="cv-logo__sub">Health</span></span></span>`,
    favicon: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" rx="12" fill="#0E5A57"/><path d="${CROSS}" fill="#fff"/><circle cx="20" cy="20" r="3.400" fill="#F2A277"/></svg>`,
  },
  palette: {
    bg: "#FFFFFF",
    surface: "#FFFFFF",
    surfaceAlt: "#F1F7F6",
    fg: "#11302F",
    muted: "#536B6A",
    border: "#D6E4E2",
    accent: "#0E5A57",
    accentFg: "#FFFFFF",
    highlight: "#B4532A",
    dark: "#0A3B3A",
    darkFg: "#EAF4F2",
  },
  radius: "14px",
  type: { display: "plus-jakarta-sans", body: "plus-jakarta-sans" },
  stylesheets: ["css/care.css"],
  voice: {
    announcement: "Video visits are open in all six cities. You see what a visit costs before you book.",
    cookieNotice: "We use cookies to keep you signed in and to remember your search. With your say-so, also to learn which pages are useful.",
    footnote: `© 2027 ${SITE} Group. Prices are in US dollars.`,
    newsletter: { title: "Clinic news", text: "New clinicians, new opening hours and flu-season clinics, a few times a year.", button: "Sign up" },
  },
  nav: [
    { label: "Find care", href: "/find" },
    { label: "Video visits", href: "/find?visitType=video" },
    { label: "Clinics", href: "/clinics" },
    { label: "Insurance and costs", href: "/insurance" },
    { label: "Help", href: "/help" },
  ],
  utility: [
    { label: "Cancelling or moving a visit", href: "/help/cancellations" },
    { label: "Refills", href: "/help/prescriptions-and-refills" },
    { label: "Help centre", href: "/help" },
  ],
  account: {
    label: "Appointments",
    href: "/appointments",
    icon: "calendar",
    links: [
      { label: "Appointments", href: "/appointments" },
      { label: "Prescriptions", href: "/prescriptions" },
      { label: "Coverage", href: "/coverage" },
      { label: "Family", href: "/family" },
      { label: "Profile", href: "/account" },
      { label: "Payment methods", href: "/account/payment-methods" },
    ],
  },
  footer: {
    about: `${SITE} books appointments, estimates what they cost and takes refill requests. It gives no medical advice.`,
    columns: [
      { title: "Care", links: [{ label: "Find a clinician", href: "/find" }, { label: "Video visits", href: "/help/video-visits" }, { label: "Our clinics", href: "/clinics" }, { label: "Pharmacies", href: "/pharmacies" }] },
      { title: "Your account", links: [{ label: "Appointments", href: "/appointments" }, { label: "Prescriptions and refills", href: "/prescriptions" }, { label: "Coverage and referrals", href: "/coverage" }, { label: "Family", href: "/family" }] },
      { title: "Good to know", links: [{ label: "Insurance and costs", href: "/insurance" }, { label: "Cancelling an appointment", href: "/help/cancellations" }, { label: "Your first visit", href: "/help/new-patients" }, { label: "Help centre", href: "/help" }] },
    ],
    legal: [
      { label: "Terms", href: "/help/terms" },
      { label: "Privacy and cookies", href: "/help/privacy" },
      { label: "Accessibility", href: "/help/accessibility" },
    ],
  },
  header,
  footerHtml: footer,
};
