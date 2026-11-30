#!/usr/bin/env node
/**
 * screens — walks Tallowmere Air in a real browser, as a traveller would, and keeps a picture of every page at two
 * widths: what a reviewer looks at to judge the site, and the proof that the booking flow and a trip's changes can
 * be walked.
 *
 *   DATABASE_URL=… node tools/dev-site.mjs air --port 18360     # prints the site's address
 *   node apps/air/tools/screens.mjs --base http://localhost:18360/w/<id>/air --playwright /path/to/playwright/index.mjs \
 *        [--out apps/air/docs/screens] [--no-js] [--widths 1280,390]
 *
 * The walk, signed in as personas the rows give a role (seed 4242): home, results (a round trip, the flights out),
 * the fare choice, passengers, seats, extras, review, payment, the confirmation, my trips, a trip, the change flow
 * (a later flight's search and its confirmation page, not confirmed), cancelling (the page before the button), a
 * disrupted trip, flight status, a policy page, the help centre, the fares, Tailwind, the destinations, the account,
 * the sign-in page and a page that is not there. Each is saved as <NN>-<name>-<width>.jpg.
 *
 * Prints one line a picture, with how far the page scrolls sideways (0 is right), and at the end anything the
 * browser complained of. Exits 1 if a step could not be walked.
 */
import { mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { cujV2 } from "../../../packages/scenarios/dist/index.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const argv = process.argv.slice(2);
const opt = (name, fallback) => {
  const at = argv.indexOf(`--${name}`);
  return at >= 0 && argv[at + 1] !== undefined ? argv[at + 1] : fallback;
};
const base = (opt("base", "") || "").replace(/\/$/, "");
const noJs = argv.includes("--no-js");
const out = resolve(opt("out", join(ROOT, "apps", "air", "docs", "screens")), noJs ? "no-js" : "");
const widths = opt("widths", "1280,390").split(",").map(Number);
const playwrightPath = opt("playwright", process.env.PLAYWRIGHT ?? "");
if (!base || !playwrightPath) {
  console.error("usage: node apps/air/tools/screens.mjs --base <site url> --playwright <path to playwright/index.mjs> [--out dir] [--no-js] [--widths 1280,390]");
  process.exit(2);
}
const { chromium } = await import(pathToFileURL(playwrightPath).href);
mkdirSync(out, { recursive: true });

// Who walks: a traveller with nothing booked and a card that works, one with a Standard trip to change, one whose flight is cancelled.
const rows = cujV2.generate(4242);
const role = (r, test = () => true) => rows.personas.find((p) => rows.air.personaRoles[p.id] === r && test(p));
const booker = role("clean", (p) => p.cards[0]?.behaviour === "ok" && p.household.length > 0) ?? role("clean", (p) => p.cards[0]?.behaviour === "ok");
const changer = role("upcoming-standard");
const disrupted = role("disrupted");
const tripOf = (p) => rows.air.trips.find((t) => t.email === p.email && t.status === "confirmed" && t.itineraries[0].date > rows.air.clock.today);
const changeTrip = tripOf(changer);
const disruptedTrip = rows.air.trips.find((t) => t.email === disrupted.email && t.status === "confirmed");

const complaints = [];
let failed = false;
const browser = await chromium.launch();

for (const width of widths) {
  const context = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, javaScriptEnabled: !noJs, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.on("pageerror", (e) => complaints.push(`${width}: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && !/status of (4|5)\d\d/.test(m.text()) && complaints.push(`${width}: ${m.text()}`));
  let n = 0;
  const shot = async (name) => {
    await page.waitForLoadState("networkidle");
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 700) {
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 40));
      }
      window.scrollTo(0, 0);
    });
    await page.waitForLoadState("networkidle");
    const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    const file = join(out, `${String(++n).padStart(2, "0")}-${name}-${width}.jpg`);
    await page.screenshot({ path: file, fullPage: true, type: "jpeg", quality: 72 });
    console.log(`${file.replace(`${ROOT}/`, "")}  sideways=${sideways}`);
    if (sideways > 0) failed = true;
  };
  const go = async (path) => {
    const res = await page.goto(`${base}${path}`);
    return res?.status() ?? 0;
  };
  const signIn = async (p) => {
    await context.clearCookies();
    await go(`/login`);
    await page.fill('input[name="email"]', p.email);
    await page.fill('input[name="password"]', p.password);
    await page.click('form.form button[type="submit"]');
    await page.waitForLoadState("networkidle");
    const consent = await page.$('form.cookie-notice button[value="necessary"]');
    if (consent) {
      await consent.click();
      await page.waitForLoadState("networkidle");
    }
  };
  const step = async (name, run) => {
    try {
      await run();
    } catch (err) {
      failed = true;
      console.error(`${width}: ${name} could not be walked: ${err.message.split("\n")[0]}`);
    }
  };

  await step("home", async () => {
    await context.clearCookies();
    await go("/");
    await shot("home");
  });
  await signIn(booker);
  const home = rows.air.airports.find((a) => a.city === booker.homeCity)?.code ?? "VLM";
  const away = home === "TSL" ? "VLM" : "TSL";
  const kids = booker.household.filter((h) => h.relation === "child");
  await step("booking", async () => {
    await go(`/flights?from=${home}&to=${away}&depart=2027-03-19&return=2027-03-22&trip=return&adults=${1 + booker.household.filter((h) => h.relation === "partner").length}&children=${kids.filter((k) => k.birthDate <= "2025-03-19").length}&infants=${kids.filter((k) => k.birthDate > "2025-03-19").length}`);
    await shot("results");
    await page.click('.tm-offer >> nth=0 >> a[data-fare="standard"]');
    await page.waitForLoadState("networkidle");
    await page.click('.tm-offer >> nth=0 >> a[data-fare="standard"]');
    await page.waitForLoadState("networkidle");
    await shot("fare");
    await page.click('form.tm-fareform button[type="submit"]');
    await page.waitForLoadState("networkidle");
    const people = [{ name: booker.name, birthDate: booker.birthDate }, ...booker.household.filter((h) => h.relation === "partner"), ...kids.filter((k) => k.birthDate <= "2025-03-19"), ...kids.filter((k) => k.birthDate > "2025-03-19")];
    for (const [i, person] of people.entries()) {
      await page.fill(`input[name="p${i + 1}name"]`, person.name);
      await page.fill(`input[name="p${i + 1}born"]`, person.birthDate);
    }
    await shot("passengers");
    await page.click('form.tm-pax button[type="submit"]');
    await page.waitForLoadState("networkidle");
    for (let i = 0; i < 2; i++) {
      const free = await page.$('button[name="pick"].tm-seat--standard');
      if (!free) break;
      await free.click();
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(noJs ? 0 : 500);
    }
    await shot("seats");
    await page.click('form.tm-step-actions button[type="submit"]');
    await page.waitForLoadState("networkidle");
    await page.selectOption('select[name="p1bags"]', "2");
    await shot("extras");
    await page.click('form.tm-extrasform button[type="submit"]');
    await page.waitForLoadState("networkidle");
    await shot("review");
    await page.click('button[formmethod="post"]');
    await page.waitForLoadState("networkidle");
    await shot("payment");
    // The card listed first may be one that fails: the page says so, and the next card is chosen.
    const methods = await page.$$eval('input[name="method"]', (els) => els.map((e) => e.value).filter((v) => v !== "new"));
    for (const method of methods) {
      await page.check(`input[name="method"][value="${method}"]`);
      await page.click('form.tm-pay button[type="submit"]');
      await page.waitForLoadState("networkidle");
      if (/\/confirmed$/.test(page.url())) break;
    }
    if (!/\/confirmed$/.test(page.url())) throw new Error("the booking was not made");
    await shot("confirmation");
    await go("/trips");
    await shot("trips");
  });
  await step("a trip", async () => {
    await signIn(changer);
    await go(`/trips/${changeTrip.id}`);
    await shot("trip");
    const later = new Date(`${changeTrip.itineraries[0].date}T00:00:00Z`);
    later.setUTCDate(later.getUTCDate() + 1);
    await go(`/trips/${changeTrip.id}/change?direction=outbound&date=${later.toISOString().slice(0, 10)}`);
    await shot("change-search");
    await page.click('form.tm-pick button[type="submit"]');
    await page.waitForLoadState("networkidle");
    await shot("change-confirm");
    await go(`/trips/${changeTrip.id}/bags`);
    await shot("change-bags");
    await go(`/trips/${changeTrip.id}/seats`);
    await shot("change-seats");
    await go(`/trips/${changeTrip.id}/cancel`);
    await shot("cancel");
    await go("/account");
    await shot("account");
    await go("/account/payment-methods");
    await shot("payment-methods");
  });
  await step("a disrupted trip", async () => {
    await signIn(disrupted);
    await go(`/trips/${disruptedTrip.id}`);
    await shot("trip-disrupted");
  });
  await step("pages anyone reads", async () => {
    await context.clearCookies();
    // The cookie notice is answered once, as a visitor would; the home page above shows it as it first appears.
    await go("/help");
    const consent = await page.$('form.cookie-notice button[value="necessary"]');
    if (consent) {
      await consent.click();
      await page.waitForLoadState("networkidle");
    }
    await go("/status?flight=TM302&date=2027-03-03");
    await shot("status");
    await go("/status");
    await shot("status-board");
    await go("/help/baggage");
    await shot("policy");
    await go("/help");
    await shot("help");
    await go("/fares");
    await shot("fares");
    await go("/tailwind");
    await shot("tailwind");
    await go("/destinations");
    await shot("destinations");
    await go("/login");
    await shot("sign-in");
    await go("/signup");
    await shot("sign-up");
    await go("/no-such-page");
    await shot("not-found");
  });
  await context.close();
}

await browser.close();
if (complaints.length) console.log(`\nthe browser complained:\n${complaints.join("\n")}`);
process.exit(failed ? 1 : 0);
