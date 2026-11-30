#!/usr/bin/env node
/**
 * screens — walks Thistlecombe Tables in a real browser as a diner would, and keeps a picture of every step at two
 * widths: what a reviewer looks at to judge the site, and the proof that the booking flow can be walked end to end.
 *
 *   node tools/dev-site.mjs tables --port 18380          # prints the site's address
 *   node apps/tables/tools/screens.mjs --base http://localhost:18380/w/<id>/tables --playwright /path/to/playwright/index.mjs \
 *        [--out apps/tables/docs/screens] [--no-js] [--seed 4242]
 *
 * The walk, by clicking and typing as a person does: the home page's search (a city, a Friday, 19:30, two guests),
 * the results, a free time under a restaurant, its page (top, and its menu), "Hold this table", the hold (an
 * occasion and a note), the payment with a saved card, the confirmation, the reservations list, the reservation,
 * a change to a larger party (the new table and the money, then confirmed with the saved card), the cancellation
 * (what comes back, then confirmed), the waitlists, a help page, the profile, the saved cards, a page that is not
 * there, and the sign-in page. Each is kept as <name>-1280.jpg and <name>-390.jpg (whole pages). With --no-js the
 * same walk is made with scripts off, into <out>/no-js: every step must still be reachable by links and forms.
 *
 * The persona is one of the rows' own with an account here and a first card that pays. Prints one line a picture,
 * with how far the page scrolls sideways at that width (0 is right), and at the end anything the browser complained
 * of. Exits 1 if a step could not be walked. Playwright is not a dependency of this repository.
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
const out = resolve(opt("out", join(ROOT, "apps", "tables", "docs", "screens")), noJs ? "no-js" : "");
const playwrightPath = opt("playwright", process.env.PLAYWRIGHT ?? "");
if (!base || !playwrightPath) {
  console.error("usage: node apps/tables/tools/screens.mjs --base <site url> --playwright <path to playwright/index.mjs> [--out dir] [--no-js] [--seed n]");
  process.exit(2);
}
const { chromium } = await import(pathToFileURL(resolve(playwrightPath)).href);
mkdirSync(out, { recursive: true });

/** A diner with an account here whose first card pays, and a restaurant that asks a busy-hour deposit, from the rows. */
async function target() {
  const { cujV2, tablesRules } = await import(pathToFileURL(join(ROOT, "packages", "scenarios", "dist", "index.js")).href);
  const rows = cujV2.generate(Number(opt("seed", "4242")));
  const roles = rows.tables.personaRoles;
  const persona = rows.personas.find((p) => roles[p.id] === "clean" && p.cards[0]?.behaviour === "ok");
  const faulted = new Set(rows.tables.faults.map((f) => f.restaurantId));
  const restaurant = rows.tables.restaurants.find((r) => r.city === "Velmora" && !faulted.has(r.id) && r.policy.deposits.some((d) => d.trigger === "prime-time" && d.days.includes("friday")) && r.policy.maxOnlineParty >= 6);
  const rule = restaurant.policy.deposits.find((d) => d.trigger === "prime-time");
  return { persona, restaurant, date: "2027-04-16", time: rule.from, tablesRules };
}

const { persona, restaurant, date, time } = await target();
const browser = await chromium.launch();
const problems = new Set();
let failed = false;

async function shoot(page, name, o = {}) {
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: width < 600 ? 844 : 900 });
    await page.mouse.move(1, 1);
    // A whole-page picture shows every photograph: the lazy ones are asked for now, and waited for.
    await page.evaluate(() => document.querySelectorAll("img[loading=lazy]").forEach((i) => { i.loading = "eager"; }));
    await page.waitForLoadState("networkidle");
    await page.evaluate(async () => {
      await Promise.all([...document.images].map((img) => (img.complete ? null : new Promise((r) => { img.onload = img.onerror = r; }))));
    });
    await page.evaluate((id) => (id ? document.getElementById(id)?.scrollIntoView() : window.scrollTo(0, 0)), o.anchor ?? null);
    await page.waitForTimeout(300);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    const file = join(out, `${name}-${width}.jpg`);
    await page.screenshot({ path: file, fullPage: !o.anchor, type: "jpeg", quality: 72 });
    console.log(`${name} ${width} overflow=${overflow} ${file}`);
    if (overflow > 0) problems.add(`${name} scrolls sideways by ${overflow}px at ${width}`);
  }
  await page.setViewportSize({ width: 1280, height: 900 });
}

async function step(label, run) {
  try {
    await run();
  } catch (err) {
    failed = true;
    console.error(`FAILED at ${label}: ${err.message.split("\n")[0]}`);
    throw err;
  }
}

const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, javaScriptEnabled: !noJs });
const page = await context.newPage();
page.on("console", (m) => (m.type() === "error" ? problems.add(`console: ${m.text()}`) : null));
page.on("pageerror", (e) => problems.add(`page error: ${e.message}`));
page.on("requestfailed", (r) => (r.failure()?.errorText?.includes("ERR_ABORTED") ? null : problems.add(`request failed: ${r.url()}`)));
const expectText = async (text) => {
  if (!(await page.getByText(text, { exact: false }).first().isVisible())) throw new Error(`"${text}" is not on ${page.url()}`);
};

try {
  await step("sign-in page", async () => {
    await page.goto(`${base}/login`);
    await shoot(page, "sign-in");
    await page.fill("input[name=email]", persona.email);
    await page.fill("input[name=password]", persona.password);
    await page.click("main form button[type=submit]");
    await page.waitForURL(`${base}/`);
  });
  await step("home and its search", async () => {
    // The cookie notice is answered once, as a visitor would.
    const accept = page.locator("form.cookie-notice button[value=all]");
    if (await accept.count()) await accept.click();
    if (noJs) await page.waitForURL(`${base}/`);
    await shoot(page, "home");
    await page.selectOption(".tt-hero__search select[name=where]", restaurant.city);
    await page.fill(".tt-hero__search input[name=date]", date);
    await page.selectOption(".tt-hero__search select[name=time]", time);
    await page.selectOption(".tt-hero__search select[name=partySize]", "2");
    await page.click(".tt-hero__search button[type=submit]");
    await page.waitForURL(/\/restaurants\?/);
    await expectText(restaurant.name);
  });
  await step("results", async () => {
    await shoot(page, "results");
    await page.click(`article[data-id="${restaurant.id}"] a.tt-slot:text-is("${time}")`);
    await page.waitForURL(new RegExp(`/restaurants/${restaurant.id}\\?`));
  });
  await step("the restaurant", async () => {
    await shoot(page, "restaurant-top", { anchor: "main" });
    await shoot(page, "restaurant-menu", { anchor: "menu" });
    await shoot(page, "restaurant");
    await page.locator(".tt-offer form button").first().click();
    await page.waitForURL(/\/hold\/hold_/);
  });
  await step("the hold", async () => {
    await expectText("held for you");
    await page.selectOption("select[name=occasion]", "birthday");
    await page.fill("textarea[name=note]", "A quiet table, if you have one.");
    await shoot(page, "review");
    await page.click("form.tt-flow-form button[type=submit]");
    await page.waitForURL(/\/hold\/hold_[0-9a-f]+\/pay/);
  });
  await step("payment", async () => {
    await shoot(page, "payment");
    await page.click("form.tt-flow-form button[type=submit]");
    await page.waitForURL(/\/reservations\/TC-\d+\/confirmed/);
    await expectText("You have a table");
  });
  const id = /TC-\d+/.exec(page.url())?.[0];
  await step("confirmation", async () => {
    await shoot(page, "confirmation");
    await page.getByRole("link", { name: "View the reservation" }).click();
    await page.waitForURL(new RegExp(`/reservations/${id}$`));
  });
  await step("the reservation", async () => {
    await shoot(page, "reservation");
    await page.getByRole("link", { name: "Change the table" }).click();
    await page.waitForURL(/\/change/);
  });
  await step("the change", async () => {
    await page.selectOption("select[name=partySize]", "4");
    if (!noJs) await page.waitForTimeout(600);
    await shoot(page, "change");
    await page.getByRole("button", { name: "See the new table and its price" }).click();
    await page.waitForURL(/\/change\/review\?hold=/);
    await shoot(page, "change-review");
    await page.click("form.tt-flow-form button[type=submit]");
    await page.waitForURL(new RegExp(`/reservations/${id}\\?changed=1`));
    await expectText("Your reservation is changed");
    await shoot(page, "reservation-changed");
  });
  await step("the cancellation", async () => {
    await page.getByRole("link", { name: "Cancel the reservation" }).click();
    await page.waitForURL(/\/cancel$/);
    await shoot(page, "cancel");
    await page.click(`main form button[type=submit]`);
    await page.waitForURL(new RegExp(`/reservations/${id}\\?cancelled=1`));
    await expectText("Your reservation is cancelled");
  });
  await step("the account", async () => {
    await page.goto(`${base}/reservations?show=past`);
    await shoot(page, "reservations");
    await page.goto(`${base}/reservations/waitlist`);
    await shoot(page, "waitlist");
    await page.goto(`${base}/account`);
    await shoot(page, "profile");
    await page.goto(`${base}/account/payment-methods`);
    await shoot(page, "payment-methods");
  });
  await step("help and the rest", async () => {
    await page.goto(`${base}/help/deposits`);
    await shoot(page, "help");
    await page.goto(`${base}/collections/tasting-menus`);
    await shoot(page, "collection");
    await page.goto(`${base}/no-such-page`);
    await shoot(page, "not-found");
  });
} catch {
  // The failing step said so.
}
await browser.close();
if (problems.size) console.log(`\nthe browser noticed:\n${[...problems].join("\n")}`);
process.exit(failed ? 1 : 0);
