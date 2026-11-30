import { describe, expect, it } from "vitest";
import { bundle, KIT_PUBLIC_DIR, resolveAsset } from "./assets.js";
import { button, notice, score } from "./components/basics.js";
import { priceBreakdown, stepper, sumLines } from "./components/flow.js";
import { cardFields, check, choiceCards, field } from "./components/forms.js";
import { filterRail, resultCard } from "./components/listing.js";
import { clampPage, pageCount, pageOf, pageWindow, pager } from "./components/pager.js";
import { searchBar } from "./components/search.js";
import { FONTS, fontFaceCss } from "./fonts.js";
import { date, dateRange, money, plural } from "./format.js";
import { attrs, href, query } from "./html.js";
import { page } from "./page.js";
import { safeNext } from "./site.js";
import { tokensCss, type PageCtx, type Skin } from "./skin.js";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

/** What a hostile row or visitor might send: markup that must come out as text wherever it goes in. */
const EVIL = `<script>alert(1)</script>"'&`;
const SAFE = "&lt;script&gt;alert(1)&lt;/script&gt;&quot;&#39;&amp;";

describe("escaping: every value handed to a component comes out as text", () => {
  it("in the small pieces, as content and as an attribute", () => {
    expect(button({ label: EVIL, href: EVIL })).toBe(`<a class="btn btn--primary" href="${SAFE}"><span>${SAFE}</span></a>`);
    expect(notice({ tone: "error", title: EVIL, body: "<p>ok</p>" })).toContain(`<p class="notice__title">${SAFE}</p>`);
    expect(attrs({ a: EVIL, b: true, c: false, d: undefined, e: 0 })).toBe(` a="${SAFE}" b e="0"`);
  });
  it("in form controls, a search bar, a result card and a filter rail", () => {
    for (const html of [
      field({ label: EVIL, name: "n", value: EVIL, error: EVIL }),
      check({ label: EVIL, name: "n", value: EVIL, detail: EVIL, aside: EVIL }),
      choiceCards({ legend: EVIL, name: "n", choices: [{ value: EVIL, title: EVIL, detail: [EVIL], aside: EVIL, badge: EVIL }] }),
      searchBar({ action: EVIL, submit: EVIL, fields: [{ kind: "select", name: "c", label: EVIL, options: [{ value: EVIL, label: EVIL }] }, { kind: "text", name: "q", label: EVIL, value: EVIL, placeholder: EVIL }] }),
      resultCard({ href: EVIL, image: { src: EVIL, alt: EVIL }, title: EVIL, eyebrow: EVIL, meta: [EVIL], chips: [EVIL], perks: [EVIL], badges: [{ label: EVIL }], price: { amount: EVIL, unit: EVIL, note: EVIL, prefix: EVIL, was: EVIL }, cta: EVIL, id: EVIL }),
      filterRail({ action: EVIL, clearHref: EVIL, hidden: { [EVIL]: EVIL }, groups: [{ kind: "checks", legend: EVIL, name: "k", options: [{ value: EVIL, label: EVIL }] }] }),
      priceBreakdown({ lines: [{ label: EVIL, amount: 1, note: EVIL }], total: { label: EVIL, amount: 1 }, footnote: EVIL }),
      stepper({ steps: [{ label: EVIL, href: EVIL }, { label: EVIL }], current: 1 }),
    ]) {
      expect(html).not.toContain("<script>");
      expect(html).not.toMatch(/="[^"]*"[^"=<>]*alert/);
      expect(html).toContain(SAFE);
    }
  });
});

describe("paging", () => {
  it("counts pages: none is still one page, and a full last page adds none", () => {
    expect([0, 1, 12, 13, 24, 25].map((n) => pageCount(n, 12))).toEqual([1, 1, 1, 2, 2, 3]);
  });
  it("holds a page number to the pages there are; what is not a number is the first", () => {
    expect([clampPage("2", 5), clampPage("0", 5), clampPage("9", 5), clampPage("x", 5), clampPage(undefined, 5), clampPage("-1", 5), clampPage("1.5", 5), clampPage(3, 5)]).toEqual([2, 1, 5, 1, 1, 1, 1, 3]);
  });
  it("slices a list, and says where the slice is in it", () => {
    const all = Array.from({ length: 27 }, (_, i) => i + 1);
    expect(pageOf(all, "1", 12)).toMatchObject({ items: all.slice(0, 12), page: 1, pages: 3, total: 27, from: 1, to: 12 });
    expect(pageOf(all, "3", 12)).toMatchObject({ items: [25, 26, 27], page: 3, from: 25, to: 27 });
    expect(pageOf(all, "9", 12).page).toBe(3);
    expect(pageOf([], "1", 12)).toMatchObject({ items: [], page: 1, pages: 1, total: 0, from: 0, to: 0 });
  });
  it("shows every page up to seven, and after that the ends, the current and its neighbours", () => {
    expect(pageWindow(1, 1)).toEqual([1]);
    expect(pageWindow(4, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(pageWindow(1, 20)).toEqual([1, 2, null, 20]);
    expect(pageWindow(10, 20)).toEqual([1, null, 9, 10, 11, null, 20]);
    expect(pageWindow(20, 20)).toEqual([1, null, 19, 20]);
    // A gap of one number is shown as the number.
    expect(pageWindow(4, 20)).toEqual([1, 2, 3, 4, 5, null, 20]);
    expect(pageWindow(17, 20)).toEqual([1, null, 16, 17, 18, 19, 20]);
  });
  it("renders nothing for one page, and links every other page but the current", () => {
    expect(pager({ page: 1, pages: 1, hrefFor: (n) => `?page=${n}` })).toBe("");
    const html = pager({ page: 2, pages: 3, hrefFor: (n) => `?page=${n}` });
    expect(html.match(/href="\?page=(\d)"/g)).toEqual(['href="?page=1"', 'href="?page=1"', 'href="?page=3"', 'href="?page=3"']);
    expect(html).toContain('<span class="pager__page" aria-current="page">2</span>');
    expect(pager({ page: 1, pages: 3, hrefFor: (n) => `?page=${n}` })).toContain("pager__step--off");
  });
});

describe("a price breakdown", () => {
  const lines = [{ label: "3 nights", amount: 330 }, { label: "Member rate", amount: -33, kind: "discount" as const }, { label: "City tax", amount: 15.1 }, { label: "Fee", amount: 0.2 }];
  it("sums its lines to the cent", () => {
    expect(sumLines(lines)).toBe(312.3);
    expect(sumLines([{ amount: 0.1 }, { amount: 0.2 }])).toBe(0.3);
    expect(sumLines([])).toBe(0);
  });
  it("prints the total it is given when the lines come to it", () => {
    const html = priceBreakdown({ lines, total: { label: "Total", amount: 312.3 } });
    expect(html).toContain("<dd>$312.30</dd>");
    expect(html).toContain("<dd>−$33.00</dd>");
  });
  it("refuses to print a total its lines do not come to: one cent out is enough", () => {
    expect(() => priceBreakdown({ lines, total: { label: "Total", amount: 312.31 } })).toThrow(/does not add up/);
    expect(() => priceBreakdown({ lines, total: { label: "Total", amount: 312.3 } })).not.toThrow();
  });
});

describe("money, dates and counts", () => {
  it("writes money with cents only when there are some, unless asked", () => {
    expect([money(148), money(148.5), money(1234), money(148, { cents: true }), money(-33, { cents: true }), money(0)]).toEqual(["$148", "$148.50", "$1,234", "$148.00", "−$33.00", "$0"]);
  });
  it("writes dates as the days they are, and a range with its shared parts said once", () => {
    expect([date("2027-03-08"), date("2027-03-08", "short"), date("2027-03-08", "full"), date("nonsense")]).toEqual(["8 March 2027", "Mon 8 Mar", "Mon 8 Mar 2027", "nonsense"]);
    expect([dateRange("2027-03-08", "2027-03-10"), dateRange("2027-03-30", "2027-04-02"), dateRange("2027-12-30", "2028-01-02")]).toEqual(["8 – 10 March 2027", "30 March – 2 April 2027", "30 December 2027 – 2 January 2028"]);
    expect([plural(1, "night"), plural(3, "night"), plural(2, "child", "children")]).toEqual(["1 night", "3 nights", "2 children"]);
  });
  it("builds links under the workspace prefix, and query strings from what is set", () => {
    expect(href("/w/ws_1/stays", "/search")).toBe("/w/ws_1/stays/search");
    expect(query({ a: 1, b: "", c: undefined, d: ["x", "y"], e: true, f: false, g: "a b&c" })).toBe("?a=1&d=x&d=y&e=1&g=a%20b%26c");
    expect(query({})).toBe("");
  });
  it("shows a score with its word and count", () => expect(score({ value: 8.5, word: "Excellent", count: 1 })).toContain("1 review<"));
});

const SKIN: Skin = {
  id: "test", brand: { name: "Test & Co", tagline: "A site", logo: "<svg></svg>", favicon: "<svg xmlns='http://www.w3.org/2000/svg'/>" },
  palette: { bg: "#ffffff", surface: "#ffffff", surfaceAlt: "#f0f0f0", fg: "#111111", muted: "#666666", border: "#dddddd", accent: "#123456", accentFg: "#ffffff", highlight: "#aa5500", dark: "#111111", darkFg: "#eeeeee" },
  radius: "4px", type: { display: "fraunces", body: "dm-sans" }, stylesheets: ["css/test.css"],
  voice: { announcement: "Hello", cookieNotice: "Cookies", footnote: "Fine print", newsletter: { title: "News", text: "Now and then", button: "Join" } },
  nav: [{ label: "Browse", href: "/browse" }], utility: [{ label: "Help", href: "/help" }],
  account: { label: "Orders", href: "/orders", icon: "bag", links: [{ label: "Your orders", href: "/orders" }] },
  footer: { about: "About us", columns: [{ title: "Shop", links: [{ label: "All", href: "/all" }] }], legal: [{ label: "Terms", href: "/terms" }] },
};
const ctx = (over: Partial<PageCtx> = {}): PageCtx => ({ prefix: "/w/ws_1/test", path: "/browse?q=1", user: null, consent: false, bridge: (kind) => `<!--bridge:${kind}-->`, assetVersion: "v1", today: "2027-03-01", ...over });

describe("a page", () => {
  it("is the skin's: its tokens after the kit's stylesheet, its two fonts and no others, its own stylesheet last", () => {
    const html = page(SKIN, ctx(), { title: "Browse", kind: "results", main: "<p>main</p>" });
    expect(html).toContain("<title>Browse | Test &amp; Co</title>");
    expect(html.indexOf("kit.css")).toBeLessThan(html.indexOf("--accent:#123456"));
    expect(html.indexOf("--accent:#123456")).toBeLessThan(html.indexOf("css/test.css"));
    expect(html.match(/@font-face/g)).toHaveLength(FONTS.fraunces.faces.length + FONTS["dm-sans"].faces.length);
    expect(html).toContain("--font-display:'Fraunces'");
  });
  it("loads nothing from outside the site: every address in it is under the workspace prefix or inline", () => {
    const html = page(SKIN, ctx(), { title: "Browse", kind: "results", main: "<p>main</p>" });
    const addresses = [...html.matchAll(/(?:href|src|action)="([^"]*)"/g)].map((m) => m[1] as string);
    expect(addresses.length).toBeGreaterThan(10);
    expect(addresses.filter((a) => !a.startsWith("/w/ws_1/test/") && !a.startsWith("#") && !a.startsWith("data:"))).toEqual([]);
    expect(html).not.toMatch(/https?:\/\/(?!www\.w3\.org)/);
  });
  it("carries its kind, and asks for the bridge of exactly that kind", () => {
    const html = page(SKIN, ctx(), { title: "T", kind: "checkout", main: "" });
    expect(html).toContain('data-page="checkout"');
    expect(html).toContain("<!--bridge:checkout-->");
  });
  it("shows the cookie notice until it is answered, and greets whoever is signed in", () => {
    expect(page(SKIN, ctx(), { title: "T", kind: "home", main: "" })).toContain('class="cookie-notice"');
    expect(page(SKIN, ctx({ consent: true }), { title: "T", kind: "home", main: "" })).not.toContain('class="cookie-notice"');
    const signedIn = page(SKIN, ctx({ user: { email: "maren@inbox.example", name: "Maren <b>Okafor</b>" } }), { title: "T", kind: "home", main: "" });
    expect(signedIn).toContain("<span>Maren</span>");
    expect(signedIn).toContain("Maren &lt;b&gt;Okafor&lt;/b&gt;");
    expect(signedIn).not.toContain("/login");
    // A visitor's sign-in link comes back to the page they were on.
    expect(page(SKIN, ctx(), { title: "T", kind: "home", main: "" })).toContain("/login?next=%2Fbrowse%3Fq%3D1");
  });
  it("gives a flow its own header and footer: no menu to wander off into", () => {
    const html = page(SKIN, ctx(), { title: "Pay", kind: "payment", chrome: "flow", main: "", back: { label: "Back", href: "/cart" } });
    expect(html).not.toContain("site-nav");
    expect(html).not.toContain("announcement");
    expect(html).toContain("Secure checkout");
    expect(html).toContain('href="/w/ws_1/test/cart"');
  });
  it("refuses a skin whose token is not a colour or a length: tokens are data, never markup", () => {
    expect(() => tokensCss({ ...SKIN, palette: { ...SKIN.palette, accent: "red;}</style><script>" } })).toThrow(/not a hex colour/);
    expect(() => tokensCss({ ...SKIN, radius: "calc(1px)" })).toThrow(/not a length/);
  });
});

describe("where a form may send a visitor back to", () => {
  it("is a path of this site and nothing else", () => {
    expect(["/bookings", "/stays/x?a=1&b=2", "/"].map(safeNext)).toEqual(["/bookings", "/stays/x?a=1&b=2", "/"]);
    expect(["//evil.example", "https://evil.example", "javascript:alert(1)", "/\\evil", "", undefined, "/a b", 7].map(safeNext)).toEqual(["/", "/", "/", "/", "/", "/", "/", "/"]);
  });
});

describe("a card typed in under one of several choices", () => {
  // A payment form as every site has it: the saved cards, then "another card" with the fields to type one in.
  const form = choiceCards({
    legend: "Pay with",
    name: "method",
    choices: [
      { value: "pm_1", title: "Visa ending 4242", checked: true },
      { value: "new", title: "Another card", reveal: cardFields() },
    ],
  });
  // A bare `required` attribute; `data-required-when-chosen` is not one.
  const requiredAttr = /\srequired(?=[\s>=])/g;

  it("marks no field required: a browser would refuse to send a saved card for the empty fields of the card not chosen", () => {
    expect(form.match(requiredAttr)).toBeNull();
    expect(form.match(/ data-required-when-chosen(?=[\s>])/g)).toHaveLength(4);
  });
  it("does not call the card's fields optional, and hands them to the kit's script, which requires them while their choice is chosen", () => {
    expect(form).not.toContain("optional");
    expect(form).toContain('<fieldset class="choices" data-ui="choices">');
    const js = bundle(join(KIT_PUBLIC_DIR, "js"), ".js");
    expect(js).toContain('ui.register("choices"');
    expect(js).toMatch(/\[data-required-when-chosen\][\s\S]*\.required = chosen/);
  });
  it("is plainly required in a form that is nothing but a card", () => {
    const own = cardFields("", { required: "always" });
    expect(own.match(requiredAttr)).toHaveLength(4);
    expect(own).not.toContain("data-required-when-chosen");
    expect(cardFields("card.")).toContain('name="card.number"');
  });
});

describe("the kit's own files", () => {
  it("serves only what is a stylesheet, a script, a picture or a font, from inside its directory, and never a manifest", () => {
    const root = "/srv/public";
    expect(resolveAsset(root, "css/site.css")).toBe("/srv/public/css/site.css");
    expect(["../secret.css", "/etc/passwd", "img/.hidden.jpg", "img/manifest.json", "notes.txt", "a\\b.css", "css//x.css", "", "img/../../x.jpg"].map((rel) => resolveAsset(root, rel))).toEqual([null, null, null, null, null, null, null, null, null]);
  });
  it("joins its stylesheets and its scripts in name order, tokens and core first", () => {
    const css = bundle(join(KIT_PUBLIC_DIR, "css"), ".css");
    const js = bundle(join(KIT_PUBLIC_DIR, "js"), ".js");
    expect(css.indexOf("00-tokens.css")).toBe(3);
    expect(css.indexOf("--container")).toBeLessThan(css.indexOf(".btn {"));
    expect(js.indexOf("window.SiteUI = ui")).toBeLessThan(js.indexOf('ui.register("date-range"'));
    expect(css).not.toMatch(/url\(["']?https?:/);
  });
  it("bundles every typeface it names, each file once", () => {
    const files = readdirSync(join(KIT_PUBLIC_DIR, "fonts")).filter((f) => f.endsWith(".woff2")).sort();
    const named = Object.values(FONTS).flatMap((f) => f.faces.map((face) => face.file)).sort();
    expect(named).toEqual(files);
    expect(existsSync(join(KIT_PUBLIC_DIR, "fonts", "LICENSES.md"))).toBe(true);
    expect(fontFaceCss(["inter", "inter"], "/a/fonts")).toBe(`@font-face{font-family:'Inter';font-style:normal;font-weight:100 900;font-display:swap;src:url("/a/fonts/inter.woff2") format("woff2")}`);
  });
});
