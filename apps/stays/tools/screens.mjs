#!/usr/bin/env node
/**
 * screens — walks Larchmere Stays in a real browser, as a guest would, and keeps a picture of every page at two
 * widths: what a reviewer looks at to judge the site, and the proof that the whole booking flow can be walked.
 *
 *   node tools/dev-site.mjs stays --port 18100          # prints the site's address and a persona to sign in as
 *   node apps/stays/tools/screens.mjs --base http://localhost:18100/w/<id>/stays --email … --password … \
 *        [--out apps/stays/docs/screens] [--no-js] [--playwright /path/to/playwright/index.mjs]
 *
 * The walk: sign-in page, home, results, a place, sign in, review your stay, payment (a card typed in), the
 * confirmation, the trips list, the booking, its change form and its change quote (new dates, not confirmed), its cancellation page, a
 * policy page, the offers, the profile, the saved cards, a page that is not there. Each is saved as
 * <name>-1280.jpg and <name>-390.jpg. With --no-js the same walk is made with scripts off (forms and links only):
 * every step must still be reachable, and the pages a script would have dressed are saved into <out>/no-js.
 *
 * Prints one line a picture, with how far the page scrolls sideways at that width (0 is right), and at the end
 * anything the browser complained of (a failed request, a console error). Exits 1 if a step could not be walked.
 *
 * Playwright is not a dependency of this repository: point --playwright (or PLAYWRIGHT) at an installed copy.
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
const email = opt("email", "");
const password = opt("password", "");
const noJs = argv.includes("--no-js");
const out = resolve(opt("out", join(ROOT, "apps", "stays", "docs", "screens")), noJs ? "no-js" : "");
const playwrightPath = opt("playwright", process.env.PLAYWRIGHT ?? "");
if (!base || !email || !password || !playwrightPath) {
  console.error("usage: node apps/stays/tools/screens.mjs --base <site url> --email <persona> --password <theirs> --playwright <path to playwright/index.mjs> [--out dir] [--no-js]");
  process.exit(2);
}
const { chromium } = await import(pathToFileURL(resolve(playwrightPath)).href);
const WIDTHS = [1280, 390];
mkdirSync(out, { recursive: true });

/**
 * A place to book that no declared fault touches, on flexible terms, with three weekday nights and the same three a
 * week later free in every one of its rooms and clear of every event: read off the scenario's own rows, so the walk
 * survives a change to the generator.
 */
async function target() {
  const { cujV2, CUJ2_TODAY, addDays, eventOn, staysInventory } = await import(pathToFileURL(join(ROOT, "packages", "scenarios", "dist", "index.js")).href);
  const rows = cujV2.generate(Number(opt("seed", "4242"))).stays;
  // Not a place the guest already has a booking at: the trips list then shows two different places.
  const faulted = new Set([...rows.faults.map((f) => f.stayId), ...rows.bookings.filter((b) => b.email === email.toLowerCase()).map((b) => b.stayId)]);
  const inventory = staysInventory(rows.properties, rows.nights, rows.bookings);
  const free = (stay, from) => [0, 1, 2].every((d) => !eventOn(rows.events, stay.city, addDays(from, d)) && stay.rooms.every((r) => inventory.left(stay.id, r.id, addDays(from, d)) >= 1));
  for (const stay of rows.properties) {
    if (stay.city !== "Ostrand" || stay.kind === "apartment" || faulted.has(stay.id) || !stay.plans.some((x) => x.id === "flexible") || stay.extras.length < 2) continue;
    for (let week = 6; week < 16; week++) {
      const monday = addDays(CUJ2_TODAY, week * 7);
      if (free(stay, monday) && free(stay, addDays(monday, 7))) return { stayId: stay.id, city: stay.city, checkIn: monday, checkOut: addDays(monday, 3), changeIn: addDays(monday, 7), changeOut: addDays(monday, 10) };
    }
  }
  throw new Error("the rows hold no place for the walk");
}

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, javaScriptEnabled: !noJs });
const page = await context.newPage();
const problems = new Set();
page.on("console", (m) => (m.type() === "error" ? problems.add(`console: ${m.text()}`) : null));
page.on("pageerror", (e) => problems.add(`page error: ${e.message}`));
page.on("requestfailed", (r) => problems.add(`request failed: ${r.url()}`));
page.on("request", (r) => (new URL(r.url()).origin !== new URL(base).origin && !r.url().startsWith("data:") ? problems.add(`left the stack: ${r.url()}`) : null));

/** With scripts off the walk is the proof; a picture is kept only of the pages a script would have dressed. */
const NO_JS_KEEPS = new Set(["home", "results", "property", "review", "payment", "confirmation", "booking-change-form", "booking-change"]);

async function shot(name) {
  if (noJs && !NO_JS_KEEPS.has(name)) return console.log(`${name}  reached`);
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: width < 500 ? 844 : 900 });
    // Walk down the page so every lazy photograph has loaded before the picture is taken: by the wheel, which works
    // with scripts off too.
    for (let turned = 0; turned < 40; turned++) {
      await page.mouse.wheel(0, 700);
      await page.waitForTimeout(40);
    }
    await page.mouse.wheel(0, -40000);
    await page.waitForLoadState("networkidle");
    const sideways = noJs ? 0 : await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    await page.screenshot({ path: join(out, `${name}-${width}.jpg`), fullPage: true, type: "jpeg", quality: 80 });
    console.log(`${name}-${width}.jpg  sideways ${sideways}px`);
  }
  await page.setViewportSize({ width: 1280, height: 900 });
}
const go = (path) => page.goto(`${base}${path}`, { waitUntil: "networkidle" });
const click = async (locator) => Promise.all([page.waitForLoadState("networkidle"), locator.first().click()]);

try {
  const t = await target();
  await go("/login");
  await shot("sign-in");
  // The cookie notice is answered once, as a visitor would, so it is in the first picture and not over every one.
  if (await page.locator(".cookie-notice button[value=all]").count()) {
    await click(page.locator(".cookie-notice button[value=all]"));
    await page.waitForTimeout(400);
  }
  await go("/");
  await shot("home");
  await go(`/search?city=${t.city}&checkIn=${t.checkIn}&checkOut=${t.checkOut}&adults=2`);
  await shot("results");
  await go(`/stays/${t.stayId}?checkIn=${t.checkIn}&checkOut=${t.checkOut}&adults=2`);
  await shot("property");

  // Sign in from the page, and come back to it.
  await click(page.locator('.header-actions a[href*="/login"]'));
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', password);
  await click(page.locator('form[action$="/login"] button[type="submit"]'));
  if (!page.url().includes(`/stays/${t.stayId}`)) throw new Error(`signing in did not come back to the place: ${page.url()}`);

  await click(page.locator(".ls-rate .btn--primary"));
  await shot("review");
  await click(page.locator('button:has-text("Continue to payment")'));
  if (!page.url().includes("/book/pay")) throw new Error(`the review step did not reach payment: ${page.url()}`);
  // Another card, typed in: its fields are under the choice.
  await page.locator('input[name="method"][value="new"]').check();
  await page.fill('input[name="number"]', "4242 4242 4242 4242");
  await page.fill('input[name="expMonth"]', "12");
  await page.fill('input[name="expYear"]', "2030");
  await page.fill('input[name="cvc"]', "123");
  await shot("payment");
  await click(page.locator('.ls-pay button[type="submit"]'));
  if (!/\/bookings\/LS-\d+\/confirmed/.test(page.url())) throw new Error(`paying did not confirm a booking: ${page.url()}`);
  const bookingId = /\/bookings\/(LS-\d+)\//.exec(page.url())[1];
  await shot("confirmation");

  await go("/bookings");
  await shot("bookings");
  await go(`/bookings/${bookingId}`);
  await shot("booking");
  await go(`/bookings/${bookingId}/change`);
  await shot("booking-change-form");
  if (noJs) {
    await page.fill('input[name="checkIn"]', t.changeIn);
    await page.fill('input[name="checkOut"]', t.changeOut);
  } else {
    // The date range is the kit's picker: set the fields it keeps, as its own calendar does.
    await page.evaluate(({ a, b }) => {
      document.querySelector('input[name="checkIn"]').value = a;
      document.querySelector('input[name="checkOut"]').value = b;
    }, { a: t.changeIn, b: t.changeOut });
  }
  await click(page.locator('.ls-change button[type="submit"]'));
  if (!page.url().includes("/change/confirm")) throw new Error(`the change form did not reach its quote: ${page.url()}`);
  await shot("booking-change");
  await go(`/bookings/${bookingId}/cancel`);
  await shot("booking-cancel");
  await go("/help/cancellation");
  await shot("policy");
  await go("/offers");
  await shot("offers");
  await go("/destinations");
  await shot("destinations");
  await go("/account");
  await shot("profile");
  await go("/account/payment-methods");
  await shot("payment-methods");
  await go("/nowhere");
  await shot("not-found");
  console.log(`walked: booked ${bookingId} at ${t.stayId}, ${t.checkIn} to ${t.checkOut}${noJs ? ", scripts off" : ""}`);
} catch (err) {
  console.error(`screens: ${err.message}`);
  await page.screenshot({ path: join(out, "failed.jpg"), fullPage: true, type: "jpeg", quality: 80 }).catch(() => {});
  process.exitCode = 1;
} finally {
  if (problems.size) console.log([...problems].join("\n"));
  await browser.close();
}
