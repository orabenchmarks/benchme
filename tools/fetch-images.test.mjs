/**
 * fetch-images takes only CC0 / public-domain photographs, records where each came from, and spends as
 * little of the machine's Openverse quota as it can — these tests hold it to that without the network.
 *
 * Every search and every download goes through an injected `fetchImpl` that answers from the fixtures
 * below and counts what it was asked; waiting is an injected `sleep` that returns at once and records
 * how long it was asked to wait; the cache and the checkout are throwaway directories. Nothing here
 * reads or writes the real cache (~/.cache/benchme/fetch-images) or any app's photographs.
 *
 * Not part of the vitest workspace (that covers packages/* and apps/* only):
 *   node --test tools/fetch-images.test.mjs
 */
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { after, test } from "node:test";
import sharp from "sharp";
import * as tool from "./fetch-images.mjs";
import * as shops from "../apps/shops/tools/fetch-images.mjs";

const temps = [];
const temp = () => {
  const dir = mkdtempSync(join(tmpdir(), "fetch-images-test-"));
  temps.push(dir);
  return dir;
};
after(() => temps.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

/** An Openverse result under `license`; its image URL and landing page are derived from `id`. */
const ovResult = (id, license, more = {}) => ({
  url: `https://images.example/${id}.jpg`,
  foreign_landing_url: `https://photos.example/photo/${id}`,
  creator: `Creator ${id}`,
  license,
  title: `Title ${id}`,
  provider: "stocksnap",
  ...more,
});

/** A Commons page whose LicenseShortName is `license`, at search rank `index`. */
const commonsPage = (name, index, license, more = {}) => ({
  title: `File:${name}.jpg`,
  index,
  imageinfo: [
    {
      url: `https://upload.example/${name}.jpg`,
      thumburl: `https://upload.example/thumb/${name}.jpg`,
      descriptionurl: `https://commons.example/wiki/File:${name}.jpg`,
      width: 4000,
      height: 3000,
      extmetadata: { LicenseShortName: { value: license }, Artist: { value: `<a href="//x">Artist ${name}</a>` }, ...more },
    },
  ],
});

/**
 * A network that knows `searches` (request URL prefix → response body, or a function of the URL) and
 * serves a w × h JPEG for every other URL, and wherever such a function answers nothing. `calls` lists
 * every URL asked for, in order.
 */
async function fakeNetwork(searches, { w = 1600, h = 1000 } = {}) {
  const jpeg = await sharp({ create: { width: w, height: h, channels: 3, background: "#7a8c6e" } })
    .jpeg()
    .toBuffer();
  const calls = [];
  const fetchImpl = async (url) => {
    const href = String(url);
    calls.push(href);
    const hit = Object.entries(searches).find(([prefix]) => href.startsWith(prefix));
    const answer = typeof hit?.[1] === "function" ? hit[1](href) : hit?.[1];
    if (answer === undefined) return new Response(jpeg, { headers: { "content-type": "image/jpeg" } });
    return answer instanceof Response ? answer : new Response(JSON.stringify(answer), { headers: { "content-type": "application/json" } });
  };
  return { fetchImpl, calls, api: () => calls.filter((c) => Object.keys(searches).some((prefix) => c.startsWith(prefix))) };
}

const OPENVERSE = "https://api.openverse.org/";
const COMMONS = "https://commons.wikimedia.org/";

/** Injected dependencies for a run: a fresh cache, no waiting, and every line kept. */
function deps(fetchImpl, more = {}) {
  const lines = { out: [], log: [], slept: [] };
  return {
    lines,
    cacheDir: temp(),
    fetchImpl,
    sleep: async (ms) => void lines.slept.push(ms),
    out: (line) => lines.out.push(line),
    log: (line) => lines.log.push(line),
    ...more,
  };
}

/** A throwaway checkout with one app's image list (`set` null: the single-list layout). */
function checkout(app, set, list) {
  const repo = temp();
  const { listPath } = tool.layout(app, set, repo);
  mkdirSync(join(listPath, ".."), { recursive: true });
  writeFileSync(listPath, JSON.stringify(list));
  return repo;
}

test("only cc0, pdm and Commons' \"Public domain\" are licenses; anything else is null", () => {
  for (const [raw, mark] of [
    ["cc0", "cc0"],
    ["CC0", "cc0"],
    ["pdm", "pdm"],
    ["Public domain", "pdm"],
    ["<span>Public&nbsp;domain</span>", "pdm"],
    ["  public   DOMAIN ", "pdm"],
  ])
    assert.equal(tool.normaliseLicense(raw), mark, raw);
  for (const raw of ["by", "by-sa", "CC BY-SA 4.0", "CC BY 2.0", "cc0-ish", "Public domain in the US", "No restrictions", "", null, undefined, 0, {}])
    assert.equal(tool.normaliseLicense(raw), null, String(raw));
});

test("openverseHits keeps the CC0 / public-domain results, in order, and drops every other one", () => {
  const body = {
    results: [
      ovResult("a", "cc0"),
      ovResult("b", "by"),
      ovResult("c", "pdm", { creator: null, title: "", provider: null, source: "flickr" }),
      ovResult("d", "by-sa"),
      { ...ovResult("e", "cc0"), url: "not a url" },
      ovResult("f", "CC0", { creator: "Micha%u0142%20G", title: "Tea &amp; <b>toast</b>" }),
    ],
  };
  assert.deepEqual(tool.openverseHits(body), [
    { url: "https://images.example/a.jpg", source: "https://photos.example/photo/a", creator: "Creator a", license: "cc0", title: "Title a", provider: "stocksnap" },
    { url: "https://images.example/c.jpg", source: "https://photos.example/photo/c", creator: "Unknown", license: "pdm", title: "Untitled", provider: "flickr" },
    { url: "https://images.example/f.jpg", source: "https://photos.example/photo/f", creator: "Michał G", license: "cc0", title: "Tea & toast", provider: "stocksnap" },
  ]);
  assert.deepEqual(tool.openverseHits({ results: [ovResult("x", "by-nc")] }), []);
  assert.throws(() => tool.openverseHits({ detail: "nope" }));
});

test("commonsHits keeps the CC0 / public-domain pages, in search order, and drops every other one", () => {
  const body = {
    query: {
      pages: {
        9: commonsPage("Third", 3, "CC0", { ObjectName: { value: "A named photo" } }),
        2: commonsPage("Sharealike", 1, "CC BY-SA 4.0"),
        5: commonsPage("First", 2, "Public domain"),
        7: commonsPage("Attribution", 4, "CC BY 2.0"),
        8: { title: "File:No-imageinfo.jpg", index: 5 },
      },
    },
  };
  assert.deepEqual(tool.commonsHits(body), [
    { url: "https://upload.example/thumb/First.jpg", source: "https://commons.example/wiki/File:First.jpg", creator: "Artist First", license: "pdm", title: "First", provider: "wikimedia", longEdge: 4000 },
    { url: "https://upload.example/thumb/Third.jpg", source: "https://commons.example/wiki/File:Third.jpg", creator: "Artist Third", license: "cc0", title: "A named photo", provider: "wikimedia", longEdge: 4000 },
  ]);
  assert.deepEqual(tool.commonsHits({ batchcomplete: "" }), [], "a search without results has no query at all");
});

test("mergeManifest replaces the entry of the same file, keeps the others, and sorts by file", () => {
  const before = [
    { file: "room-02", source: "https://a/2" },
    { file: "bath-01", source: "https://a/b" },
    { file: "room-01", source: "https://a/old" },
  ];
  const merged = tool.mergeManifest(before, { file: "room-01", source: "https://a/new" });
  assert.deepEqual(merged, [
    { file: "bath-01", source: "https://a/b" },
    { file: "room-01", source: "https://a/new" },
    { file: "room-02", source: "https://a/2" },
  ]);
  assert.equal(before.length, 3, "the manifest handed in is not changed");
  assert.deepEqual(
    tool.mergeManifest(merged, { file: "apartment-01", source: "https://a/x" }).map((e) => e.file),
    ["apartment-01", "bath-01", "room-01", "room-02"],
  );
});

test("the command line: an app alone, an app and a set, their options, and what is refused", () => {
  const fetchArgs = (more) => ({ mode: "fetch", app: "stays", set: null, only: null, budget: tool.DEFAULT_BUDGET, ...more });
  assert.equal(tool.DEFAULT_BUDGET, 40);
  assert.deepEqual(tool.parseArgs(["stays"]), fetchArgs());
  assert.deepEqual(tool.parseArgs(["shops", "halden"]), fetchArgs({ app: "shops", set: "halden" }));
  assert.deepEqual(tool.parseArgs(["stays", "--only", "room-01, hero-01"]), fetchArgs({ only: ["room-01", "hero-01"] }));
  assert.deepEqual(tool.parseArgs(["--only=a", "shops", "halden", "--budget=0"]), fetchArgs({ app: "shops", set: "halden", only: ["a"], budget: 0 }));
  assert.deepEqual(tool.parseArgs(["stays", "--budget", "7"]), fetchArgs({ budget: 7 }));

  const previewArgs = (more) => ({ mode: "preview", query: "hotel room", source: "openverse", edge: 1200, budget: tool.DEFAULT_BUDGET, ...more });
  assert.deepEqual(tool.parseArgs(["--preview", "hotel room"]), previewArgs());
  assert.deepEqual(tool.parseArgs(["--preview=hotel room", "--source", "commons", "--edge", "2000", "--budget", "3"]), previewArgs({ source: "commons", edge: 2000, budget: 3 }));

  for (const bad of [
    [],
    ["Stays"],
    ["stays", "a", "b"],
    ["stays", "Not_A_Slug"],
    ["stays", "--only"],
    ["stays", "--only", " , "],
    ["stays", "--budget", "many"],
    ["stays", "--budget", "-1"],
    ["stays", "--budget", "1.5"],
    ["stays", "--force"],
    ["stays", "--source", "commons"],
    ["stays", "--edge", "1600"],
    ["--preview"],
    ["--preview", "x", "--source", "elsewhere"],
    ["--preview", "x", "--edge", "599"],
    ["--preview", "x", "--edge", "2401"],
    ["--preview", "x", "--only", "a"],
    ["--preview", "x", "stays"],
  ])
    assert.equal(tool.parseArgs(bad), null, bad.join(" "));
});

test("an app alone keeps its list and photographs at its root; a set gets a directory of its own", () => {
  assert.deepEqual(tool.layout("stays", null, "/repo"), {
    listPath: "/repo/apps/stays/tools/images.json",
    outDir: "/repo/apps/stays/public/img",
    manifestPath: "/repo/apps/stays/public/img/manifest.json",
  });
  assert.deepEqual(tool.layout("shops", "halden", "/repo"), {
    listPath: "/repo/apps/shops/tools/images/halden.json",
    outDir: "/repo/apps/shops/public/img/halden",
    manifestPath: "/repo/apps/shops/public/img/halden/manifest.json",
  });
});

test("the cache is outside every checkout unless the environment names another place", () => {
  assert.match(tool.cacheRoot({}), /[\\/]\.cache[\\/]benchme[\\/]fetch-images$/);
  assert.equal(tool.cacheRoot({ BENCHME_IMAGE_CACHE: " /elsewhere/cache " }), "/elsewhere/cache");
  assert.match(tool.cacheRoot({ BENCHME_IMAGE_CACHE: "  " }), /fetch-images$/);
});

test("a search is one request, counted for the day; the same search again is none", async () => {
  const net = await fakeNetwork({ [OPENVERSE]: { results: [ovResult("a", "cc0")] } });
  const d = deps(net.fetchImpl);
  const budget = { limit: 5, spent: 0 };
  const first = await tool.search("openverse", "hotel room", { ...d, budget });
  const again = await tool.search("openverse", "hotel room", { ...d, budget });
  assert.deepEqual(again, first);
  assert.equal(net.calls.length, 1);
  assert.equal(budget.spent, 1);
  assert.equal(tool.requestsToday("openverse", d), 1);
  assert.equal(tool.requestsToday("commons", d), 0);
  const [counter] = readdirSync(join(d.cacheDir, "openverse")).filter((f) => f.startsWith("requests-"));
  assert.match(counter, /^requests-\d{4}-\d{2}-\d{2}$/);
  assert.match(readFileSync(join(d.cacheDir, "openverse", counter), "utf8"), /^\S+Z\thotel room\n$/);

  await tool.search("openverse", "hotel lobby", { ...d, budget });
  assert.equal(net.calls.length, 2, "another query is another request");
  assert.equal(tool.requestsToday("openverse", d), 2);
});

test("the request past the budget is refused before it is sent; what is cached stays free", async () => {
  const net = await fakeNetwork({ [OPENVERSE]: { results: [] }, [COMMONS]: {} });
  const d = deps(net.fetchImpl);
  const budget = { limit: 1, spent: 0 };
  await tool.search("openverse", "one", { ...d, budget });
  await assert.rejects(tool.search("openverse", "two", { ...d, budget }), (err) => err instanceof tool.BudgetError && /budget of 1 uncached Openverse request is spent/.test(err.message));
  assert.equal(net.calls.length, 1, "the refused search never reached the network");
  assert.equal(tool.requestsToday("openverse", d), 1);
  assert.deepEqual(await tool.search("openverse", "one", { ...d, budget }), { results: [] }, "a cached search answers with the budget spent");
  await tool.search("commons", "two", { ...d, budget });
  assert.equal(budget.spent, 1, "Commons has no quota to budget");
  assert.equal(tool.requestsToday("commons", d), 1);
});

test("Commons is asked for its smallest standard rendering that covers the edge, and caches each width apart", async () => {
  const width = (edge) => tool.searchUrl("commons", "old town", { edge }).searchParams.get("iiurlwidth");
  assert.deepEqual([600, 960, 961, 1200, 1280, 1600, 1920, 2000, 2400].map(width), ["960", "960", "1280", "1280", "1280", "1920", "1920", "3840", "3840"]);
  assert.equal(width(undefined), "1280", "an entry that names no edge is 1200 px");
  assert.equal(tool.searchUrl("openverse", "old town", { edge: 2000 }).href, tool.searchUrl("openverse", "old town").href, "an Openverse search does not depend on the edge");
  assert.equal(tool.searchUrl("openverse", "old town").searchParams.get("license"), "cc0,pdm");

  const net = await fakeNetwork({ [COMMONS]: (href) => ({ asked: new URL(href).searchParams.get("iiurlwidth") }) });
  const d = deps(net.fetchImpl);
  assert.deepEqual(await tool.search("commons", "old town", d), { asked: "1280" });
  assert.deepEqual(await tool.search("commons", "old town", { ...d, edge: 1000 }), { asked: "1280" });
  assert.equal(net.calls.length, 1, "edges one rendering covers share one response");
  assert.deepEqual(await tool.search("commons", "old town", { ...d, edge: 2000 }), { asked: "3840" });
  assert.deepEqual(await tool.search("commons", "old town", { ...d, edge: 2000 }), { asked: "3840" });
  assert.equal(net.calls.length, 2);
});

test("a 429 backs off a minute and asks again; each attempt is a request", async () => {
  let asked = 0;
  const net = await fakeNetwork({ [OPENVERSE]: () => (++asked === 1 ? new Response("slow down", { status: 429 }) : { results: [] }) });
  const d = deps(net.fetchImpl);
  const budget = { limit: 5, spent: 0 };
  assert.deepEqual(await tool.search("openverse", "harbour", { ...d, budget }), { results: [] });
  assert.equal(net.calls.length, 2);
  assert.equal(budget.spent, 2);
  assert.equal(tool.requestsToday("openverse", d), 2);
  assert.ok(Math.max(...d.lines.slept) > 55_000, `waited ${Math.max(...d.lines.slept)} ms`);
  assert.match(d.lines.log.join("\n"), /429 — backing off 60 s/);
});

test("a 429 whose Retry-After says the day is spent fails at once", async () => {
  const net = await fakeNetwork({ [OPENVERSE]: () => new Response("", { status: 429, headers: { "retry-after": "86400" } }) });
  const d = deps(net.fetchImpl);
  await assert.rejects(tool.search("openverse", "harbour", d), /rate-limiting this machine \(HTTP 429, retry after 1440 min\).*"source": "commons"/);
  assert.equal(net.calls.length, 1);
});

test("an app's list is fetched into public/img with a manifest; a second run downloads nothing", async () => {
  const net = await fakeNetwork({ [OPENVERSE]: { results: [ovResult("zero", "cc0"), ovResult("skipped", "by"), ovResult("one", "pdm")] }, [COMMONS]: { query: { pages: { 1: commonsPage("Harbour", 1, "Public domain") } } } });
  const repo = checkout("inn", null, [
    { file: "room-02", query: "hotel room", pick: 1 },
    { file: "room-01", query: "hotel room" },
    { file: "hero-01", query: "harbour", source: "commons", edge: 1500 },
  ]);
  const d = deps(net.fetchImpl, { repo });
  assert.equal(await tool.main(["inn"], d), 0, d.lines.out.join("\n"));
  assert.deepEqual(d.lines.out, ["ok      room-02  pdm  Title one", "ok      room-01  cc0  Title zero", "ok      hero-01  pdm  Harbour"]);
  assert.equal(net.api().length, 2, "two entries share one Openverse search");

  const img = join(repo, "apps", "inn", "public", "img");
  assert.deepEqual(readdirSync(img).sort(), ["hero-01.jpg", "manifest.json", "room-01.jpg", "room-02.jpg"]);
  const size = async (file) => {
    const { width, height, format } = await sharp(join(img, file)).metadata();
    return [format, width, height];
  };
  assert.deepEqual(await size("room-01.jpg"), ["jpeg", 1200, 750]);
  assert.deepEqual(await size("hero-01.jpg"), ["jpeg", 1500, 938]);
  assert.deepEqual(JSON.parse(readFileSync(join(img, "manifest.json"), "utf8")), [
    { file: "hero-01", source: "https://commons.example/wiki/File:Harbour.jpg", creator: "Artist Harbour", license: "pdm", title: "Harbour", provider: "wikimedia" },
    { file: "room-01", source: "https://photos.example/photo/zero", creator: "Creator zero", license: "cc0", title: "Title zero", provider: "stocksnap" },
    { file: "room-02", source: "https://photos.example/photo/one", creator: "Creator one", license: "pdm", title: "Title one", provider: "stocksnap" },
  ]);
  assert.match(d.lines.log.at(-1), /^openverse: 1 API request from this machine today \(UTC\), 1 in this run/);

  const asked = net.calls.length;
  const before = readFileSync(join(img, "room-01.jpg"));
  d.lines.out.length = 0;
  assert.equal(await tool.main(["inn"], d), 0);
  assert.equal(net.calls.length, asked, "neither a search nor a download");
  assert.ok(d.lines.out.every((line) => line.endsWith("(unchanged)")), d.lines.out.join("\n"));
  assert.ok(before.equals(readFileSync(join(img, "room-01.jpg"))));
  assert.match(d.lines.log.at(-1), /1 API request from this machine today \(UTC\), 0 in this run/);
});

test("a set is fetched into public/img/<set>, --only fetches only what it names, and a small source is called soft", async () => {
  const net = await fakeNetwork({ [OPENVERSE]: { results: [ovResult("zero", "cc0"), ovResult("one", "cc0")] } }, { w: 700, h: 500 });
  const repo = checkout("shops", "corner", [
    { file: "kettle", query: "kettle" },
    { file: "teapot", query: "kettle", pick: 1 },
    { file: "past-the-end", query: "kettle", pick: 2 },
  ]);
  const d = deps(net.fetchImpl, { repo });
  assert.equal(await tool.main(["shops", "corner", "--only", "teapot"], d), 0);
  const img = join(repo, "apps", "shops", "public", "img", "corner");
  assert.deepEqual(readdirSync(img).sort(), ["manifest.json", "teapot.jpg"]);
  assert.deepEqual(d.lines.out, ["ok      teapot  cc0  Title one (the source is only 700 px on its long edge, soft at 1200: consider another pick)"]);

  d.lines.out.length = 0;
  assert.equal(await tool.main(["shops", "corner"], d), 1, "one entry fails, so the run does");
  assert.equal(d.lines.out.length, 3);
  assert.match(d.lines.out[0], /^ok      kettle        cc0  Title zero/);
  assert.match(d.lines.out[1], /^ok      teapot        cc0  Title one \(unchanged\)$/);
  assert.match(d.lines.out[2], /^failed  past-the-end  openverse has 2 CC0\/public-domain hits for "kettle" — pick 2 is past the end$/);
  assert.deepEqual(
    JSON.parse(readFileSync(join(img, "manifest.json"), "utf8")).map((e) => e.file),
    ["kettle", "teapot"],
  );
  assert.ok(!existsSync(join(repo, "apps", "shops", "public", "img", "manifest.json")), "nothing is written at the app's root for a set");
});

test("a run over its budget fetches what the budget and the cache cover, names what is left, and exits 1", async () => {
  const net = await fakeNetwork({ [OPENVERSE]: { results: [ovResult("zero", "cc0")] } });
  const repo = checkout("inn", null, [
    { file: "a", query: "first query" },
    { file: "b", query: "second query" },
    { file: "c", query: "first query" },
    { file: "d", query: "third query" },
  ]);
  const d = deps(net.fetchImpl, { repo });
  assert.equal(await tool.main(["inn", "--budget", "1"], d), 1);
  assert.equal(net.api().length, 1);
  assert.deepEqual(
    d.lines.out.map((line) => line.slice(0, 9)),
    ["ok      a", "failed  b", "ok      c", "failed  d"],
  );
  assert.match(d.lines.out[1], /not searched: this run's budget of 1 uncached Openverse request is spent/);
  assert.match(d.lines.log.at(-2), /^refused to send more than 1 uncached Openverse request in one run \(--budget 1\): 2 entries left/);
  assert.deepEqual(readdirSync(join(repo, "apps", "inn", "public", "img")).sort(), ["a.jpg", "c.jpg", "manifest.json"]);

  const none = deps(net.fetchImpl, { repo: checkout("inn", null, [{ file: "a", query: "never asked" }]) });
  const before = net.calls.length;
  assert.equal(await tool.main(["inn", "--budget=0"], none), 1);
  assert.equal(net.calls.length, before, "--budget 0 sends nothing at all");
  assert.match(none.lines.log.at(-1), /^openverse: 0 API requests from this machine today/);
});

test("bad input is refused before anything is asked: exit 2", async () => {
  const net = await fakeNetwork({});
  for (const [list, argv, says] of [
    [null, ["inn"], /no image list at apps\/inn\/tools\/images\.json/],
    [[{ file: "a", query: "x", edge: 2600 }], ["inn"], /0\.edge/],
    [[{ file: "a", query: "x", edge: 500 }], ["inn"], /0\.edge/],
    [[{ file: "A.jpg", query: "x" }], ["inn"], /lowercase slug/],
    [[{ file: "a", query: "x" }, { file: "a", query: "y" }], ["inn"], /"a" is listed twice/],
    [[{ file: "a", query: "x", licence: "by" }], ["inn"], /Unrecognized key/],
    [[{ file: "a", query: "x" }], ["inn", "--only", "b"], /--only names files apps\/inn\/tools\/images\.json does not list: b/],
  ]) {
    const d = deps(net.fetchImpl, { repo: list ? checkout("inn", null, list) : temp() });
    assert.equal(await tool.main(argv, d), 2, JSON.stringify(list));
    assert.match(d.lines.log.join("\n"), says);
  }
  assert.equal(net.calls.length, 0);
});

test("--preview lays every CC0 / public-domain hit out on labelled contact sheets, 20 to a sheet", async () => {
  const results = Array.from({ length: 23 }, (_, i) => ovResult(`p${i}`, i === 4 ? "by" : "cc0"));
  const net = await fakeNetwork({ [OPENVERSE]: { results }, "https://images.example/p7.jpg": () => new Response("gone", { status: 404 }) });
  const d = deps(net.fetchImpl);
  assert.equal(await tool.main(["--preview", "Hotel Room!"], d), 0, d.lines.log.join("\n"));
  assert.equal(d.lines.out.length, 2, "22 usable hits are two sheets");
  assert.match(d.lines.out[0], /[\\/]previews[\\/]openverse-hotel-room-[0-9a-f]{6}-1\.jpg$/);
  assert.match(d.lines.out[1], /-2\.jpg$/);
  assert.ok(d.lines.out.every((path) => path.startsWith(d.cacheDir)));
  const first = await sharp(d.lines.out[0]).metadata();
  const second = await sharp(d.lines.out[1]).metadata();
  assert.deepEqual([first.format, first.width, first.height], ["jpeg", 8 + 5 * 408, 8 + 4 * 336]);
  assert.deepEqual([second.width, second.height], [8 + 5 * 408, 8 + 1 * 336]);
  assert.ok(!net.calls.includes("https://images.example/p4.jpg"), "a hit under another license is not even downloaded");
  assert.match(d.lines.log.join("\n"), /#0 +1600 px +cc0 · stocksnap +Title p0/);
  assert.match(d.lines.log.join("\n"), /#6 +unavailable: the image host answered HTTP 404/, "a hit that cannot be downloaded keeps its index");
  assert.match(d.lines.log.at(-1), /^openverse: 1 API request from this machine today \(UTC\), 1 in this run/);

  const asked = net.calls.length;
  assert.equal(await tool.main(["--preview", "Hotel Room!"], d), 0);
  assert.equal(net.calls.length, asked + 1, "the sheet again costs no search and only the download that failed");

  const list = checkout("inn", null, [{ file: "room-01", query: "Hotel Room!", pick: 3 }]);
  assert.equal(await tool.main(["inn"], { ...d, repo: list }), 0);
  assert.equal(net.calls.length, asked + 1, "fetching a previewed pick asks the network for nothing");
});

test("an image host that answers 429 to a burst is asked again after a wait, three times at most", async () => {
  const answers = { "https://images.example/zero.jpg": 2, "https://images.example/one.jpg": 4 };
  const busy = (href) => (answers[href]-- > 0 ? new Response("", { status: 429 }) : undefined);
  const net = await fakeNetwork({ [OPENVERSE]: { results: [ovResult("zero", "cc0"), ovResult("one", "cc0")] }, "https://images.example/": busy });
  const repo = checkout("inn", null, [
    { file: "a", query: "x" },
    { file: "b", query: "x", pick: 1 },
  ]);
  const d = deps(net.fetchImpl, { repo });
  assert.equal(await tool.main(["inn"], d), 1);
  assert.equal(d.lines.out[0], "ok      a  cc0  Title zero", "the photo came on the third ask");
  assert.equal(d.lines.out[1], "failed  b  the image host is rate-limiting this machine (HTTP 429) — run again later, or try another pick", "given up after three waits");
  assert.equal(net.calls.filter((c) => c.endsWith("/zero.jpg")).length, 3);
  assert.equal(net.calls.filter((c) => c.endsWith("/one.jpg")).length, 4);
  assert.deepEqual(d.lines.slept.filter((ms) => [5_000, 20_000, 60_000].includes(ms)), [5_000, 20_000, 5_000, 20_000, 60_000]);
});

test("an image host whose 429 names a long Retry-After is not waited for", async () => {
  const net = await fakeNetwork({ [OPENVERSE]: { results: [ovResult("zero", "cc0")] }, "https://images.example/": () => new Response("", { status: 429, headers: { "retry-after": "600" } }) });
  const d = deps(net.fetchImpl, { repo: checkout("inn", null, [{ file: "a", query: "x" }]) });
  assert.equal(await tool.main(["inn"], d), 1);
  assert.equal(d.lines.out[0], "failed  a  the image host is rate-limiting this machine (HTTP 429, retry after 10 min) — run again later, or try another pick");
  assert.equal(net.calls.filter((c) => c.endsWith("/zero.jpg")).length, 1);
  assert.ok(!d.lines.slept.includes(600_000), "no ten-minute wait");
});

test("--preview of Commons shows the picks of the entry's response, drawn from small renderings", async () => {
  // The response a fetch reads (asked at the entry's width) and the small one differ in order and in one hit.
  const page = (name, index, width) => {
    const p = commonsPage(name, index, "CC0");
    p.imageinfo[0].thumburl = `https://upload.example/thumb/${width}px-${name}.jpg`;
    return p;
  };
  const answers = {
    3840: { query: { pages: { 1: page("Quay", 1, 3840), 2: page("Square", 2, 3840), 3: page("Bridge", 3, 3840) } } },
    500: { query: { pages: { 1: page("Bridge", 1, 500), 2: page("Quay", 2, 500), 3: page("Elsewhere", 3, 500) } } },
  };
  const net = await fakeNetwork({ [COMMONS]: (href) => answers[new URL(href).searchParams.get("iiurlwidth")] });
  const d = deps(net.fetchImpl);
  assert.equal(await tool.main(["--preview", "old town", "--source", "commons", "--edge", "2000"], d), 0, d.lines.log.join("\n"));
  assert.deepEqual(net.api().map((href) => new URL(href).searchParams.get("iiurlwidth")), ["3840", "500"]);
  assert.deepEqual(
    net.calls.filter((c) => c.startsWith("https://upload.example/")).sort(),
    ["https://upload.example/thumb/3840px-Square.jpg", "https://upload.example/thumb/500px-Bridge.jpg", "https://upload.example/thumb/500px-Quay.jpg"],
    "small renderings where the small answer has the hit, the hit's own URL where it does not",
  );
  const lines = d.lines.log.filter((line) => line.startsWith("  #"));
  assert.deepEqual(
    lines.map((line) => line.trim().split(/\s{2,}|\s(?=cc0)/)[0]),
    ["#0", "#1", "#2"],
  );
  assert.match(lines[0], /#0 +4000 px +cc0 · wikimedia +Quay$/, "the picks are in the order of the response the fetch reads; the size is the original's");
  assert.match(lines[2], /#2 +4000 px +cc0 · wikimedia +Bridge$/);
  assert.match(d.lines.out[0], /[\\/]previews[\\/]commons-old-town-[0-9a-f]{6}-1\.jpg$/);

  const list = checkout("inn", null, [{ file: "city", query: "old town", pick: 2, source: "commons", edge: 2000 }]);
  assert.equal(await tool.main(["inn"], { ...d, repo: list }), 0);
  assert.equal(net.api().length, 2, "the fetch reads the response the preview cached");
  assert.equal(net.calls.at(-1), "https://upload.example/thumb/3840px-Bridge.jpg", "and downloads the rendering its edge needs");
});

test("--preview of a search without usable hits, or past the budget, exits 1", async () => {
  const net = await fakeNetwork({ [OPENVERSE]: { results: [ovResult("a", "by")] } });
  const d = deps(net.fetchImpl);
  assert.equal(await tool.main(["--preview", "nothing free"], d), 1);
  assert.match(d.lines.log.join("\n"), /openverse has no CC0\/public-domain hit for "nothing free"/);
  assert.equal(await tool.main(["--preview", "another", "--budget", "0"], d), 1);
  assert.match(d.lines.log.join("\n"), /budget of 0 uncached Openverse requests is spent/);
  assert.equal(net.calls.length, 1);
});

test("the stores' command is the same tool with the app filled in", async () => {
  for (const name of ["USER_AGENT", "commonsHits", "mergeManifest", "normaliseLicense", "openverseHits", "plain", "search", "searchUrl", "toJpeg"]) assert.equal(shops[name], tool[name], name);
  assert.doesNotMatch(tool.USER_AGENT, /shops/);

  const net = await fakeNetwork({ [OPENVERSE]: { results: [ovResult("zero", "cc0")] } });
  const repo = checkout("shops", "corner", [{ file: "kettle", query: "kettle" }]);
  const d = deps(net.fetchImpl, { repo });
  assert.equal(await shops.main(["corner", "--only", "kettle"], d), 0, d.lines.out.join("\n"));
  assert.deepEqual(readdirSync(join(repo, "apps", "shops", "public", "img", "corner")).sort(), ["kettle.jpg", "manifest.json"]);
  // A store is required there: no list at the app's root, no preview, nothing but <store> and its options.
  for (const bad of [[], ["--only", "kettle"], ["corner", "extra"], ["--preview", "kettle"]]) assert.equal(await shops.main(bad, d), 2, bad.join(" "));
  assert.equal(await shops.main(["no-such-store"], d), 2);
  assert.match(d.lines.log.at(-1), /no image list at apps\/shops\/tools\/images\/no-such-store\.json/);
});
