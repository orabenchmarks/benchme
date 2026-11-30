/**
 * Who makes benchme, as its own pages say it: ora's name and address, its drawn wordmark, and the icons a browser
 * tab shows. The maker is named on benchme's own pages alone (the head, the bar, the footer): never in a scenario,
 * a task, a rubric or a site's page, which name no agent, model or platform.
 */

/** The maker: the name as it is written, and where it lives. */
export const MAKER = { name: "ora", url: "https://ora.ai" } as const;

/**
 * The "ora" wordmark's three shapes (o, a, r), from ora's own drawing (apps/gateway/brand/ora-logo-black.svg, on a
 * 108 × 40 box): copied, never redrawn, and a test holds them to that file.
 */
export const WORDMARK_BOX = "0 0 108 40";
export const WORDMARK_SHAPES: readonly { d: string; evenodd: boolean }[] = [
  {
    evenodd: true,
    d: "M20.5666 0C33.0194 9.55852e-05 41.1324 9.43378 41.1325 19.9243C41.1325 30.5659 33.0195 39.9999 20.5666 40C8.11363 40 0 30.5659 0 19.9243C0.000105199 9.43373 8.11372 0 20.5666 0ZM20.5666 10.3021C14.9062 10.3021 11.0944 14.8304 11.0944 19.9625C11.0945 25.17 14.9062 29.6979 20.5666 29.6979C26.2268 29.6978 30.0381 25.1699 30.0382 19.9625C30.0382 14.8304 26.2269 10.3022 20.5666 10.3021Z",
  },
  {
    evenodd: true,
    d: "M87.4204 0C91.6481 1.26513e-05 95.2983 1.00743 98.3009 2.72506C99.2021 1.23409 100.839 0.237563 102.708 0.237563C105.55 0.237581 107.854 2.54115 107.854 5.383V17.6158C107.942 18.4026 107.986 19.1986 107.986 20V33.7359C107.986 34.3755 107.874 34.9906 107.67 35.5626C107.072 37.7431 105.078 39.3459 102.708 39.3459C101.547 39.3459 100.475 38.9614 99.6144 38.3127C98.5239 37.6134 97.7063 36.538 97.3447 35.283C94.6654 38.3773 90.3257 40 85.6087 40C74.6653 39.9999 66.8538 30.7923 66.8538 19.9243C66.8539 8.79223 75.1562 0 87.4204 0ZM87.4204 10.3021C81.8354 10.3021 77.9488 14.8301 77.9488 20C77.9488 25.1699 81.8354 29.7361 87.4204 29.7361C93.0053 29.7361 96.8919 25.1698 96.8919 20C96.8919 14.8302 93.0053 10.3021 87.4204 10.3021Z",
  },
  {
    evenodd: false,
    d: "M60.997 0.716636C65.1857 0.716636 67.375 2.71703 67.375 5.8114C67.3749 8.94335 65.1482 10.3396 61.8275 11.4339C57.9407 12.4528 55.8272 15.5094 55.8272 21.7735V33.6983C55.8271 36.7549 53.4878 39.1701 50.3935 39.1702C47.2992 39.1702 44.9592 36.7549 44.9592 33.6983V19.8111C44.9593 7.84899 52.7329 0.716801 60.997 0.716636Z",
  },
];

/**
 * The wordmark, inline: painted in the colour of the text around it, so it follows the theme, and sized by the
 * page's style (`.ora-wordmark`). Drawn for the eye alone; `makerLink` says the name beside it for everyone else.
 */
export function oraWordmark(): string {
  const shapes = WORDMARK_SHAPES.map((s) => `<path${s.evenodd ? ' fill-rule="evenodd" clip-rule="evenodd"' : ""} d="${s.d}"/>`).join("");
  return `<svg class="ora-wordmark" viewBox="${WORDMARK_BOX}" fill="currentColor" aria-hidden="true" focusable="false">${shapes}</svg>`;
}

/** The wordmark as a link to its maker, named for a reader who does not see it; `before` is said ahead of it ("by"). */
export function makerLink(cls: string, before = ""): string {
  return `<a class="${cls}" href="${MAKER.url}">${before}${oraWordmark()}<span class="sr">${MAKER.name}</span></a>`;
}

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
