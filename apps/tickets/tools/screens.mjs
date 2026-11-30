#!/usr/bin/env node
/**
 * screens — walks Orrowen in a real browser as a buyer would, and keeps a picture of every page at two widths: what a
 * reviewer looks at to judge the site, and the proof that the whole purchase can be walked.
 *
 *   node tools/dev-site.mjs tickets --port 18460          # prints the site's address
 *   node apps/tickets/tools/screens.mjs --base http://localhost:18460/w/<id>/tickets --playwright /path/to/playwright/index.mjs \
 *        [--out apps/tickets/docs/screens] [--no-js]
 *
 * The walk: home, what's on, a film, a live event, a venue, the seat map of a cinema screen with two seats picked,
 * a live hall's seat map, sign-in, the review of the hold, the payment (a saved card), the confirmation with the
 * e-tickets, the order, its exchange step, the new seats, the exchange's review and confirmation, the refund page,
 * the refunded order, my tickets, the account, a help page, a page that is not there; then, signed in as a Reel Club
 * member, the membership. Each is saved as <name>-1280.jpg and <name>-390.jpg. With --no-js the same walk is made
 * with scripts off (forms and links only), into <out>/no-js at 1280: every step must still be reachable.
 *
 * The buyer and the member are personas of the scenario's rows (a clean account whose first card works, and a
 * member), the showings are read off the same rows: a U or PG film in 2D with a peak evening of the same film to
 * move to, both days away and touched by no declared fault. Prints one line a picture, with how far the page scrolls
 * sideways at that width (0 is right), and anything the browser complained of. Exits 1 if a step could not be walked.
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
const out = resolve(opt("out", join(ROOT, "apps", "tickets", "docs", "screens")), noJs ? "no-js" : "");
const playwrightPath = opt("playwright", process.env.PLAYWRIGHT ?? "");
if (!base || !playwrightPath) {
  console.error("usage: node apps/tickets/tools/screens.mjs --base <site url> --playwright <path to playwright/index.mjs> [--out dir] [--no-js]");
  process.exit(2);
}
const { chromium } = await import(pathToFileURL(resolve(playwrightPath)).href);
const WIDTHS = noJs ? [1280] : [1280, 390];
mkdirSync(out, { recursive: true });

const { cujV2, ticketsHoursUntil } = await import(pathToFileURL(join(ROOT, "packages", "scenarios", "dist", "index.js")).href);
const all = cujV2.generate(Number(opt("seed", "4242")));
const rows = all.tickets;
const role = (r) => all.personas.filter((p) => rows.personaRoles[p.id] === r);
const buyer = role("clean").filter((p) => p.cards[0].behaviour === "ok")[noJs ? 1 : 0];
const member = role("member")[0];
const busy = new Set([...rows.faults.map((f) => f.showingId), ...rows.orders.map((o) => o.showingId)]);
const event = new Map(rows.events.map((e) => [e.id, e]));
const venue = new Map(rows.venues.map((v) => [v.id, v]));
const plain = rows.showings.filter((s) => s.format === "2d" && s.status === "scheduled" && !busy.has(s.id) && ticketsHoursUntil(s) > 72 && s.sold.length < 30 && ["U", "PG"].includes(event.get(s.eventId).ageRule) && venue.get(s.venueId).extras.includes("combo-duo"));
const pairs = plain.flatMap((a) => plain.filter((b) => b.eventId === a.eventId && b.date > a.date && b.band === "peak" && a.band !== "peak").map((b) => [a, b]));
const [first, second] = pairs[noJs ? 2 : 1];
const vista = rows.showings.find((s) => s.format === "large" && s.status === "scheduled" && !busy.has(s.id) && ticketsHoursUntil(s) > 72 && s.sold.length > 10);
const hall = rows.showings.find((s) => venue.get(s.venueId).screens[0].areas.length > 0 && s.status === "scheduled" && !busy.has(s.id) && ticketsHoursUntil(s) > 72 && s.sold.length < 50 && Object.values(s.areaSold).every((n) => n < 250));
const liveEvent = event.get(hall.eventId);

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, javaScriptEnabled: !noJs });
const page = await context.newPage();
const problems = new Set();
page.on("console", (m) => (m.type() === "error" ? problems.add(`console: ${m.text()}`) : null));
page.on("pageerror", (e) => problems.add(`page error: ${e.message}`));
page.on("requestfailed", (r) => problems.add(`request failed: ${r.url()}`));

/** Every lazy picture loaded, then the page at each width. */
async function shot(name) {
  for (const width of WIDTHS) {
    if (width !== 1280) {
      await page.setViewportSize({ width, height: 844 });
      await page.reload({ waitUntil: "networkidle" });
    }
    // With scripts off a page's timers do not run: the browser itself is scrolled down the page, so every lazy picture
    // loads, and back to the top (a click on the map scrolled it, and the summary beside it is sticky).
    if (noJs) {
      const height = await page.evaluate(() => document.body.scrollHeight);
      for (let y = 0; y < height; y += 700) {
        await page.mouse.wheel(0, 700);
        await page.waitForTimeout(60);
      }
      await page.evaluate(() => window.scrollTo(0, 0));
    } else {
      await page.evaluate(async () => {
        for (let y = 0; y < document.body.scrollHeight; y += 700) {
          window.scrollTo(0, y);
          await new Promise((r) => setTimeout(r, 40));
        }
        window.scrollTo(0, 0);
      });
    }
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(250);
    const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    // A whole page in one picture cannot show what is pinned to the foot of the screen (the seats page's total on a
    // phone) where a person sees it: it is left out of the whole page, and pictured on its own in the screen it sits on.
    const bar = width < 1080 && (await page.locator(".tk-mbar").count()) > 0;
    if (bar) {
      await page.locator(".tk-map").scrollIntoViewIfNeeded();
      await page.screenshot({ path: join(out, `${name}-screen-${width}.jpg`), type: "jpeg", quality: 78 });
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.addStyleTag({ content: ".tk-mbar{visibility:hidden}" });
    }
    await page.screenshot({ path: join(out, `${name}-${width}.jpg`), fullPage: true, type: "jpeg", quality: 78 });
    console.log(`${name}-${width}: ${page.url().replace(base, "")} sideways=${sideways}${bar ? ` (and ${name}-screen-${width}.jpg)` : ""}`);
  }
  if (WIDTHS.includes(390)) {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.reload({ waitUntil: "networkidle" });
  }
}
const go = (path) => page.goto(`${base}${path}`, { waitUntil: "networkidle" });
const expectAt = (re, step) => {
  if (!re.test(page.url())) throw new Error(`${step}: ended at ${page.url()}`);
};
/** Answers the cookie notice, and waits until the answer is kept. */
async function acceptCookies() {
  const accept = page.locator('.cookie-notice button[value="all"]');
  if (!(await accept.count())) return;
  await Promise.all([page.waitForResponse((r) => r.url().includes("/preferences/cookies")).catch(() => null), accept.click()]);
  await page.waitForLoadState("networkidle");
}
async function signIn(p) {
  await go("/login");
  await page.fill('main input[name="email"]', p.email);
  await page.fill('main input[name="password"]', p.password);
  await page.click('main form[action$="/login"] button[type="submit"]');
  await page.waitForLoadState("networkidle");
}

try {
  await go("/");
  await shot("home");
  await acceptCookies();
  await go("/whats-on?kind=film&city=Velmora");
  await shot("listing");
  await go(`/events/${first.eventId}`);
  await shot("film");
  await go(`/events/${liveEvent.id}`);
  await shot("live-event");
  await go(`/venues/${first.venueId}`);
  await shot("venue");
  await go(`/showtimes/${hall.id}/seats`);
  await shot("seats-live");
  await go("/login");
  await shot("sign-in");
  await signIn(buyer);

  // The seats: two adults picked on the map, flexible, a duo combo. With scripts off the counts are typed.
  await go(`/showtimes/${first.id}/seats`);
  const free = await page.$$eval("label.tk-seat.is-free.tk-tier--standard input", (els) => els.map((e) => e.value));
  const byRow = new Map();
  for (const s of free) {
    const r = s.replace(/\d+$/, "");
    byRow.set(r, [...(byRow.get(r) ?? []), Number(s.slice(r.length))]);
  }
  let two = null;
  for (const r of ["F", "G", "E", "H", "D", "C"]) {
    const ns = (byRow.get(r) ?? []).sort((a, b) => a - b);
    const mid = ns[Math.floor(ns.length / 2)];
    if ([mid - 1, mid, mid + 1, mid + 2].every((n) => ns.includes(n))) {
      two = [`${r}${mid}`, `${r}${mid + 1}`];
      break;
    }
  }
  if (!two) throw new Error("no two seats side by side to pick");
  await page.fill('input[name="adult"]', "2");
  for (const s of two) await page.click(`label.tk-seat:has(input[value="${s}"])`);
  await page.check('input[name="fare"][value="flex"]');
  await page.selectOption('select[name="extra_combo-duo"]', "1");
  if (!noJs) {
    // The picture keeps the picked seats on the map: the address carries them, so a reload at the other width draws them too.
    await page.goto(`${base}/showtimes/${first.id}/seats?adult=2&seat=${two.join("&seat=")}&fare=flex&extra_combo-duo=1`, { waitUntil: "networkidle" });
  }
  await shot("seats");
  await page.click('button[name="how"][value="pick"]');
  await page.waitForLoadState("networkidle");
  expectAt(/\/holds\/h_[0-9a-f]+$/, "hold");
  await shot("review");
  await page.click('main a:has-text("Continue to payment")');
  await page.waitForLoadState("networkidle");
  await shot("payment");
  await page.click("form.tk-pay button[type=submit]");
  await page.waitForLoadState("networkidle");
  expectAt(/\/orders\/OR-\d+\/confirmed$/, "pay");
  await shot("confirmation");
  const orderId = /\/orders\/(OR-\d+)/.exec(page.url())[1];
  await go(`/orders/${orderId}`);
  await shot("order");
  await go(`/orders/${orderId}/exchange`);
  await shot("exchange");
  await go(`/showtimes/${second.id}/seats?exchange=${orderId}`);
  await shot("exchange-seats");
  await page.selectOption('select[name="tier"]', "premium");
  await page.click('button[name="how"][value="best"]');
  await page.waitForLoadState("networkidle");
  expectAt(/\/holds\/h_[0-9a-f]+$/, "exchange hold");
  await shot("exchange-review");
  await page.click('main a:has-text("Continue to confirm")');
  await page.waitForLoadState("networkidle");
  await shot("exchange-payment");
  await page.click("form.tk-pay button[type=submit]");
  await page.waitForLoadState("networkidle");
  expectAt(/\/orders\/OR-\d+\/confirmed\?exchanged=1$/, "exchange");
  await shot("exchanged");
  await go(`/orders/${orderId}/refund`);
  await shot("refund");
  await page.click("main form button[type=submit]");
  await page.waitForLoadState("networkidle");
  expectAt(/\?refunded=1$/, "refund");
  await shot("refunded");
  await go("/account");
  await shot("account");
  await go("/account/payment-methods");
  await shot("payment-methods");
  await go("/help/refunds-and-exchanges");
  await shot("help");
  await go("/no-such-page");
  await shot("not-found");
  await page.click("header form[action$='/logout'] button, .account-menu__out").catch(() => {});
  // A Reel Club member with a history: their tickets and their membership.
  await context.clearCookies();
  await go("/");
  await acceptCookies();
  await signIn(member);
  await go("/account/orders");
  await shot("my-tickets");
  await go("/account/membership");
  await shot("membership");
} catch (err) {
  console.error(`walk stopped: ${err.stack ?? err.message}`);
  process.exitCode = 1;
}
console.log(problems.size ? [...problems].join("\n") : "no browser problems");
await browser.close();
