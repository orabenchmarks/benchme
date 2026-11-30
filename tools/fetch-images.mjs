#!/usr/bin/env node
/**
 * fetch-images — CC0 / public-domain photographs for any app, bundled with the app, never hot-linked.
 *
 *   node tools/fetch-images.mjs <app> [<set>] [--only file1,file2] [--budget N]
 *   node tools/fetch-images.mjs --preview "<query>" [--source openverse|commons] [--edge N] [--budget N]
 *
 * An app lists its photographs in apps/<app>/tools/images.json and gets them in apps/<app>/public/img/;
 * an app with several sets (the shops' stores) lists each in apps/<app>/tools/images/<set>.json and gets
 * it in apps/<app>/public/img/<set>/. A list is:
 *
 *   [{ "file": "room-01", "query": "hotel room", "pick": 3, "source": "openverse", "edge": 1600 }]
 *
 * `pick` (default 0) is which CC0 / public-domain hit to take; `source` is "openverse" (the default) or
 * "commons" (Wikimedia Commons, the fallback); `edge` (default 1200, 600 to 2400) is the JPEG's long
 * edge in px, for the few photographs shown large. Each entry — or only the --only ones — is searched,
 * its hit downloaded, resized to `edge` on the long edge as a JPEG at quality 80 (upright, metadata
 * stripped) into <file>.jpg, and its provenance { file, source, creator, license, title, provider }
 * merged by `file` into manifest.json beside the photos; the entries of files not refetched are kept.
 * `source` is the photo's landing page and `license` is exactly "cc0" or "pdm": a hit under any other
 * license is never taken. A photo already on disk from the same landing page is left as it is (delete
 * the file to fetch it again, at a new `edge` for one).
 *
 * --preview is how a pick is chosen without guessing: it searches the same way, downloads every CC0 /
 * public-domain hit and writes contact sheets (20 hits a sheet, each cell labelled with its pick index,
 * its source's long edge and its license) into the cache, printing their paths.
 *
 * Commons serves renderings in a few standard widths and rations downloads of its originals (a burst of
 * them earns an HTTP 429 with a ten-minute Retry-After). So an entry asks for the smallest standard
 * width that covers its `edge` (the original only where it is narrower than that), which makes `edge`
 * part of the request: preview with the --edge the entry will carry, and the sheet shows the very
 * response the fetch will pick from. The sheet itself is drawn from 500 px renderings.
 *
 * A Commons `query` is its search syntax, and two operators are worth knowing. Only a few of a plain
 * search's 50 candidates are CC0 or public domain; `haswbstatement:P275=Q6938433` ("hotel room
 * haswbstatement:P275=Q6938433") asks for CC0 files alone, so all 50 count. And `intitle:` narrows by
 * file name: "intitle:Unsplash intitle:kitchen" finds the CC0 stock photographs imported under names
 * ending "(Unsplash)", which are large and well made. Commons has no daily quota, so prefer it when
 * Openverse's is short.
 *
 * Openverse's anonymous quota (20 requests a minute, 200 a day) is shared by every process and every
 * checkout on this machine, so nothing below lives in a checkout: the cache is
 * ~/.cache/benchme/fetch-images/ (or $BENCHME_IMAGE_CACHE). Each search response is cached in
 * <cache>/<source>/<sha1 of the request URL>.json and reused by every later run (changing `pick` costs
 * no request), API calls take turns at least 4 s apart machine-wide, and an HTTP 429 backs off 60 s,
 * then 120 s, up to three times before the entry fails. Every request really sent to an API appends a
 * line to <cache>/<source>/requests-<YYYY-MM-DD> (UTC), each run ends by telling stderr how many
 * Openverse requests this machine has made today, and a run refuses to send more than --budget
 * (default 40) of them. Downloads come from the image hosts and do not count against the API (a host
 * that answers 429 to a burst of them is asked again after 5 s, 20 s and 60 s); each is kept in
 * <cache>/downloads/, so a photo previewed is not downloaded again when it is fetched. The whole cache
 * can be deleted at any time, at the price of asking again.
 *
 * Prints one line per entry (ok / failed, license, title); exits 1 if any entry failed, 2 on bad input.
 */
import { createHash } from "node:crypto";
import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, relative } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import sharp from "sharp";
import { z } from "zod";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const USAGE = [
  "usage: node tools/fetch-images.mjs <app> [<set>] [--only file1,file2] [--budget N]",
  '       node tools/fetch-images.mjs --preview "<query>" [--source openverse|commons] [--edge N] [--budget N]',
].join("\n");

/** Sent with every request: Wikimedia asks API clients to say who they are. */
export const USER_AGENT = "benchme-image-fetch/1.0 (research; contact via github.com/orabenchmarks)";
/** At least 4 s between API calls, plus a margin for timer jitter between processes. */
const TURN_MS = 4_250;
const BACKOFF_S = [60, 120, 120];
/** A Retry-After longer than this means the daily quota is spent: waiting is pointless. */
const GIVE_UP_AFTER_S = 15 * 60;
/** An image host that answers 429 to a burst of downloads is asked again after these waits; one that names a longer Retry-After is not. */
const HOST_BACKOFF_S = [5, 20, 60];
/** The long edge of an entry that names none, and the range one may name. */
export const LONG_EDGE = 1200;
const MIN_EDGE = 600;
const MAX_EDGE = 2400;
/** A source under two thirds of the long edge asked for (800 px for 1200) is visibly soft, and the ok line says so. */
const SOFT_RATIO = 2 / 3;
/** The widths Commons renders. An entry asks for the smallest that covers its edge, so entries of one query share few cached responses. */
const COMMONS_WIDTHS = [500, 960, 1280, 1920, 3840];
/** What a contact sheet's cells are drawn from: under any entry's edge, so a preview never downloads what only a fetch needs. */
const PREVIEW_EDGE = 500;
/** Uncached Openverse requests one run may send unless --budget says otherwise: a fifth of the machine's day. */
export const DEFAULT_BUDGET = 40;
const OPENVERSE_DAILY_QUOTA = 200;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SOURCES = ["openverse", "commons"];
/** Openverse's license codes and Commons' LicenseShortName, lower-cased → the manifest's two marks. */
const LICENSES = new Map([
  ["cc0", "cc0"],
  ["pdm", "pdm"],
  ["public domain", "pdm"],
]);

const sha1 = (text) => createHash("sha1").update(text).digest("hex");

/** The machine-wide cache directory: outside every checkout, because the quota it protects is the machine's. */
export function cacheRoot(env = process.env) {
  return env.BENCHME_IMAGE_CACHE?.trim() || join(homedir(), ".cache", "benchme", "fetch-images");
}

/** Where an app's (or one of its sets') list, photographs and manifest live, under the checkout `repo`. */
export function layout(app, set = null, repo = REPO) {
  const tools = join(repo, "apps", app, "tools");
  const outDir = set ? join(repo, "apps", app, "public", "img", set) : join(repo, "apps", app, "public", "img");
  return { listPath: set ? join(tools, "images", `${set}.json`) : join(tools, "images.json"), outDir, manifestPath: join(outDir, "manifest.json") };
}

const listSchema = z
  .array(
    z
      .object({
        file: z.string().regex(SLUG, "must be a lowercase slug without an extension"),
        query: z.string().trim().min(1),
        pick: z.number().int().min(0).default(0),
        source: z.enum(SOURCES).default("openverse"),
        edge: z.number().int().min(MIN_EDGE).max(MAX_EDGE).default(LONG_EDGE),
      })
      .strict(),
  )
  .superRefine((list, ctx) => {
    const seen = new Set();
    list.forEach((e, i) => {
      if (seen.has(e.file)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [i, "file"], message: `"${e.file}" is listed twice` });
      seen.add(e.file);
    });
  });

const ENTITIES = new Map([
  ["amp", "&"],
  ["lt", "<"],
  ["gt", ">"],
  ["quot", '"'],
  ["apos", "'"],
  ["nbsp", " "],
]);

/** The text of an HTML fragment (Commons' metadata is HTML): tags dropped, entities decoded, whitespace collapsed, at most 200 characters. */
export function plain(value) {
  if (typeof value !== "string") return "";
  const text = value
    // StockSnap/Openverse send some creator names JavaScript-escape()d ("Micha%u0142%20Grosicki").
    .replace(/%u([0-9a-f]{4})/gi, (_m, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/%([0-9a-f]{2})/gi, (_m, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/<[^>]*>/g, " ")
    .replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (m, e) => {
      if (e[0] !== "#") return ENTITIES.get(e.toLowerCase()) ?? m;
      const cp = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : m;
    })
    .replace(/\s+/g, " ")
    .trim();
  return text.length > 200 ? `${text.slice(0, 199).trimEnd()}…` : text;
}

/** "cc0" or "pdm" for a CC0 / public-domain mark, null for any other license. */
export function normaliseLicense(raw) {
  return LICENSES.get(plain(raw).toLowerCase()) ?? null;
}

/**
 * The search request. An Openverse hit is the photo as its host has it, whatever `edge` is; Commons is
 * asked for its standard rendering at least `edge` wide, so there `edge` is part of the request, and
 * with it of the cache key (the request URL's hash).
 */
export function searchUrl(source, query, { edge = LONG_EDGE } = {}) {
  if (source === "openverse") {
    const url = new URL("https://api.openverse.org/v1/images/");
    url.search = new URLSearchParams({ q: query, license: "cc0,pdm", category: "photograph", page_size: "20", source: "stocksnap,wikimedia,flickr" }).toString();
    return url;
  }
  // 50 candidates, since only the CC0 / public-domain ones count; only the metadata the manifest needs.
  const url = new URL("https://commons.wikimedia.org/w/api.php");
  url.search = new URLSearchParams({
    action: "query",
    generator: "search",
    gsrnamespace: "6",
    gsrsearch: `${query} filetype:bitmap`,
    gsrlimit: "50",
    prop: "imageinfo",
    iiprop: "url|size|extmetadata",
    iiurlwidth: String(COMMONS_WIDTHS.find((w) => w >= edge) ?? COMMONS_WIDTHS.at(-1)),
    iiextmetadatafilter: "LicenseShortName|Artist|ObjectName",
    format: "json",
  }).toString();
  return url;
}

const openverseResult = z.object({
  url: z.string().url(),
  foreign_landing_url: z.string().url(),
  creator: z.string().nullish(),
  license: z.string(),
  title: z.string().nullish(),
  provider: z.string().nullish(),
  source: z.string().nullish(),
});

/** An Openverse search response's usable hits, in its order: { url, source, creator, license, title, provider }. */
export function openverseHits(body) {
  const { results } = z.object({ results: z.array(z.unknown()) }).parse(body);
  return results.flatMap((raw) => {
    const r = openverseResult.safeParse(raw);
    const license = r.success ? normaliseLicense(r.data.license) : null;
    if (!r.success || !license) return [];
    const { url, foreign_landing_url: source, creator, title, provider } = r.data;
    return [{ url, source, creator: plain(creator) || "Unknown", license, title: plain(title) || "Untitled", provider: provider ?? r.data.source ?? "openverse" }];
  });
}

const commonsPage = z.object({
  title: z.string(),
  index: z.number().optional(),
  imageinfo: z
    .array(
      z.object({
        url: z.string().url(),
        thumburl: z.string().url().optional(),
        descriptionurl: z.string().url(),
        width: z.number().optional(),
        height: z.number().optional(),
        extmetadata: z.record(z.object({ value: z.unknown() }).passthrough()).optional(),
      }),
    )
    .nonempty(),
});

/**
 * A Commons search response's hits that are CC0 or "Public domain", in search order. `url` is the
 * rendering asked for (the original where that is narrower); `longEdge`, when Commons gave the
 * original's size, is the most any `edge` could draw on.
 */
export function commonsHits(body) {
  const pages = z.object({ query: z.object({ pages: z.record(z.unknown()) }).optional() }).parse(body).query?.pages ?? {};
  return Object.values(pages)
    .flatMap((raw) => {
      const p = commonsPage.safeParse(raw);
      return p.success ? [p.data] : [];
    })
    .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
    .flatMap((p) => {
      const info = p.imageinfo[0];
      const meta = (key) => plain(info.extmetadata?.[key]?.value);
      const license = normaliseLicense(meta("LicenseShortName"));
      if (!license) return [];
      const title = meta("ObjectName") || p.title.replace(/^File:/, "").replace(/\.[^.]+$/, "");
      const longEdge = Math.max(info.width ?? 0, info.height ?? 0);
      return [{ url: info.thumburl ?? info.url, source: info.descriptionurl, creator: meta("Artist") || "Unknown", license, title, provider: "wikimedia", ...(longEdge ? { longEdge } : {}) }];
    });
}

/** A search response's usable hits, whichever source answered. */
function hitsOf(source, query, body) {
  try {
    return source === "openverse" ? openverseHits(body) : commonsHits(body);
  } catch {
    throw new Error(`${source} answered "${query}" in an unexpected shape`);
  }
}

let lastTurn = 0; // this process's latest API call

/**
 * Read-modify-write the machine-wide turn stamp (`.turn` in a source's cache directory) under an
 * exclusive `.turn.lock`; `next` maps the latest turn handed out to the new one, which is returned.
 */
async function updateTurn(dir, next) {
  mkdirSync(dir, { recursive: true });
  const lock = join(dir, ".turn.lock");
  const stamp = join(dir, ".turn");
  for (;;) {
    let fd;
    try {
      fd = openSync(lock, "wx");
    } catch (err) {
      if (err.code !== "EEXIST") throw err;
      // Another process holds it for a few milliseconds — or died holding it: break it after 10 s.
      try {
        if (Date.now() - statSync(lock).mtimeMs > 10_000) unlinkSync(lock);
      } catch {
        // released meanwhile
      }
      await delay(20 + Math.random() * 30);
      continue;
    }
    try {
      let latest = 0;
      try {
        latest = Number(readFileSync(stamp, "utf8")) || 0;
      } catch {
        // the first turn on this machine
      }
      if (latest > Date.now() + GIVE_UP_AFTER_S * 1000) latest = 0; // a stamp from a broken clock
      const value = next(latest);
      writeFileSync(stamp, String(value));
      return value;
    } finally {
      closeSync(fd);
      unlinkSync(lock);
    }
  }
}

/** Wait for this process's turn at an API: turns are TURN_MS apart across every process on the machine. */
async function takeTurn(dir, sleep) {
  const at = await updateTurn(dir, (latest) => Math.max(Date.now(), latest + TURN_MS, lastTurn + TURN_MS));
  lastTurn = at;
  if (at > Date.now()) await sleep(at - Date.now());
}

/** After a 429, nobody on this machine takes a turn before `until`. */
async function holdTurns(dir, until) {
  await updateTurn(dir, (latest) => Math.max(latest, until - TURN_MS));
}

/** A source's request log for the UTC day of `now`: one line per request really sent to its API. */
const counterFile = (cacheDir, source, now) => join(cacheDir, source, `requests-${now.toISOString().slice(0, 10)}`);

/** One more request is about to leave for `source`'s API. An append is atomic, so concurrent runs lose no line. */
function countRequest(cacheDir, source, query, now = new Date()) {
  const file = counterFile(cacheDir, source, now);
  mkdirSync(dirname(file), { recursive: true });
  appendFileSync(file, `${now.toISOString()}\t${query.replace(/\s+/g, " ")}\n`);
}

/** How many requests this machine has sent to `source`'s API today (UTC), from every checkout. */
export function requestsToday(source, { cacheDir = cacheRoot(), now = new Date() } = {}) {
  try {
    return readFileSync(counterFile(cacheDir, source, now), "utf8").split("\n").filter(Boolean).length;
  } catch {
    return 0;
  }
}

/** Thrown instead of sending an Openverse request the run's budget does not cover. */
export class BudgetError extends Error {}

/**
 * Write via a temp file beside the target (a rename must not cross file systems, and the cache may be
 * on another one), so a crash never leaves half a photo, half a manifest or half a cached response.
 */
function writeAtomic(path, data) {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = join(dirname(path), `.${basename(path)}.${process.pid}-${Math.random().toString(36).slice(2)}.tmp`);
  try {
    writeFileSync(tmp, data);
    renameSync(tmp, path);
  } catch (err) {
    rmSync(tmp, { force: true });
    throw err;
  }
}

/**
 * A search response: from the shared cache, else from the API in turn (cached once it succeeded).
 * `budget` is { limit, spent }: every Openverse request really sent — a retry after a 429 included —
 * spends one, and the request past the limit is refused with a BudgetError rather than sent.
 */
export async function search(source, query, { edge = LONG_EDGE, budget = null, cacheDir = cacheRoot(), fetchImpl = fetch, sleep = delay, log = (line) => console.error(line) } = {}) {
  const url = searchUrl(source, query, { edge });
  const dir = join(cacheDir, source);
  const file = join(dir, `${sha1(url.href)}.json`);
  if (existsSync(file)) {
    try {
      return JSON.parse(readFileSync(file, "utf8"));
    } catch {
      // unreadable: ask again
    }
  }
  for (let attempt = 0; ; attempt++) {
    if (source === "openverse" && budget) {
      if (budget.spent >= budget.limit) throw new BudgetError(`not searched: this run's budget of ${budget.limit} uncached Openverse request${budget.limit === 1 ? "" : "s"} is spent`);
      budget.spent += 1;
    }
    await takeTurn(dir, sleep);
    countRequest(cacheDir, source, query);
    const res = await fetchImpl(url, { headers: { "user-agent": USER_AGENT, accept: "application/json" }, signal: AbortSignal.timeout(30_000) });
    if (res.status === 429) {
      const retryAfter = Number(res.headers.get("retry-after")) || 0;
      if (attempt >= BACKOFF_S.length || retryAfter > GIVE_UP_AFTER_S) {
        const when = retryAfter ? `, retry after ${Math.ceil(retryAfter / 60)} min` : "";
        const fallback = source === "openverse" ? ', or set "source": "commons"' : "";
        throw new Error(`${source} is rate-limiting this machine (HTTP 429${when}) — run again later${fallback}`);
      }
      const wait = Math.max(BACKOFF_S[attempt], retryAfter);
      log(`  ${source} answered 429 — backing off ${wait} s`);
      await holdTurns(dir, Date.now() + wait * 1000);
      continue;
    }
    if (!res.ok) throw new Error(`${source} search answered HTTP ${res.status}`);
    const text = await res.text();
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      throw new Error(`${source} search answered something other than JSON`);
    }
    if (body?.error) throw new Error(`${source} search failed: ${plain(body.error.info ?? body.error.code ?? "unknown error")}`);
    writeAtomic(file, text);
    return body;
  }
}

/** The image's bytes, straight from its host (no API quota) — or from the cache, once any run has downloaded them. */
async function download(url, { cacheDir, fetchImpl, sleep }) {
  const file = join(cacheDir, "downloads", sha1(url));
  if (existsSync(file)) return readFileSync(file);
  let res;
  for (let attempt = 0; ; attempt++) {
    res = await fetchImpl(url, { headers: { "user-agent": USER_AGENT }, signal: AbortSignal.timeout(120_000) });
    const retryAfter = Number(res.headers.get("retry-after")) || 0;
    if (res.status !== 429) break;
    if (attempt >= HOST_BACKOFF_S.length || retryAfter > HOST_BACKOFF_S.at(-1)) {
      const when = retryAfter ? `, retry after ${Math.ceil(retryAfter / 60)} min` : "";
      throw new Error(`the image host is rate-limiting this machine (HTTP 429${when}) — run again later, or try another pick`);
    }
    await sleep(Math.max(HOST_BACKOFF_S[attempt], retryAfter) * 1000);
  }
  if (!res.ok) throw new Error(`the image host answered HTTP ${res.status} — try another pick`);
  // Flickr answers for a removed photo with a redirect to a grey placeholder.
  if (/photo_unavailable/i.test(res.url)) throw new Error("the photo was removed from its host — try another pick");
  if (/^text\//i.test(res.headers.get("content-type") ?? "")) throw new Error("the image host answered with a page, not an image — try another pick");
  const data = Buffer.from(await res.arrayBuffer());
  writeAtomic(file, data);
  return data;
}

/** `edge` px (1200 unless told) on the long edge, JPEG quality 80, upright, white where it was transparent, no metadata kept. */
export async function toJpeg(input, edge = LONG_EDGE) {
  const image = sharp(input, { autoOrient: true });
  const { width = 0, height = 0 } = await image.metadata();
  const data = await image
    .resize({ width: edge, height: edge, fit: "inside" })
    .flatten({ background: "#ffffff" })
    .jpeg({ quality: 80, mozjpeg: true })
    .toBuffer();
  return { data, sourceLongEdge: Math.max(width, height) };
}

/** The manifest with `entry` in place of any entry for the same file, sorted by file. */
export function mergeManifest(entries, entry) {
  return [...entries.filter((e) => e.file !== entry.file), entry].sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
}

/** The manifest as it stands; it is only ever merged into, so anything unreadable stops the run. */
function readManifest(path, rel) {
  if (!existsSync(path)) return [];
  let json;
  try {
    json = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    throw new Error(`${rel(path)} is not valid JSON — fix or delete it first`);
  }
  const parsed = z.array(z.object({ file: z.string() }).passthrough()).safeParse(json);
  if (!parsed.success) throw new Error(`${rel(path)} is not a list of { file, … } entries — fix or delete it first`);
  return parsed.data;
}

const XML = new Map([
  ["&", "&amp;"],
  ["<", "&lt;"],
  [">", "&gt;"],
  ['"', "&quot;"],
]);
const xml = (text) => String(text).replace(/[&<>"]/g, (c) => XML.get(c));

/**
 * A contact sheet as a JPEG: `cells` ({ label, strong?, data? }) in a grid `columns` wide, each picture
 * whole (letterboxed, never cropped) in a width × height box over a one-line label that opens with
 * `strong`. A cell without `data`, or with bytes that are no image, is an empty box that keeps its label.
 */
export async function contactSheet(cells, { columns = 5, width = 400, height = 300 } = {}) {
  const GAP = 8;
  const LABEL = 28;
  const PAPER = "#1b1b1b";
  const layers = [];
  for (const [i, cell] of cells.entries()) {
    const left = GAP + (i % columns) * (width + GAP);
    const top = GAP + Math.floor(i / columns) * (height + LABEL + GAP);
    let note = "";
    if (cell.data) {
      try {
        const tile = await sharp(cell.data, { autoOrient: true }).flatten({ background: "#ffffff" }).resize({ width, height, fit: "contain", background: PAPER }).jpeg({ quality: 90 }).toBuffer();
        layers.push({ input: tile, left, top });
      } catch {
        note = " · not an image";
      }
    }
    const strong = cell.strong ? `<tspan font-weight="700" fill="#ffd166">${xml(cell.strong)}</tspan> ` : "";
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${LABEL}"><rect width="100%" height="100%" fill="${PAPER}"/><text x="4" y="${LABEL - 9}" font-family="DejaVu Sans, Helvetica, Arial, sans-serif" font-size="15" fill="#f2f2f2">${strong}${xml(`${cell.label ?? ""}${note}`)}</text></svg>`;
    layers.push({ input: Buffer.from(svg), left, top: top + height });
  }
  const rows = Math.max(1, Math.ceil(cells.length / columns));
  return sharp({ create: { width: GAP + columns * (width + GAP), height: GAP + rows * (height + LABEL + GAP), channels: 3, background: PAPER } })
    .composite(layers)
    .jpeg({ quality: 82 })
    .toBuffer();
}

/** `fn` over `items`, at most `limit` at a time, results in the items' order. */
async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/**
 * The command line as { mode: "fetch", app, set, only, budget } or { mode: "preview", query, source,
 * edge, budget }; null for anything else. Options take `--name value` or `--name=value`.
 */
export function parseArgs(argv) {
  const positional = [];
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("-")) {
      positional.push(a);
      continue;
    }
    const eq = a.indexOf("=");
    const name = eq === -1 ? a : a.slice(0, eq);
    if (!["--only", "--budget", "--preview", "--source", "--edge"].includes(name) || name in opts) return null;
    opts[name] = (eq === -1 ? (argv[++i] ?? "") : a.slice(eq + 1)).trim();
  }
  const whole = (text, min, max) => (/^\d+$/.test(text ?? "") && Number(text) >= min && Number(text) <= max ? Number(text) : null);
  const budget = "--budget" in opts ? whole(opts["--budget"], 0, Number.MAX_SAFE_INTEGER) : DEFAULT_BUDGET;
  if (budget === null) return null;

  if ("--preview" in opts) {
    const source = opts["--source"] ?? "openverse";
    const edge = "--edge" in opts ? whole(opts["--edge"], MIN_EDGE, MAX_EDGE) : LONG_EDGE;
    if (!opts["--preview"] || positional.length || "--only" in opts || !SOURCES.includes(source) || edge === null) return null;
    return { mode: "preview", query: opts["--preview"], source, edge, budget };
  }

  let only = null;
  if ("--only" in opts) {
    only = opts["--only"]
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (!only.length) return null;
  }
  const [app, set = null, ...rest] = positional;
  if ("--source" in opts || "--edge" in opts || rest.length || !app || !SLUG.test(app) || (set !== null && !SLUG.test(set))) return null;
  return { mode: "fetch", app, set, only, budget };
}

const reason = (err) => (err?.cause?.code ? `${err.message} (${err.cause.code})` : (err?.message ?? String(err)));
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The run's last line: what this machine has cost Openverse today, whichever checkout asked. */
function reportRequests(budget, { cacheDir, log }) {
  const today = requestsToday("openverse", { cacheDir });
  log(`openverse: ${plural(today, "API request")} from this machine today (UTC), ${budget.spent} in this run — the anonymous quota is ${OPENVERSE_DAILY_QUOTA} a day`);
}

/** What a run touches, each replaceable: `repo` (the checkout), `cacheDir`, `fetchImpl`, `sleep`, and where lines go (`out`, `log`). */
const withDefaults = (deps = {}) => ({ repo: REPO, cacheDir: cacheRoot(), fetchImpl: fetch, sleep: delay, out: (line) => console.log(line), log: (line) => console.error(line), ...deps });

/** Fetch an app's (or one of its sets') listed photographs: `args` as parseArgs gives them for "fetch". */
export async function fetchList({ app, set = null, only = null, budget: limit = DEFAULT_BUDGET }, deps) {
  const { repo, cacheDir, fetchImpl, sleep, out, log } = withDefaults(deps);
  const rel = (path) => relative(repo, path);
  const { listPath, outDir, manifestPath } = layout(app, set, repo);
  let list;
  try {
    if (!existsSync(listPath)) throw new Error(`no image list at ${rel(listPath)}`);
    let json;
    try {
      json = JSON.parse(readFileSync(listPath, "utf8"));
    } catch {
      throw new Error(`${rel(listPath)} is not valid JSON`);
    }
    const parsed = listSchema.safeParse(json);
    if (!parsed.success) throw new Error(`${rel(listPath)}: ${parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`);
    list = parsed.data;
    const unknown = (only ?? []).filter((f) => !list.some((e) => e.file === f));
    if (unknown.length) throw new Error(`--only names files ${rel(listPath)} does not list: ${unknown.join(", ")}`);
    readManifest(manifestPath, rel); // refuse up front rather than after the first download
  } catch (err) {
    log(reason(err));
    return 2;
  }

  const entries = only ? list.filter((e) => only.includes(e.file)) : list;
  const width = Math.max(0, ...entries.map((e) => e.file.length));
  const budget = { limit, spent: 0 };
  let failed = 0;
  let refused = 0;
  for (const e of entries) {
    try {
      const body = await search(e.source, e.query, { edge: e.edge, budget, cacheDir, fetchImpl, sleep, log });
      const hits = hitsOf(e.source, e.query, body);
      const hit = hits[e.pick];
      if (!hit) throw new Error(`${e.source} has ${plural(hits.length, "CC0/public-domain hit")} for "${e.query}" — pick ${e.pick} is past the end`);
      const jpg = join(outDir, `${e.file}.jpg`);
      let note = "";
      if (existsSync(jpg) && readManifest(manifestPath, rel).find((m) => m.file === e.file)?.source === hit.source) note = " (unchanged)";
      else {
        const { data, sourceLongEdge } = await toJpeg(await download(hit.url, { cacheDir, fetchImpl, sleep }), e.edge);
        writeAtomic(jpg, data);
        if (sourceLongEdge < e.edge * SOFT_RATIO) note = ` (the source is only ${sourceLongEdge} px on its long edge, soft at ${e.edge}: consider another pick)`;
      }
      // Merged into the manifest as it is on disk now, so a second run for the same list loses nothing.
      const manifest = mergeManifest(readManifest(manifestPath, rel), { file: e.file, source: hit.source, creator: hit.creator, license: hit.license, title: hit.title, provider: hit.provider });
      writeAtomic(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
      out(`ok      ${e.file.padEnd(width)}  ${hit.license}  ${hit.title}${note}`);
    } catch (err) {
      failed += 1;
      if (err instanceof BudgetError) refused += 1;
      out(`failed  ${e.file.padEnd(width)}  ${reason(err)}`);
    }
  }
  if (refused) log(`refused to send more than ${plural(limit, "uncached Openverse request")} in one run (--budget ${limit}): ${plural(refused, "entry", "entries")} left — run again (what is cached costs nothing), or raise --budget`);
  reportRequests(budget, { cacheDir, log });
  return failed ? 1 : 0;
}

/** Search once and lay every CC0 / public-domain hit out on contact sheets: `args` as parseArgs gives them for "preview". */
export async function preview({ query, source = "openverse", edge = LONG_EDGE, budget: limit = DEFAULT_BUDGET }, deps) {
  const { cacheDir, fetchImpl, sleep, out, log } = withDefaults(deps);
  const PER_SHEET = 20;
  const budget = { limit, spent: 0 };
  let status = 0;
  try {
    const hits = hitsOf(source, query, await search(source, query, { edge, budget, cacheDir, fetchImpl, sleep, log }));
    if (!hits.length) throw new Error(`${source} has no CC0/public-domain hit for "${query}"`);
    // Commons draws the sheet from small renderings, matched to the hits by landing page: the picks stay
    // those of the response a fetch at this edge reads, and a hit the small answer lacks is drawn from its own URL.
    const small = new Map(source === "commons" ? hitsOf(source, query, await search(source, query, { edge: PREVIEW_EDGE, cacheDir, fetchImpl, sleep, log })).map((h) => [h.source, h.url]) : []);
    // Three at a time: the hosts are not the API, but they are not ours to hammer either.
    const cells = await mapLimit(hits, 3, async (hit, i) => {
      const strong = `#${i}`;
      const tail = `${hit.license} · ${hit.provider}`;
      try {
        const data = await download(small.get(hit.source) ?? hit.url, { cacheDir, fetchImpl, sleep });
        const { width = 0, height = 0 } = await sharp(data).metadata();
        // Commons says how large the original is; an Openverse hit is only as large as what its host just sent.
        const size = `${hit.longEdge ?? Math.max(width, height)} px`;
        return { strong, label: `${size} · ${tail}`, data, line: `${size.padEnd(8)} ${tail.padEnd(16)} ${hit.title}` };
      } catch (err) {
        return { strong, label: `unavailable · ${tail}`, line: `unavailable: ${reason(err)}` };
      }
    });
    // What the sheet cannot hold (the titles), in pick order whatever order the downloads finished in.
    for (const cell of cells) log(`  ${cell.strong.padEnd(4)} ${cell.line}`);
    const stem = `${source}-${query.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "query"}-${sha1(searchUrl(source, query, { edge }).href).slice(0, 6)}`;
    for (let from = 0; from < cells.length; from += PER_SHEET) {
      const path = join(cacheDir, "previews", `${stem}-${from / PER_SHEET + 1}.jpg`);
      writeAtomic(path, await contactSheet(cells.slice(from, from + PER_SHEET)));
      out(path);
    }
  } catch (err) {
    log(reason(err));
    status = 1;
  }
  reportRequests(budget, { cacheDir, log });
  return status;
}

export async function main(argv = process.argv.slice(2), deps) {
  const args = parseArgs(argv);
  if (!args) {
    console.error(USAGE);
    return 2;
  }
  return args.mode === "preview" ? preview(args, deps) : fetchList(args, deps);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await main();
