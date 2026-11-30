#!/usr/bin/env node
/**
 * screens — walks Calvenor Health in a real browser, as a patient would, and keeps a picture of every page at two
 * widths: what a reviewer looks at to judge the site, and the proof that the whole booking flow can be walked.
 *
 *   node tools/dev-site.mjs care --port 18400          # prints the site's address
 *   node apps/care/tools/screens.mjs --base http://localhost:18400/w/<id>/care \
 *        [--out apps/care/docs/screens] [--no-js] [--only home,results] [--playwright /path/to/playwright/index.mjs]
 *
 * The walk, each step a link followed or a form filled and sent: home, find care, sign in, home signed in, a
 * clinician, a clinic, a time chosen (the review: the estimate), the payment step (a saved card), the confirmation,
 * the appointments, the appointment, moving it (a new time chosen), cancelling it (free); then, as other patients,
 * the cancel step of a visit inside the late-fee window, prescriptions with a refill requested, coverage and
 * referrals, family; and the help centre, a help page, insurance, the clinics, a page that is not there. The
 * patients are read off the scenario's own rows at the seed (4242 unless --seed), so a fresh workspace walks the
 * same. Each picture is <name>-1280.jpg and <name>-390.jpg. With --no-js the same walk is made with scripts off
 * (forms and links only), into <out>/no-js: every step must still be reachable.
 *
 * Prints one line a picture, with how far the page scrolls sideways at that width (0 is right), and at the end
 * anything the browser complained of (a failed request, a console error, a request that left the stack). Exits 1 if
 * a step could not be walked.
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
const only = new Set((opt("only", "") || "").split(",").filter(Boolean));
const out = resolve(opt("out", join(ROOT, "apps", "care", "docs", "screens")), noJs ? "no-js" : "");
const playwrightPath = opt("playwright", process.env.PLAYWRIGHT ?? "/workspaces/oramono/node_modules/playwright/index.mjs");
if (!base) {
  console.error("usage: node apps/care/tools/screens.mjs --base <site url> [--out dir] [--no-js] [--only a,b] [--playwright <path to playwright/index.mjs>]");
  process.exit(2);
}
const { chromium } = await import(pathToFileURL(resolve(playwrightPath)).href);
const WIDTHS = (opt("widths", "1280,390") || "").split(",").map(Number);
mkdirSync(out, { recursive: true });

/** The patients the walk signs in as, read off the scenario's rows: each has the history its pages need. */
async function cast() {
  const { cujV2 } = await import(pathToFileURL(join(ROOT, "packages", "scenarios", "dist", "index.js")).href);
  const g = cujV2.generate(Number(opt("seed", "4242")));
  const role = (r, test = () => true) => g.personas.find((p) => g.care.personaRoles[p.id] === r && test(p));
  const booker = role("clean", (p) => p.cards[0]?.behaviour === "ok");
  const late = role("upcoming-inside-24h", (p) => g.care.appointments.some((a) => a.accountEmail === p.email && a.status === "booked" && a.visitType === "in-person")) ?? role("upcoming-inside-24h");
  return {
    rows: g.care,
    booker,
    regular: g.care.anchors[booker.homeCity].familyRegular,
    clinic: g.care.clinics.find((c) => c.city === booker.homeCity).id,
    late,
    lateAppointment: g.care.appointments.filter((a) => a.accountEmail === late.email && a.status === "booked").sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`))[0],
    refills: role("refill-due"),
    parent: role("parent"),
    // Two appointments ahead, a prescription and a child: the account a returning patient has.
    member: g.personas.find((p) => g.care.appointments.filter((a) => a.accountEmail === p.email && a.status === "booked").length >= 2 && g.care.dependants.some((d) => d.accountEmail === p.email)) ?? role("twins"),
  };
}

const c = await cast();
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, javaScriptEnabled: !noJs });
const page = await context.newPage();
const problems = new Set();
page.on("console", (m) => (m.type() === "error" ? problems.add(`console: ${m.text()}`) : null));
page.on("pageerror", (e) => problems.add(`page error: ${e.message}`));
page.on("requestfailed", (r) => problems.add(`request failed: ${r.url()}`));
page.on("request", (r) => (new URL(r.url()).origin !== new URL(base).origin && !r.url().startsWith("data:") ? problems.add(`left the stack: ${r.url()}`) : null));

async function shot(name) {
  if (only.size && !only.has(name)) return;
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: width < 500 ? 844 : 900 });
    // Opened afresh at this width, as a phone would open it: the scripts dress the page for the width they start at.
    if (WIDTHS.length > 1 || width < 500) await page.reload({ waitUntil: "networkidle" });
    // From the top, whatever anchor the address names: a full-page picture of a page scrolled half-way repeats its sticky header.
    if (!noJs) await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(150);
    const sideways = noJs ? 0 : await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    await page.screenshot({ path: join(out, `${name}-${width}.jpg`), fullPage: true, type: "jpeg", quality: 72 });
    console.log(`${name}-${width}.jpg  ${page.url().replace(base, "")}  sideways ${sideways}px`);
  }
  await page.setViewportSize({ width: 1280, height: 900 });
}
const go = (path) => page.goto(`${base}${path}`, { waitUntil: "networkidle" });
/** Follows a form's submit and waits for the page it leads to. */
const submit = async (locator) => {
  await Promise.all([page.waitForLoadState("networkidle"), page.waitForNavigation({ waitUntil: "networkidle" }), locator.click()]);
};
async function signIn(p) {
  await go(`/login`);
  await page.fill("#f-email", p.email);
  await page.fill("#f-password", p.password);
  await submit(page.locator("form.form button[type=submit]"));
  await answerCookies();
}
async function signOut() {
  await page.context().clearCookies();
}
async function answerCookies() {
  const accept = page.locator("form.cookie-notice button[value=all]");
  if (!(await accept.count())) return;
  // With scripts on the notice is answered in place; with them off the form posts and comes back.
  if (noJs) await submit(accept);
  else {
    await accept.click();
    await page.waitForTimeout(400);
  }
}
function step(ok, what) {
  if (!ok) {
    console.error(`could not walk: ${what} (at ${page.url()})`);
    process.exitCode = 1;
  }
  return ok;
}

// Visitors.
await go("/");
await shot("home");
await answerCookies();
await go("/find?specialty=family-medicine&city=" + encodeURIComponent(c.booker.homeCity));
await shot("results");
await go("/find?specialty=cardiology&city=" + encodeURIComponent(c.booker.homeCity) + "&language=Vietnamese&weekday=sun");
await shot("results-empty");
await go(`/clinics/${c.clinic}`);
await shot("clinic");
await go("/clinics");
await shot("clinics");
await go("/insurance");
await shot("insurance");
await go("/help");
await shot("help");
await go("/help/cancellations");
await shot("help-topic");
await go("/no-such-page");
await shot("not-found");
await go("/login");
await shot("sign-in");

// The booking flow, from the clinician's page.
await signIn(c.booker);
await go(`/clinicians/${c.regular}?visit=video-consult~video`);
await shot("provider");
const slot = page.locator("button.cv-time").first();
if (step((await slot.count()) > 0, "a free time on the clinician's page")) {
  await submit(slot);
  await shot("review");
  const toPay = page.locator("form.cv-flow-actions button[type=submit]");
  if (step((await toPay.count()) > 0, "the review's next step")) {
    await submit(toPay);
    await shot("payment");
    await submit(page.locator("form.cv-pay button[type=submit]"));
    step(/\/appointments\/apt_\d+\/booked/.test(page.url()), "the confirmation");
    await shot("confirmation");
    const id = /\/appointments\/(apt_\d+)/.exec(page.url())?.[1];
    await go("/appointments");
    await shot("appointments");
    await go(`/appointments/${id}`);
    await shot("appointment");
    await go(`/appointments/${id}/reschedule`);
    await shot("reschedule");
    const later = page.locator("button.cv-time").first();
    if (step((await later.count()) > 0, "a time to move to")) {
      await submit(later);
      step(/moved=1/.test(page.url()), "the appointment moved");
      await shot("moved");
    }
    await go(`/appointments/${id}/cancel`);
    await shot("cancel-free");
    await submit(page.locator("form.cv-cancel button[type=submit]"));
    step(/cancelled=1/.test(page.url()), "the appointment cancelled");
    await shot("cancelled");
  }
}
await go("/coverage");
await shot("coverage");
await go("/account");
await shot("profile");
await go("/account/payment-methods");
await shot("payment-methods");

// A visit inside the late-fee window: its cancel step, the fee stated and to be accepted.
await signOut();
await signIn(c.late);
await go(`/appointments/${c.lateAppointment.id}/cancel`);
step((await page.locator("input[name=acceptFee]").count()) > 0, "the late fee's acceptance");
await shot("cancel-fee");

// Prescriptions: a refill requested from the page.
await signOut();
await signIn(c.refills);
await go("/prescriptions");
await shot("prescriptions");
const form = page.locator("form.cv-refill-form").first();
if (step((await form.count()) > 0, "a prescription that can be refilled")) {
  const select = form.locator("select[name=pharmacyId]");
  const value = await select.locator("option").nth(1).getAttribute("value");
  await select.selectOption(value);
  await submit(form.locator("button[type=submit]"));
  step(/requested=rfl_/.test(page.url()), "the refill requested");
  await shot("refill-requested");
}

// A returning patient with a child: home with what is booked, and the family's appointments.
await signOut();
await signIn(c.member);
await go("/");
await shot("home-signed-in");
await go("/appointments");
await shot("appointments-upcoming");
await go("/appointments?show=past");
await shot("appointments-past");

// A parent's family.
await signOut();
await signIn(c.parent);
await go("/family");
await shot("family");
await go("/");
await shot("home-parent");

await browser.close();
for (const p of problems) console.log(`problem: ${p}`);
