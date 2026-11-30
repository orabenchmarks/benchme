#!/usr/bin/env node
/**
 * screens — walks Halden Audio in a real browser, as a shopper would, and keeps a picture of every page at two widths:
 * what a reviewer looks at to judge the site, and the proof that the whole buying flow can be walked.
 *
 *   DATABASE_URL=… node tools/dev-site.mjs market --port 18340      # prints the site's address
 *   node apps/market/tools/screens.mjs --base http://localhost:18340/w/<id>/market \
 *        [--out apps/market/docs/screens] [--no-js] [--seed 4242] [--only home,product] [--playwright /path/to/playwright/index.mjs]
 *
 * The walk, signed in as personas of the scenario's own rows (a `clean` one with a good first card buys; one with a
 * delivered order returns something; one with a gift card shows the wallet): sign-in, home, a collection, a search,
 * a product, add to basket (signing in on the way and coming back), the basket with a promo code, each step of the
 * checkout, the confirmation, the orders, the order, its change and the change's price, a return and its label, the
 * account, the addresses, the saved cards, the gift cards, the help centre, a policy page, a page that is not there.
 * Each is saved as <name>-1280.jpg and <name>-390.jpg. With --no-js the same walk is made with scripts off (forms
 * and links only), into <out>/no-js: every step must still be reachable.
 *
 * Prints one line a picture, with how far the page scrolls sideways at that width (0 is right), and at the end
 * anything the browser complained of (a failed request, a console error, a request that left the stack). Exits 1
 * if a step could not be walked.
 */
import { mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const argv = process.argv.slice(2);
const opt = (name, fallback) => {
  const at = argv.indexOf(`--${name}`);
  return at >= 0 && argv[at + 1] !== undefined ? argv[at + 1] : fallback;
};
const base = (opt("base", "") || "").replace(/\/$/, "");
const noJs = argv.includes("--no-js");
const only = opt("only", "") ? new Set(opt("only", "").split(",")) : null;
const out = resolve(opt("out", join(ROOT, "apps", "market", "docs", "screens")), noJs ? "no-js" : "");
const playwrightPath = opt("playwright", process.env.PLAYWRIGHT ?? "/workspaces/oramono/node_modules/playwright/index.mjs");
if (!base) {
  console.error("usage: node apps/market/tools/screens.mjs --base <site url> [--out dir] [--no-js] [--seed n] [--only a,b] [--playwright path]");
  process.exit(2);
}
const { chromium } = await import(pathToFileURL(resolve(playwrightPath)).href);
const WIDTHS = [1280, 390];
mkdirSync(out, { recursive: true });

/** Who walks, read off the scenario's own rows: a buyer, a returner, a wallet; and what the buyer buys. */
async function cast() {
  const s = await import(pathToFileURL(join(ROOT, "packages", "scenarios", "dist", "index.js")).href);
  const rows = s.cujV2.generate(Number(opt("seed", "4242")));
  const roleOf = (p) => rows.market.personaRoles[p.id];
  const pick = (role, ok = true) => rows.personas.find((p) => roleOf(p) === role && (!ok || p.cards[0]?.behaviour === "ok"));
  const product = rows.market.products.find((p) => p.id === "HA-HP-BREAKWATER");
  const variant = rows.market.variants.find((v) => v.productId === product.id && v.stock > 3 && !s.MARKET_FAULT_POOL.has(v.id));
  return { buyer: pick("clean"), returner: pick("delivered-returnable", false), wallet: pick("gift-card", false), product, variant };
}

const browser = await chromium.launch();
const problems = new Set();
async function newPage() {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, javaScriptEnabled: !noJs });
  const page = await context.newPage();
  // The page that is not there is asked for on purpose: its 404 is the answer wanted, not a complaint.
  page.on("console", (m) => (m.type() === "error" && !page.url().includes("/nowhere") ? problems.add(`console: ${m.text()}`) : null));
  page.on("pageerror", (e) => problems.add(`page error: ${e.message}`));
  page.on("requestfailed", (r) => problems.add(`request failed: ${r.url()}`));
  page.on("request", (r) => (new URL(r.url()).origin !== new URL(base).origin && !r.url().startsWith("data:") ? problems.add(`left the stack: ${r.url()}`) : null));
  page.on("response", (r) => (r.status() >= 500 || (r.status() === 404 && !r.url().includes("/nowhere")) ? problems.add(`${r.status()} from ${r.url()}`) : null));
  return page;
}

/** The page loaded and quiet: a request that never settles is waited for a while, not for ever. */
const settle = (page) => page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
let step = "start";

/** Pictures of the page at each width. A page is opened afresh at each (`reload`, for any page a GET shows), as a phone would open it: what its scripts decide by the width (a folded summary) is decided at that width. */
async function shot(page, name, { reload = true } = {}) {
  step = name;
  if (only && !only.has(name)) return;
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: width < 500 ? 844 : 900 });
    if (reload && width !== WIDTHS[0]) {
      await page.reload({ waitUntil: "load" });
      await settle(page);
    }
    // Walk down the page so every lazy photograph has loaded before the picture is taken.
    for (let turned = 0; turned < 30; turned++) {
      await page.mouse.wheel(0, 800);
      await page.waitForTimeout(30);
    }
    await page.mouse.wheel(0, -60000);
    await settle(page);
    // A full-page picture shows the whole page at once: every photograph must have arrived, not only the ones scrolled past.
    if (!noJs) {
      await page.evaluate(async () => {
        // The ones laid out: a photograph in a closed menu panel is not drawn, and loading it only races the ones that are.
        const imgs = [...document.images].filter((img) => img.getClientRects().length > 0);
        for (const img of imgs) {
          img.loading = "eager";
          img.decoding = "sync";
        }
        await Promise.all(imgs.map((img) => (img.complete && img.naturalWidth > 0 ? null : new Promise((done) => { img.addEventListener("load", done, { once: true }); img.addEventListener("error", done, { once: true }); setTimeout(done, 8000); }))));
        // Decoded too, or a picture of the whole page may paint one that has arrived as a blank.
        await Promise.all(imgs.map((img) => (img.decode ? img.decode().catch(() => {}) : null)));
      });
    }
    await page.waitForTimeout(150);
    const sideways = noJs ? 0 : await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    await page.screenshot({ path: join(out, `${name}-${width}.jpg`), fullPage: true, type: "jpeg", quality: 72 });
    console.log(`${name}-${width}.jpg  sideways ${sideways}px`);
  }
  await page.setViewportSize({ width: 1280, height: 900 });
}
const go = async (page, path) => {
  step = `open ${path}`;
  await page.goto(`${base}${path}`, { waitUntil: "load" });
  await settle(page);
};
const click = async (page, locator) => {
  await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 30000 }).catch(() => {}), locator.first().click()]);
  await settle(page);
};
const expectAt = (page, pattern, what) => {
  if (!pattern.test(new URL(page.url()).pathname + new URL(page.url()).search)) throw new Error(`${what}: at ${page.url()}`);
};
async function signIn(page, p) {
  await page.fill('input[name="email"]', p.email);
  await page.fill('input[name="password"]', p.password);
  await click(page, page.locator('form[action$="/login"] button[type="submit"]'));
}
async function answerCookies(page) {
  if (noJs) {
    if (await page.locator('.cookie-notice button[value="all"]').count()) await click(page, page.locator('.cookie-notice button[value="all"]'));
  } else if (await page.locator('.cookie-notice button[value="all"]').count()) {
    await page.locator('.cookie-notice button[value="all"]').click();
    await page.waitForTimeout(300);
  }
}

try {
  const t = await cast();
  const page = await newPage();
  // The cookie notice answered first, as a visitor would on their first page: it would cover the foot of every picture.
  await go(page, "/");
  await answerCookies(page);
  await go(page, "/login");
  await shot(page, "sign-in");
  await go(page, "/signup");
  await shot(page, "sign-up");
  await go(page, "/");
  await shot(page, "home");
  // A collection's panel, as hovering its link opens it: the screen as it is, wide only (a phone has the menu instead).
  if (!only || only.has("menu")) {
    await page.hover(".hd-nav__item:first-child > a");
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(out, "menu-1280.jpg"), type: "jpeg", quality: 72 });
    console.log("menu-1280.jpg");
    await page.mouse.move(0, 0);
  }
  await go(page, "/collections/headphones");
  await shot(page, "collection");
  await go(page, "/collections/headphones?wireless=1&inStock=1&sort=price-asc");
  await shot(page, "collection-filtered");
  await go(page, "/search?query=earbuds");
  await shot(page, "search");
  await go(page, "/search?query=gramophone");
  await shot(page, "search-empty");
  await go(page, `/products/${t.product.slug}`);
  await shot(page, "product");
  await go(page, "/products/quiet-flight-bundle");
  await shot(page, "product-bundle");
  await go(page, "/products/drift-ear-cushions");
  await shot(page, "product-accessory");

  // Into the basket from the product's page: asked to sign in, and back on the page to add it.
  await go(page, `/products/${t.product.slug}?variant=${t.variant.id}`);
  await click(page, page.locator("#buy-form button[data-add]"));
  expectAt(page, /\/login/, "adding to the basket signed out did not ask for a sign-in");
  await signIn(page, t.buyer);
  expectAt(page, /\/products\//, "signing in did not come back to the product");
  if (noJs) await click(page, page.locator("#buy-form button[data-add]"));
  else {
    // With scripts on the page stays put and a drawer says what was added; its link goes on to the basket.
    step = "add to the basket";
    await page.locator("#buy-form button[data-add]").first().click();
    await page.locator("#added:not([hidden])").waitFor({ timeout: 15000 });
    await page.waitForTimeout(400);
    if (!only || only.has("added")) {
      await page.screenshot({ path: join(out, "added-1280.jpg"), type: "jpeg", quality: 72 });
      console.log("added-1280.jpg");
    }
    await click(page, page.locator('#added a:has-text("View basket")'));
  }
  expectAt(page, /\/basket$/, "adding to the basket did not show the basket");
  // And a stand from the basket's own suggestions, then the promo code.
  if (await page.locator(".hd-upsell form button").count()) await click(page, page.locator(".hd-upsell form button"));
  await page.fill('input[name="code"]', "SPRING14");
  await click(page, page.locator('.hd-promo__form button[type="submit"]'));
  await shot(page, "basket-promo-refused", { reload: false });
  await page.fill('input[name="code"]', "spring15");
  await click(page, page.locator('.hd-promo__form button[type="submit"]'));
  if ((await page.locator("[data-promo='SPRING15'][data-applies='true']").count()) === 0) throw new Error("SPRING15 was not applied");
  await shot(page, "basket");

  await click(page, page.locator('.hd-basket__summary a[href$="/checkout"]'));
  expectAt(page, /\/checkout\/address/, "the checkout did not open on the address");
  await shot(page, "checkout-address");
  await click(page, page.locator('button:has-text("Continue to shipping")'));
  expectAt(page, /\/checkout\/shipping/, "the address step did not go on to shipping");
  await shot(page, "checkout-shipping");
  // Chosen after the picture: a page opened afresh at each width keeps no choice made on it.
  await page.locator('input[name="shipping"][value="express"]').check();
  await click(page, page.locator('.hd-step button[type="submit"]:has-text("Continue")'));
  expectAt(page, /\/checkout\/gift-card/, "the shipping step did not go on to the gift card");
  await shot(page, "checkout-gift-card");
  await click(page, page.locator('button:has-text("Review your order")'));
  expectAt(page, /\/checkout\/review\?quote=/, "the gift card step did not quote the order");
  await shot(page, "checkout-review");
  await click(page, page.locator('a:has-text("Continue to payment")'));
  expectAt(page, /\/checkout\/payment\?quote=/, "the review did not go on to payment");
  await shot(page, "checkout-payment");
  await click(page, page.locator('.hd-pay button[type="submit"]'));
  expectAt(page, /\/orders\/HA-\d+\/confirmed/, "paying did not place the order");
  const orderId = /\/orders\/(HA-\d+)\//.exec(page.url())[1];
  await shot(page, "confirmation");

  await go(page, "/orders");
  await shot(page, "orders");
  await go(page, `/orders/${orderId}`);
  await shot(page, "order");
  await go(page, `/orders/${orderId}/change`);
  await shot(page, "order-change");
  await page.locator('input[name="shipping"][value="next-day"]').check();
  await click(page, page.locator('button:has-text("See what the change costs")'));
  expectAt(page, /\/change\/confirm\?quote=/, "the change form did not price the change");
  await shot(page, "order-change-confirm");
  await go(page, "/account");
  await shot(page, "account");
  await go(page, "/account/addresses");
  await shot(page, "addresses");
  await go(page, "/account/payment-methods");
  await shot(page, "payment-methods");
  await go(page, "/help");
  await shot(page, "help");
  await go(page, "/help/returns");
  await shot(page, "policy");
  await go(page, "/help/compatibility");
  await shot(page, "policy-compatibility");
  await go(page, "/nowhere");
  await shot(page, "not-found");

  // A delivered order, and a return of one of its items.
  const returner = await newPage();
  await go(returner, "/login?next=%2Forders");
  await signIn(returner, t.returner);
  await answerCookies(returner);
  const delivered = await returner.locator('.hd-order:has([data-status="delivered"]) a').first().getAttribute("href");
  await returner.goto(new URL(delivered, base).href, { waitUntil: "networkidle" });
  await shot(returner, "order-delivered");
  await click(returner, returner.locator('a:has-text("Start a return")'));
  await shot(returner, "return-form");
  await returner.locator('select[name^="qty_"]').first().selectOption("1");
  await returner.locator('select[name^="condition_"]').first().selectOption("unopened");
  await click(returner, returner.locator('button:has-text("Start the return")'));
  expectAt(returner, /\/returns\/RT-\d+/, "the return was not started");
  await shot(returner, "return");
  await go(returner, "/returns");
  await shot(returner, "returns");

  const wallet = await newPage();
  await go(wallet, "/login?next=%2Faccount%2Fwallet");
  await signIn(wallet, t.wallet);
  await answerCookies(wallet);
  await shot(wallet, "wallet");
  console.log(`walked: ordered ${orderId} as ${t.buyer.email}, a return as ${t.returner.email}${noJs ? ", scripts off" : ""}`);
} catch (err) {
  console.error(`screens: at ${step}: ${err.message}`);
  process.exitCode = 1;
} finally {
  if (problems.size) console.log([...problems].join("\n"));
  await browser.close();
}
