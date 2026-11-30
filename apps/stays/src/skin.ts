import type { Skin } from "@benchme/site-ui";

/**
 * Larchmere Stays: a marketplace of small hotels, apartments and guesthouses, chosen rather than listed. Warm and
 * editorial: cream paper, a deep green, a copper for the small things, Fraunces set large over DM Sans, corners cut
 * square as on a printed page. Its own stylesheet (public/css/stays.css, classes prefixed ls-) carries what makes it
 * look like itself; everything else is the kit's.
 */
const MARK = `<svg viewBox="0 0 40 40" aria-hidden="true" focusable="false"><circle cx="20" cy="20" r="20" fill="currentColor"/><path d="M20 7.500 26.200 16h-3.400l5.700 7.500h-6.200V31h-4.600v-7.500h-6.200l5.700-7.500h-3.400L20 7.500Z" fill="var(--logo-cut, #F6F1E7)"/></svg>`;

export const staysSkin: Skin = {
  id: "stays",
  brand: {
    name: "Larchmere Stays",
    tagline: "Small hotels, apartments and guesthouses in six cities, chosen by people who have stayed in them.",
    logo: `<span class="ls-logo">${MARK}<span class="ls-logo__word">Larchmere<span class="ls-logo__sub">Stays</span></span></span>`,
    favicon: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle cx="20" cy="20" r="20" fill="#1F4D3A"/><path d="M20 7.500 26.200 16h-3.400l5.700 7.500h-6.200V31h-4.600v-7.500h-6.200l5.700-7.500h-3.400L20 7.500Z" fill="#F6F1E7"/></svg>`,
  },
  palette: {
    bg: "#F6F1E7",
    surface: "#FFFCF6",
    surfaceAlt: "#EDE5D4",
    fg: "#1D2A24",
    muted: "#5C675F",
    border: "#DDD2BD",
    accent: "#1F4D3A",
    accentFg: "#FBF6EC",
    highlight: "#B5632F",
    dark: "#173328",
    darkFg: "#F3EDDF",
  },
  radius: "3px",
  type: { display: "fraunces", body: "dm-sans" },
  stylesheets: ["css/stays.css"],
  voice: {
    announcement: "Members save up to 12% at participating stays. Taxes and fees are shown before you pay.",
    cookieNotice: "We use cookies to keep you signed in and remember your search. With your say-so, also to see which pages are useful.",
    footnote: "© 2027 Larchmere Stays Ltd. Prices are in US dollars and include VAT.",
    newsletter: { title: "Letters from the road", text: "One email a month: a city, three places to stay in it, nothing else.", button: "Subscribe" },
  },
  nav: [
    { label: "Destinations", href: "/destinations" },
    { label: "All stays", href: "/search" },
    { label: "Offers", href: "/offers" },
    { label: "Member rates", href: "/help/member-rates" },
  ],
  utility: [
    { label: "Help", href: "/help" },
    { label: "Cancellation", href: "/help/cancellation" },
    { label: "USD $", href: "/help/taxes-and-fees" },
  ],
  account: {
    label: "Trips",
    href: "/bookings",
    icon: "suitcase",
    links: [
      { label: "Your trips", href: "/bookings" },
      { label: "Profile", href: "/account" },
      { label: "Payment methods", href: "/account/payment-methods" },
    ],
  },
  footer: {
    about: "We list a few places in each city and stay in every one of them first. No sponsored results, no fees added at the end.",
    columns: [
      { title: "Stay", links: [{ label: "Destinations", href: "/destinations" }, { label: "All stays", href: "/search" }, { label: "Offers and codes", href: "/offers" }, { label: "Member rates", href: "/help/member-rates" }] },
      { title: "Your booking", links: [{ label: "Your trips", href: "/bookings" }, { label: "Changing a booking", href: "/help/changes" }, { label: "Cancellation", href: "/help/cancellation" }, { label: "Payments", href: "/help/payments" }] },
      { title: "Good to know", links: [{ label: "Taxes and fees", href: "/help/taxes-and-fees" }, { label: "Children and pets", href: "/help/children-and-pets" }, { label: "Accessibility", href: "/help/accessibility" }, { label: "Help centre", href: "/help" }] },
    ],
    legal: [
      { label: "Terms", href: "/help/terms" },
      { label: "Privacy and cookies", href: "/help/privacy" },
    ],
  },
};
