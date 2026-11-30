import { fontStack, type FontId } from "./fonts.js";
import type { Html } from "./html.js";

/**
 * A skin is what makes a site look like one business and no other: a name and a mark, a palette, a pairing of
 * typefaces, a voice, the links of its header and footer, and one stylesheet of its own loaded after the kit's.
 *
 * The kit's CSS reads nothing but design tokens (custom properties), so a skin is a set of token values plus a few
 * rules in its own stylesheet, never a copy of the kit's CSS. Where two sites must differ in STRUCTURE (a header
 * with the search in it, a footer with a map), a skin overrides that one part (`header`, `footer`), and gets the
 * kit's own building blocks to make it from.
 */
export interface Palette {
  /** The page. */
  bg: string;
  /** Cards, the header, form fields: what sits on the page. */
  surface: string;
  /** A quieter band of the page, between the two. */
  surfaceAlt: string;
  /** Text. */
  fg: string;
  /** Secondary text. */
  muted: string;
  border: string;
  /** The brand colour: primary buttons, links that matter, the selected state. */
  accent: string;
  accentFg: string;
  /** A second colour for small things that should be seen: a rating, a badge, a price. */
  highlight: string;
  /** The dark band (announcement bar, footer) and the text on it. */
  dark: string;
  darkFg: string;
}

export interface NavLink {
  label: string;
  /** A path of the site ("/search?city=Ostrand"); the layout puts the workspace prefix in front. */
  href: string;
}

export interface FooterColumn {
  title: string;
  links: readonly NavLink[];
}

/** Who is signed in, as the header greets them. */
export interface PageUser {
  email: string;
  name: string;
}

/** What every page is rendered from, built once per request by the site (`pageContext`). */
export interface PageCtx {
  /** "/w/<workspace>/<site>": every link, form action and asset URL starts with it. */
  prefix: string;
  /** This page's own path and query below the prefix ("/search?city=Ostrand"): where a sign-in comes back to. */
  path: string;
  user: PageUser | null;
  /** Whether the visitor has answered the cookie notice: it is shown until they have. */
  consent: boolean;
  /** The WebMCP bridge for a page of `kind`: exactly the tools that fit it. Empty where the workspace has no WebMCP door. */
  bridge(kind: string): Html;
  /** Changes on every boot, so a browser never keeps last deploy's CSS or JS. */
  assetVersion: string;
  /** The world's today ("YYYY-MM-DD"), for scripts that need one (a date picker's first selectable day). Never the wall clock. */
  today: string;
}

export interface Skin {
  /** The site's id: the body carries `skin-<id>`. */
  id: string;
  brand: {
    name: string;
    tagline: string;
    /** The mark and wordmark as inline SVG or HTML, authored with the skin: rendered as it is. */
    logo: Html;
    /** The mark alone, for the favicon: an SVG document. */
    favicon: string;
  };
  palette: Palette;
  /** The corner radius everything is cut with: "2px" reads as a printed page, "14px" as an app. */
  radius: string;
  type: { display: FontId; body: FontId; mono?: FontId };
  /** Files under the app's own public directory, linked after the kit's stylesheet: "css/stays.css". */
  stylesheets: readonly string[];
  voice: {
    /** The bar above the header. */
    announcement: string;
    cookieNotice: string;
    /** The last line of every page: who runs the site, in its own words. */
    footnote: string;
    newsletter: { title: string; text: string; button: string };
  };
  nav: readonly NavLink[];
  /** Small links beside the announcement: help, policies. */
  utility: readonly NavLink[];
  /** The header's link to what the visitor has bought or booked: "Trips", "Orders", "Basket". */
  account: { label: string; href: string; icon: string; links: readonly NavLink[] };
  footer: { about: string; columns: readonly FooterColumn[]; legal: readonly NavLink[] };
  /** Replaces the kit's header for this skin, when its structure differs. */
  header?(ctx: PageCtx, skin: Skin): Html;
  /** Replaces the kit's footer for this skin. */
  footerHtml?(ctx: PageCtx, skin: Skin): Html;
}

const HEX = /^#[0-9a-fA-F]{3,8}$/;
const LENGTH = /^\d+(?:\.\d+)?(?:px|rem|em)$/;

/** The skin's tokens as one `:root{…}` rule. A value that is not a colour or a length is refused: tokens are data, never markup. */
export function tokensCss(skin: Skin): string {
  const color = (name: string, value: string): string => {
    if (!HEX.test(value)) throw new Error(`skin ${skin.id}: ${name} is not a hex colour: ${value}`);
    return value;
  };
  if (!LENGTH.test(skin.radius)) throw new Error(`skin ${skin.id}: radius is not a length: ${skin.radius}`);
  const p = skin.palette;
  const vars: [string, string][] = [
    ["--bg", color("bg", p.bg)],
    ["--surface", color("surface", p.surface)],
    ["--surface-alt", color("surfaceAlt", p.surfaceAlt)],
    ["--fg", color("fg", p.fg)],
    ["--muted", color("muted", p.muted)],
    ["--border", color("border", p.border)],
    ["--accent", color("accent", p.accent)],
    ["--accent-fg", color("accentFg", p.accentFg)],
    ["--highlight", color("highlight", p.highlight)],
    ["--dark", color("dark", p.dark)],
    ["--dark-fg", color("darkFg", p.darkFg)],
    ["--radius", skin.radius],
    ["--font-display", fontStack(skin.type.display)],
    ["--font-body", fontStack(skin.type.body)],
    ["--font-mono", fontStack(skin.type.mono ?? "jetbrains-mono")],
  ];
  return `:root{${vars.map(([k, v]) => `${k}:${v}`).join(";")}}`;
}

/** The fonts a skin's pages declare. */
export const skinFonts = (skin: Skin): FontId[] => [skin.type.display, skin.type.body, ...(skin.type.mono ? [skin.type.mono] : [])];
