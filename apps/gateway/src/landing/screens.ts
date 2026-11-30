/**
 * The workspace's apps as the stage shows them: a miniature of each site's front page, drawn in the site's own
 * colours, so a workspace reads as six real sites and an inbox rather than six grey boxes. Each look's colours are
 * the site's skin where the site has one (apps/<site>/src/skin.ts); the sites still being dressed have a look of
 * their own here until their pages land, and any other app gets a quiet generic one from its tile colour.
 */
import { esc } from "./html.js";

type Kind = "stay" | "air" | "tables" | "tickets" | "shop" | "care" | "inbox" | "generic";
export type ScreenLook = { bg: string; surface: string; fg: string; accent: string; accentFg: string; highlight: string; dark: string; kind: Kind };

export const SCREEN_LOOKS: Readonly<Record<string, ScreenLook>> = {
  // apps/stays/src/skin.ts
  stays: { bg: "#F6F1E7", surface: "#FFFCF6", fg: "#1D2A24", accent: "#1F4D3A", accentFg: "#FBF6EC", highlight: "#B5632F", dark: "#173328", kind: "stay" },
  // apps/air/src/skin.ts
  air: { bg: "#F3F5F9", surface: "#FFFFFF", fg: "#0B1B36", accent: "#0F2F6B", accentFg: "#FFFFFF", highlight: "#B4530A", dark: "#0A1A38", kind: "air" },
  // apps/market/src/skin.ts
  market: { bg: "#FFFFFF", surface: "#F4F5F8", fg: "#0E0F12", accent: "#3B5BFD", accentFg: "#FFFFFF", highlight: "#C8321F", dark: "#0E0F12", kind: "shop" },
  // Until their skins land: a wine-and-brass dining room, a night-time box office, a calm clinic.
  tables: { bg: "#FBF6F1", surface: "#FFFFFF", fg: "#2A1416", accent: "#7A1F2B", accentFg: "#FFF6F0", highlight: "#C9A24B", dark: "#3A0F16", kind: "tables" },
  tickets: { bg: "#15111F", surface: "#211A31", fg: "#F4F1FA", accent: "#E0457B", accentFg: "#FFFFFF", highlight: "#F2C14E", dark: "#0B0814", kind: "tickets" },
  care: { bg: "#F3F9F8", surface: "#FFFFFF", fg: "#0F2E2E", accent: "#0F6E6E", accentFg: "#FFFFFF", highlight: "#E07A5F", dark: "#0B4A4A", kind: "care" },
  mail: { bg: "#FAFAF8", surface: "#FFFFFF", fg: "#1A1A1A", accent: "#1A1A1A", accentFg: "#FFFFFF", highlight: "#C8321F", dark: "#1A1A1A", kind: "inbox" },
};

/** The tile colours (style.ts --a0…--a5), for an app with no look of its own. */
const FALLBACK = ["#2a78d6", "#eb6834", "#1baf7a", "#d9950a", "#d9578b", "#6250d6"];

export function lookOf(key: string, i: number): ScreenLook {
  const own = SCREEN_LOOKS[key];
  if (own) return own;
  const accent = FALLBACK[i % FALLBACK.length] as string;
  return { bg: "#F7F7F5", surface: "#FFFFFF", fg: "#1A1A1A", accent, accentFg: "#FFFFFF", highlight: accent, dark: "#1A1A1A", kind: "generic" };
}

const vars = (l: ScreenLook) => `--m-bg:${l.bg};--m-sf:${l.surface};--m-fg:${l.fg};--m-ac:${l.accent};--m-acfg:${l.accentFg};--m-hi:${l.highlight};--m-dk:${l.dark}`;
const n = (count: number, html: string) => Array.from({ length: count }, () => html).join("");

/** The body of a miniature: a front page, then (for the site the browser door clicks through) its results. */
function pageOf(kind: Kind): { home: string; next: string } {
  switch (kind) {
    case "stay":
      return {
        home: `<div class="mp-hero mp-dark"><i class="mp-h1"></i><i class="mp-h2"></i><i class="mp-search" data-part="target"><b></b><b></b><b class="mp-go"></b></i></div><div class="mp-row">${n(3, `<i class="mp-photo"></i>`)}</div>`,
        next: `<div class="mp-bar"><i class="mp-h2"></i></div>${n(3, `<div class="mp-result"><i class="mp-photo"></i><span><i class="mp-l"></i><i class="mp-s"></i></span><i class="mp-price"></i></div>`)}`,
      };
    case "air":
      return { home: `<div class="mp-hero mp-accent"><i class="mp-h1"></i><i class="mp-search"><b></b><b class="mp-arrow"></b><b></b><b class="mp-go"></b></i></div>${n(3, `<div class="mp-fare"><i class="mp-t"></i><i class="mp-line"></i><i class="mp-t"></i><i class="mp-price"></i></div>`)}`, next: "" };
    case "tables":
      return { home: `<div class="mp-band mp-accent"><i class="mp-h1"></i></div>${n(2, `<div class="mp-venue"><i class="mp-photo"></i><span><i class="mp-l"></i><span class="mp-slots">${n(3, "<b></b>")}</span></span></div>`)}`, next: "" };
    case "tickets":
      return { home: `<div class="mp-band"><i class="mp-h1 mp-on-dark"></i></div><div class="mp-posters">${n(4, `<i class="mp-poster"></i>`)}</div>`, next: "" };
    case "shop":
      return { home: `<div class="mp-band mp-plain"><i class="mp-h1"></i><i class="mp-cta"></i></div><div class="mp-products">${n(4, `<span class="mp-product"><i class="mp-photo"></i><i class="mp-s"></i></span>`)}</div>`, next: "" };
    case "care":
      return { home: `<div class="mp-band mp-accent"><i class="mp-h1"></i></div>${n(3, `<div class="mp-slot"><i class="mp-avatar"></i><span><i class="mp-l"></i><i class="mp-s"></i></span><b class="mp-time"></b></div>`)}`, next: "" };
    case "inbox":
      return { home: n(3, `<div class="mp-mail"><i class="mp-dot"></i><span><i class="mp-l"></i><i class="mp-s"></i></span></div>`), next: "" };
    default:
      return { home: `<div class="mp-band mp-accent"><i class="mp-h1"></i></div>${n(3, `<div class="mp-result"><span><i class="mp-l"></i><i class="mp-s"></i></span></div>`)}`, next: "" };
  }
}

/**
 * One app's miniature: a window with its address, its name in its colours, and its page. `views` adds the page the
 * browser door's click leads to, shown by the client in place of the front page.
 */
export function miniScreen(app: { key: string; name: string }, i: number, views = false): string {
  const look = lookOf(app.key, i);
  const page = pageOf(look.kind);
  const second = views && page.next ? `<div class="mp-view mp-next" data-part="view-next">${page.next}</div>` : "";
  return `<div class="mini mini-${look.kind}" style="${vars(look)}">
<div class="mini-chrome"><i></i><i></i><i></i><span>/${esc(app.key)}</span></div>
<div class="mini-nav"><b class="mini-logo"></b><span class="mini-name">${esc(app.name)}</span></div>
<div class="mini-page"><div class="mp-view" data-part="view-home">${page.home}</div>${second}</div>
</div>`;
}
