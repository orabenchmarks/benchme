/**
 * Who makes benchme, as its own pages say it: ora's name and address, and the icons a browser tab shows. The maker
 * is named on benchme's own pages alone: never in a scenario, a task, a rubric or a site's page, which name no
 * agent, model or platform.
 */

/** The maker: the name as it is written, and where it lives. */
export const MAKER = { name: "ora", url: "https://ora.ai" } as const;

/**
 * The icons of benchme's own pages, each a file in apps/gateway/brand served by the gateway itself (routes/brand.ts)
 * at its `path`. Under /brand/, never at the root: a browser falls back to the root's /favicon.ico for any page
 * that names no icon, and a site's page under /w/ must keep its own brand or none.
 */
export type BrandIcon = { path: string; file: string; type: string; link: string };
export const BRAND_ICONS: readonly BrandIcon[] = [
  { path: "/brand/favicon.ico", file: "favicon.ico", type: "image/x-icon", link: `<link rel="icon" href="/brand/favicon.ico" sizes="32x32">` },
  { path: "/brand/favicon.svg", file: "favicon.svg", type: "image/svg+xml", link: `<link rel="icon" href="/brand/favicon.svg" type="image/svg+xml">` },
  { path: "/brand/apple-touch-icon.png", file: "apple-touch-icon.png", type: "image/png", link: `<link rel="apple-touch-icon" href="/brand/apple-touch-icon.png">` },
];

/** What every page the gateway renders carries in its head: its icons. */
export const ICON_LINKS = BRAND_ICONS.map((i) => i.link).join("");

/** And who makes it, on the pages that are about benchme (not a run's own workspace page). */
export const MAKER_META = `<meta name="author" content="${MAKER.name}">`;
