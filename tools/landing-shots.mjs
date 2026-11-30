#!/usr/bin/env node
/**
 * landing-shots — the pictures of the current benchmark's sites that benchme's front page shows: each site's front
 * page as a person sees it, and the few other pages the front page's doors section shows. Taken from a running stack
 * in a real browser, written as WebP into apps/gateway/brand/sites with a manifest.json that lists them; the gateway
 * serves them from there (apps/gateway/src/landing/page-files.ts). Run it again whenever the sites change.
 *
 *   DATABASE_URL=postgres://… node tools/dev-site.mjs market air stays tables tickets care --port 18540
 *   node tools/landing-shots.mjs --base http://localhost:18540 --playwright /path/to/playwright/index.mjs \
 *        [--operator-key <the stack's>] [--seed 4242] [--only stays,market] [--from market=<a site's address>] \
 *        [--forget tables,tickets]
 *
 * It mints a workspace of cuj-v2 at the seed on the stack (with the operator key, if given, so it is never rate
 * limited), opens each site's front page at 1280 × 800 (on --base itself, whatever public address the stack answers
 * with), declines the optional cookies where a site asks, and keeps
 * the first screen. `--only` takes some sites and keeps the manifest's other entries as they are (take only the sites
 * whose pages are built: a site left out is drawn on the front page, not pictured); `--from` takes a site's pictures
 * from another address (another stack serving a newer version of it); `--forget` drops a site's pictures. Every
 * request stays on the stack: a page that asks another host for anything is reported, and the picture is still taken.
 *
 * Playwright is not a dependency of this repository: point --playwright (or PLAYWRIGHT) at an installed copy. sharp
 * (already the repository's, for tools/fetch-images.mjs) writes the WebP.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import sharp from "sharp";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "apps", "gateway", "brand", "sites");
const SCENARIO = "cuj-v2";
/** The size a page is opened at, and the size its picture is kept at: the front page shows it at most about 800 wide. */
const VIEWPORT = { width: 1280, height: 800 };
const KEPT = { width: 1024, height: 640 };
/** Pages beyond a site's front page that the front page shows: the pages door's results, the browser door's stay. */
const VIEWS = [
  { site: "stays", view: "results", page: "/search?city=Ostrand" },
  { site: "stays", view: "stay", page: "/stays/foxglove-lofts" },
];

const argv = process.argv.slice(2);
const opt = (name, fallback) => {
  const at = argv.indexOf(`--${name}`);
  return at >= 0 && argv[at + 1] !== undefined ? argv[at + 1] : fallback;
};
const many = (name) => argv.flatMap((a, i) => (a === `--${name}` && argv[i + 1] ? [argv[i + 1]] : []));
const base = (opt("base", "") || "").replace(/\/+$/, "");
const playwrightPath = opt("playwright", process.env.PLAYWRIGHT ?? "");
const operatorKey = opt("operator-key", process.env.OPERATOR_KEY ?? "");
const seed = Number(opt("seed", "4242"));
const only = opt("only", "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
const forget = opt("forget", "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
const from = Object.fromEntries(many("from").map((pair) => [pair.slice(0, pair.indexOf("=")), pair.slice(pair.indexOf("=") + 1).replace(/\/?$/, "/")]));
if (!base || !playwrightPath || !Number.isInteger(seed)) {
  console.error("usage: node tools/landing-shots.mjs --base <stack url> --playwright <path to playwright/index.mjs> [--operator-key K] [--seed 4242] [--only a,b] [--from site=<url>]");
  process.exit(2);
}

const { scenarios, sitesOf } = await import(pathToFileURL(join(ROOT, "packages", "scenarios", "dist", "index.js")).href);
const sites = sitesOf(scenarios.get(SCENARIO)).filter((key) => key !== "mail");
const wanted = (only.length ? sites.filter((s) => only.includes(s)) : sites).filter((s) => !forget.includes(s));

/** A workspace of the scenario on the stack: its sites' addresses. */
async function mint() {
  const res = await fetch(`${base}/api/workspaces`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(operatorKey ? { "x-benchme-operator-key": operatorKey } : {}) },
    body: JSON.stringify({ scenario: SCENARIO, seed }),
  });
  if (!res.ok) throw new Error(`minting a ${SCENARIO} workspace answered ${res.status}: ${await res.text()}`);
  const body = await res.json();
  return body.urls.apps;
}

const apps = await mint();
const { chromium } = await import(pathToFileURL(resolve(playwrightPath)).href);
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1, colorScheme: "light", reducedMotion: "reduce" });
const page = await context.newPage();
const problems = new Set();
page.on("pageerror", (e) => problems.add(`page error: ${e.message}`));
page.on("request", (r) => {
  const url = r.url();
  if (!url.startsWith("data:") && !url.startsWith(base) && !Object.values(from).some((f) => url.startsWith(new URL(f).origin))) problems.add(`left the stack: ${url}`);
});

/** Open a page, decline the optional cookies where the site asks, and keep its first screen as WebP. */
async function shoot(url, file) {
  await page.goto(url, { waitUntil: "networkidle", timeout: 60_000 });
  const decline = page.getByRole("button", { name: /only necessary/i });
  if (await decline.count()) {
    await decline.first().click();
    await page.waitForLoadState("networkidle");
  }
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  const png = await page.screenshot({ type: "png" });
  await sharp(png).resize(KEPT.width, KEPT.height).webp({ quality: 80, effort: 6 }).toFile(join(OUT, file));
  return { width: KEPT.width, height: KEPT.height };
}

mkdirSync(OUT, { recursive: true });
const manifestFile = join(OUT, "manifest.json");
const listed = existsSync(manifestFile) ? JSON.parse(readFileSync(manifestFile, "utf8")).pictures : [];
for (const p of listed.filter((p) => forget.includes(p.site))) rmSync(join(OUT, p.file), { force: true });
const kept = listed.filter((p) => !forget.includes(p.site));
const taken = [];
let failed = 0;
for (const site of wanted) {
  // A stack served behind a proxy answers with its public addresses: the same paths are opened on --base itself.
  const home = from[site] ?? (apps[site] ? new URL(`${new URL(apps[site]).pathname.replace(/\/?$/, "/")}`, base).href : undefined);
  if (!apps[site] && !from[site]) {
    console.error(`${site}: the stack does not serve it`);
    failed++;
    continue;
  }
  const shots = [{ view: "home", page: "/" }, ...VIEWS.filter((v) => v.site === site)];
  for (const s of shots) {
    const file = s.view === "home" ? `${site}.webp` : `${site}-${s.view}.webp`;
    try {
      const size = await shoot(new URL(s.page.replace(/^\//, ""), home).href, file);
      taken.push({ site, view: s.view, file, ...size, page: s.page });
      console.log(`${file}  ${s.page}`);
    } catch (e) {
      console.error(`${file}: ${e.message.split("\n")[0]}`);
      failed++;
    }
  }
}
await browser.close();

const replaced = new Set(taken.map((t) => `${t.site}/${t.view}`));
const pictures = [...kept.filter((k) => !replaced.has(`${k.site}/${k.view}`)), ...taken].sort((a, b) => sites.indexOf(a.site) - sites.indexOf(b.site) || a.file.localeCompare(b.file));
writeFileSync(manifestFile, `${JSON.stringify({ pictures }, null, 2)}\n`);
for (const p of problems) console.error(p);
process.exit(failed ? 1 : 0);
