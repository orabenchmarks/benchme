import { announcementBar, cookieNotice, flowFooter, flowHeader, siteFooter, siteHeader } from "./chrome.js";
import { fontFaceCss, preloadFiles } from "./fonts.js";
import { esc, href, type Html } from "./html.js";
import { skinFonts, tokensCss, type NavLink, type PageCtx, type Skin } from "./skin.js";

export interface PageOpts {
  /** The page's own title; the document's is "<title> | <brand>". */
  title: string;
  /** The page, inside <main>. */
  main: Html;
  /**
   * What kind of page this is ("home", "results", "detail", "checkout" …): the body carries it, and the page's WebMCP
   * bridge registers exactly the tools whose `pages` name it (and the site-wide ones).
   */
  kind: string;
  description?: string;
  /**
   * "site" (default): announcement, header, footer, cookie notice. "flow": the header and footer of a paid flow,
   * with nothing to wander off to. "plain": the logo and the page.
   */
  chrome?: "site" | "flow" | "plain";
  /** The flow header's way out ("Back to the stay"). */
  back?: NavLink;
  /** Extra tags inside <head>, rendered as they are: whoever passes them escapes them. */
  head?: Html;
  /** Extra classes on <body>. */
  bodyClass?: string;
  /** What the last request did, shown once at the top of the page (and as a toast when scripts run). */
  flash?: { tone: "ok" | "error" | "info"; message: string };
}

/** The kit's own files, as the asset route serves them (./assets.ts): one stylesheet, one script, the fonts. */
export const kitHref = (ctx: Pick<PageCtx, "prefix" | "assetVersion">, file: "kit.css" | "kit.js"): string => href(ctx.prefix, `/assets/kit/${file}?v=${ctx.assetVersion}`);
/** A file under the app's own public directory ("img/room-01.jpg", "css/stays.css"). Stylesheets and scripts carry the boot's version. */
export function assetHref(ctx: Pick<PageCtx, "prefix" | "assetVersion">, rel: string): string {
  return href(ctx.prefix, `/assets/${rel}${/\.(?:css|js)$/.test(rel) ? `?v=${ctx.assetVersion}` : ""}`);
}

/**
 * The whole document around a page: head (title, noindex, the skin's tokens and fonts, the kit's stylesheet and
 * then the skin's own), the skin's chrome, the page, the kit's script and the page's WebMCP bridge. Every page of
 * every site comes through here, so nothing a page loads comes from outside the site: fonts, styles, scripts and
 * images are all the site's own files.
 */
export function page(skin: Skin, ctx: PageCtx, opts: PageOpts): string {
  const chrome = opts.chrome ?? "site";
  const fonts = skinFonts(skin);
  const fontsHref = href(ctx.prefix, "/assets/kit/fonts");
  const head = [
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    '<meta name="robots" content="noindex,nofollow">',
    `<title>${esc(opts.title)} | ${esc(skin.brand.name)}</title>`,
    `<meta name="description" content="${esc(opts.description ?? skin.brand.tagline)}">`,
    `<meta name="theme-color" content="${esc(skin.palette.bg)}">`,
    `<link rel="icon" href="data:image/svg+xml,${esc(encodeURIComponent(skin.brand.favicon))}">`,
    ...preloadFiles(fonts).map((file) => `<link rel="preload" as="font" type="font/woff2" href="${esc(`${fontsHref}/${file}`)}" crossorigin>`),
    // Before the first paint, so what the stylesheet shows only to a browser running scripts never flickers.
    '<script>document.documentElement.classList.add("js")</script>',
    `<link rel="stylesheet" href="${esc(kitHref(ctx, "kit.css"))}">`,
    // After the kit's stylesheet, whose own values for the tokens are the plain look a skin replaces.
    `<style>${fontFaceCss(fonts, fontsHref)}${tokensCss(skin)}</style>`,
    ...skin.stylesheets.map((rel) => `<link rel="stylesheet" href="${esc(assetHref(ctx, rel))}">`),
    opts.head ?? "",
  ]
    .filter(Boolean)
    .join("\n");

  const top = chrome === "site" ? `${announcementBar(ctx, skin)}\n${(skin.header ?? siteHeader)(ctx, skin)}` : flowHeader(ctx, skin, chrome === "flow" ? opts.back : undefined);
  const bottom = chrome === "site" ? `${(skin.footerHtml ?? siteFooter)(ctx, skin)}\n${cookieNotice(ctx, skin)}` : flowFooter(ctx, skin);
  const flash = opts.flash ? `<div class="flash flash--${opts.flash.tone}" role="${opts.flash.tone === "error" ? "alert" : "status"}" data-ui="flash"><div class="container">${esc(opts.flash.message)}</div></div>` : "";

  return `<!doctype html>
<html lang="en">
<head>
${head}
</head>
<body class="${esc([`skin-${skin.id}`, `chrome-${chrome}`, `page-${opts.kind}`, opts.bodyClass ?? ""].filter(Boolean).join(" "))}" data-page="${esc(opts.kind)}" data-prefix="${esc(ctx.prefix)}" data-today="${esc(ctx.today)}">
<a class="skip-link" href="#main">Skip to content</a>
${top}
${flash}
<main id="main" class="site-main">
${opts.main}
</main>
${bottom}
<div class="toasts" data-ui="toasts" aria-live="polite"></div>
<script src="${esc(kitHref(ctx, "kit.js"))}" defer></script>
${ctx.bridge(opts.kind)}
</body>
</html>`;
}
