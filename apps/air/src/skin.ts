import type { Skin } from "@benchme/site-ui";

/**
 * Tallowmere Air: an airline between six cities. Crisp and confident: a deep navy that carries the header and the
 * hero, one warm amber for the thing to press and the thing to notice, Outfit set large with its round numerals for
 * times and prices, Inter for everything read. Corners are cut at 8px, tighter than an app and softer than print.
 * Its own stylesheets (public/css/air*.css, classes prefixed tm-) carry what makes it look like itself; everything
 * else is the kit's.
 */
const FIN = (cut: string, sun: string) =>
  `<path d="M3 27 20.500 7H35L17.500 27H3Z" fill="${sun}"/><path d="M15.500 34 24 24.500h11.500L27 34H15.500Z" fill="${cut}"/>`;
const MARK = `<svg viewBox="0 0 40 40" aria-hidden="true" focusable="false">${FIN("currentColor", "var(--tm-sun, #FFB128)")}</svg>`;

export const SITE_NAME = "Tallowmere Air";

export const airSkin: Skin = {
  id: "air",
  brand: {
    name: SITE_NAME,
    tagline: "Flights between Velmora, Ostrand, Quillhaven, Brenmoor, Tessalind and Karrow, several times a day.",
    logo: `<span class="tm-logo">${MARK}<span class="tm-logo__word">Tallowmere<span class="tm-logo__sub">Air</span></span></span>`,
    favicon: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" rx="9" fill="#0A1A38"/>${FIN("#FFFFFF", "#FFB128")}</svg>`,
  },
  palette: {
    bg: "#F3F5F9",
    surface: "#FFFFFF",
    surfaceAlt: "#E7ECF5",
    fg: "#0B1B36",
    muted: "#55627A",
    border: "#D5DCE8",
    accent: "#0F2F6B",
    accentFg: "#FFFFFF",
    highlight: "#B4530A",
    dark: "#0A1A38",
    darkFg: "#EEF2FA",
  },
  radius: "8px",
  type: { display: "outfit", body: "inter", mono: "jetbrains-mono" },
  stylesheets: ["css/air.css", "css/air-book.css", "css/air-trips.css", "css/air-info.css"],
  voice: {
    announcement: "Change of plans? Every fare can be cancelled free for 24 hours after you book.",
    cookieNotice: "We use cookies to keep you signed in and to hold your search while you book. With your say-so, also to see which pages are useful.",
    footnote: "© 2027 Tallowmere Air Ltd. Fares are in US dollars. Times are local and the same in all six cities.",
    newsletter: { title: "Fare alerts", text: "The week's lowest fares on our eight routes, every Monday. Nothing else.", button: "Sign up" },
  },
  nav: [
    { label: "Book", href: "/" },
    { label: "Destinations", href: "/destinations" },
    { label: "Fares", href: "/fares" },
    { label: "Flight status", href: "/status" },
    { label: "Tailwind", href: "/tailwind" },
    { label: "Help", href: "/help" },
  ],
  utility: [
    { label: "Manage a trip", href: "/trips" },
    { label: "Baggage", href: "/help/baggage" },
    { label: "Changes and refunds", href: "/help/changes-and-refunds" },
  ],
  account: {
    label: "My trips",
    href: "/trips",
    icon: "ticket",
    links: [
      { label: "My trips", href: "/trips" },
      { label: "Tailwind and credit", href: "/account" },
      { label: "Payment methods", href: "/account/payment-methods" },
    ],
  },
  footer: {
    about: "An airline of eight routes and one hub. We publish every fee before you pay it, and every rule on a page you can read.",
    columns: [
      { title: "Fly", links: [{ label: "Book a flight", href: "/" }, { label: "Destinations", href: "/destinations" }, { label: "Fares compared", href: "/fares" }, { label: "Flight status", href: "/status" }] },
      { title: "Your trip", links: [{ label: "My trips", href: "/trips" }, { label: "Changes and refunds", href: "/help/changes-and-refunds" }, { label: "If we cancel or delay", href: "/help/disruptions" }, { label: "Baggage", href: "/help/baggage" }] },
      { title: "Good to know", links: [{ label: "Seats", href: "/help/seats" }, { label: "Children and infants", href: "/help/children-and-infants" }, { label: "Tallowmere Tailwind", href: "/tailwind" }, { label: "Help centre", href: "/help" }] },
    ],
    legal: [
      { label: "Conditions of carriage", href: "/help/terms" },
      { label: "Privacy and cookies", href: "/help/privacy" },
    ],
  },
};
