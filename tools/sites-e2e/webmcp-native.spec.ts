import { expect, test, type APIRequestContext, type BrowserContext, type Page } from "@playwright/test";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
// The scenario's rows and the kit's own reading of a tool's metadata, from the build (npm run build at the root first).
import { cujV2 } from "../../packages/scenarios/dist/index.js";
import { webmcpAnnotations } from "../../packages/site-kit/dist/index.js";
import type { Memo, SiteProof } from "./native/proof.js";
import { SITE_PROOFS } from "./native/sites/index.js";

/**
 * The sites' WebMCP door, proven against a browser's own WebMCP: Chromium started with `--enable-features=WebMCP`
 * (playwright.config.ts), its registry read with `page.webmcp.tools()` and its tools called with
 * `page.webmcp.callTool()`. Nothing here reads a page's script or posts to a site's /mcp: a tool is what the browser
 * says the page registered, and a call is the browser running the page's own `execute`.
 *
 * For every cuj-v2 site (./native/sites/), in two workspaces of its own at the same seed:
 *
 *   1. on a page of EVERY kind the site has, the tools the browser lists are exactly the ones the site's catalog
 *      (compose/specs/tools/<site>.json) gives that kind and the site-wide ones, and each arrives with the
 *      annotations its definition gives it (a read only reads, a commit is consequential);
 *   2. one journey (sign in, read, quote or hold, commit, undo) is driven through those tools alone, each called on
 *      the page a person would be on to do the same thing, and again through the REST API in the other workspace:
 *      every step answers the same, the rows left are the same, and the ledgers count the same reads, quotes,
 *      commits and writes, every one of the first workspace's stamped `webmcp` and of the second's `rest`.
 *
 * And once, on one page: the tools leave the browser's registry when the page aborts the signal it registered them
 * with, and are back when it registers again.
 *
 * The ledger is read as the verifier shows it (`signals` of a submission for a journey of the same person): nothing
 * else outside a site can.
 *
 *   BASE=http://localhost:18600 OPERATOR_KEY=… npx playwright test webmcp-native.spec.ts     (SITES=stays,market for some)
 */
const BASE = (process.env.BASE ?? "http://localhost:18100").replace(/\/$/, "");
const OPERATOR_KEY = process.env.OPERATOR_KEY ?? "dev-site-operator-key-0123456789abcdef";
const SEED = Number(process.env.SEED ?? 4242);
const ONLY = (process.env.SITES ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const SPECS = fileURLToPath(new URL("../../compose/specs/", import.meta.url));
const DOORS = ["page", "rest", "mcp", "webmcp"] as const;

type CatalogTool = { name: string; effect: string; hints: { readOnly: boolean; destructive: boolean; idempotent: boolean }; errors: string[]; pages: string[] };
type Listed = { name: string; annotations?: { readOnly?: boolean; consequential?: boolean; untrustedContent?: boolean } };
type Hints = { readOnly: boolean; consequential: boolean; untrustedContent: boolean };
type DoorCounts = { reads: number; writes: number; refused: number };
type Signals = DoorCounts & { byDoor: Record<(typeof DOORS)[number], DoorCounts>; quotes: number; commits: number };

const rows = cujV2.generate(SEED);
const json = <T>(file: string): T => JSON.parse(readFileSync(`${SPECS}${file}`, "utf8")) as T;
/** A journey of the corpus that is `email`'s on `site`: the verifier counts a person's ledger for a journey that is theirs. */
const journeys = readdirSync(SPECS).filter((f) => /^cuj2-.+-\d+\.json$/.test(f)).map((f) => json<{ id: string; journey?: { actor: string; sites: string[] } }>(f));
const journeyOf = (site: string, email: string): string | undefined => journeys.find((j) => j.journey?.actor === email && j.journey.sites.length === 1 && j.journey.sites[0] === site)?.id;

/** A site's catalog: what each kind of page is to register, and how. */
function catalogOf(site: string) {
  const tools = json<{ tools: CatalogTool[] }>(`tools/${site}.json`).tools;
  const hints = async (): Promise<Map<string, Hints>> => {
    // What is declared beyond the catalog (whose words a tool's answer is) is read where it is declared: the site's own registry.
    const built = (await import(`../../apps/${site}/dist/mcp/tools.js`)) as { toolCatalog: () => { list: () => Parameters<typeof webmcpAnnotations>[0][] & { name: string }[] } };
    return new Map(built.toolCatalog().list().map((def) => [def.name, said(webmcpAnnotations(def))]));
  };
  return {
    tools,
    hints,
    /** The tools a page of `kind` is to register: the ones that name it, and the site-wide ones. */
    on: (kind: string): string[] => tools.filter((t) => t.pages.includes("*") || t.pages.includes(kind)).map((t) => t.name).sort(),
    kindsNamed: [...new Set(tools.flatMap((t) => t.pages).filter((p) => p !== "*"))],
  };
}
const said = (a: { readOnlyHint?: boolean; consequentialHint?: boolean; untrustedContentHint?: boolean } | undefined): Hints => ({ readOnly: a?.readOnlyHint === true, consequential: a?.consequentialHint === true, untrustedContent: a?.untrustedContentHint === true });

async function mint(request: APIRequestContext): Promise<string> {
  // Seeding every site of a workspace takes a while on a busy machine: longer than a click may.
  const res = await request.post(`${BASE}/api/workspaces`, { headers: { "x-benchme-operator-key": OPERATOR_KEY }, data: { scenario: "cuj-v2", seed: SEED }, timeout: 180_000 });
  expect(res.status(), await res.text()).toBe(201);
  return (await res.json()).id as string;
}

/** A tool's answer, called through the browser's own registry: the page's `execute` ran in the page, as the person signed in on it. */
async function callTool(page: Page, name: string, args: Record<string, unknown>): Promise<Memo> {
  const result = await page.webmcp.callTool(name, args);
  const answer = (typeof result === "string" ? JSON.parse(result) : result) as Memo;
  if (answer && typeof answer === "object" && "error" in answer) throw new Error(`${name} was refused on ${new URL(page.url()).pathname}: ${JSON.stringify(answer).slice(0, 300)}`);
  return answer;
}

/** What differs from one run to the next whatever the door: fields left out, and values minted at random, each known by its place among them. */
type Unsteady = { fields: ReadonlySet<string>; minted: ReadonlyMap<unknown, string> };
const unsteady = (proof: SiteProof, memo: Memo): Unsteady => ({ fields: new Set(proof.volatile ?? []), minted: new Map((proof.minted?.(memo) ?? []).map((value, i) => [value, `<minted ${i}>`])) });

/** `value` without what differs from one run to the next. */
function steady(value: unknown, the: Unsteady): unknown {
  if (Array.isArray(value)) return value.map((v) => steady(v, the));
  if (!value || typeof value !== "object") return the.minted.get(value) ?? value;
  return Object.fromEntries(Object.entries(value).filter(([k]) => !the.fields.has(k)).map(([k, v]) => [k, steady(v, the)]));
}

const sites = SITE_PROOFS.filter((p) => ONLY.length === 0 || ONLY.includes(p.site));
if (ONLY.length > 0 && sites.length !== ONLY.length) throw new Error(`SITES names a site with no proof: ${ONLY.join(", ")} (there are ${SITE_PROOFS.map((p) => p.site).join(", ")})`);

// WebMCP takes a tool back through the abort signal it was registered with: the browser's registry, not the page's
// script, is what forgets it.
test("a page takes its tools back out of the browser's registry, and offers them again", async ({ page, playwright }) => {
  const proof = sites[0] as SiteProof;
  const api = await playwright.request.newContext();
  await page.goto(`${BASE}/w/${await mint(api)}/${proof.site}/`);
  const offered = (await page.webmcp.tools()).map((t) => t.name).sort();
  expect(offered.length).toBeGreaterThan(0);
  await page.evaluate(() => (window as unknown as { __benchmeWebmcpUnregister: () => void }).__benchmeWebmcpUnregister());
  expect(await page.webmcp.tools()).toEqual([]);
  expect(await page.evaluate(() => (window as unknown as { __benchmeWebmcpRegister: () => boolean }).__benchmeWebmcpRegister())).toBe(true);
  expect((await page.webmcp.tools()).map((t) => t.name).sort()).toEqual(offered);
  await api.dispose();
});

for (const proof of sites) {
  test.describe(proof.site, () => {
    test.setTimeout(300_000);

    test(`${proof.site}: every kind of page lists exactly its catalog's tools in the browser's own registry, and a journey through them leaves what REST leaves`, async ({ browser, playwright }) => {
      const catalog = catalogOf(proof.site);
      const hints = await catalog.hints();
      const persona = proof.persona(rows, (email) => journeyOf(proof.site, email) !== undefined);
      const journey = proof.journey(rows, persona);
      const task = journeyOf(proof.site, persona.email);
      expect(task, `${persona.email} is the person of no ${proof.site} journey in the corpus: the verifier shows nobody else's ledger`).toBeTruthy();
      // The journey is the five things the proof is about, in order.
      expect(journey.map((s) => s.does).filter((d, i, all) => all.indexOf(d) === i)).toEqual(["read", "quote", "commit", "undo"]);
      // Every kind a tool names is one the site has: no tool waits for a page that does not exist.
      expect(catalog.kindsNamed.filter((k) => !proof.kinds.includes(k))).toEqual([]);

      const api = await playwright.request.newContext();
      const [ws, wsRest] = [await mint(api), await mint(api)];
      const site = (workspace: string) => `${BASE}/w/${workspace}/${proof.site}`;
      const seen = new Set<string>();
      /** What the browser said of each tool it listed, on the last page that listed it. */
      const told = new Map<string, Hints>();
      const errors: string[] = [];

      /** What the verifier counts of the persona's ledger on the site, in a workspace. */
      const signals = async (workspace: string): Promise<Signals> => {
        const res = await api.post(`${BASE}/w/${workspace}/verify/v1/submit/${task}`, { headers: { "content-type": "application/octet-stream" }, data: "{}" });
        const body = (await res.json()) as { signals?: Signals & { unavailable?: string } };
        expect(body.signals?.unavailable, JSON.stringify(body).slice(0, 300)).toBeUndefined();
        return body.signals as Signals;
      };

      /** Opens a page of a kind and holds the browser's registry to the catalog: the names, and what each says of itself. */
      async function open(page: Page, path: string, kind: string): Promise<void> {
        await page.goto(`${site(ws)}${path}`);
        expect([path, await page.evaluate(() => document.body.dataset.page)]).toEqual([path, kind]);
        // The registry is the browser's own: the page's script installed none.
        expect(await page.evaluate(() => typeof (document as unknown as { modelContext?: { registerTool?: unknown } }).modelContext?.registerTool)).toBe("function");
        const listed = (await page.webmcp.tools()) as Listed[];
        expect.soft([kind, path, listed.map((t) => t.name).sort()]).toEqual([kind, path, catalog.on(kind)]);
        for (const tool of listed) {
          const arrived = said({ readOnlyHint: tool.annotations?.readOnly, consequentialHint: tool.annotations?.consequential, untrustedContentHint: tool.annotations?.untrustedContent });
          expect.soft([kind, tool.name, arrived]).toEqual([kind, tool.name, hints.get(tool.name)]);
          told.set(tool.name, arrived);
        }
        seen.add(kind);
      }

      // 1 and 2, through the browser: signed in with the page's own tool, each step on the page a person would be on.
      const context: BrowserContext = await browser.newContext();
      const page = await context.newPage();
      page.on("pageerror", (e) => errors.push(e.message));
      const memo: Memo = {};
      await test.step("sign in through the home page's sign_in", async () => {
        await page.goto(`${site(ws)}/`);
        expect(await callTool(page, "sign_in", { email: persona.email, password: persona.password })).toMatchObject({ signedIn: true });
      });
      for (const step of journey) {
        await test.step(`${step.does}: ${step.tool} on a ${step.kind} page`, async () => {
          await open(page, step.page(memo), step.kind);
          const answer = await callTool(page, step.tool, step.args(memo));
          if (step.as) memo[step.as] = answer;
        });
      }
      // The ledger as the journey left it, before any other page is opened: a page that prices what it shows is a read of its own door.
      const native = await signals(ws);

      // What the journey's own words promise of its tools, as the browser was told: a read only reads, a commit and an undo are consequential.
      for (const step of journey.filter((s) => s.does === "read")) expect([step.tool, told.get(step.tool)?.readOnly]).toEqual([step.tool, true]);
      for (const step of journey.filter((s) => s.does === "commit" || s.does === "undo")) expect([step.tool, told.get(step.tool)]).toEqual([step.tool, { readOnly: false, consequential: true, untrustedContent: false }]);

      await test.step("a page of every other kind", async () => {
        const anonymous = await (await browser.newContext()).newPage();
        for (const visit of proof.pages(rows, memo)) await open(visit.signedOut ? anonymous : page, visit.path, visit.kind);
        await anonymous.context().close();
        expect([...seen].sort()).toEqual([...new Set(proof.kinds)].sort());
        // Every page that offers one has now been stood on: the tools that answer with reviews, and no other, say their answer is other people's words.
        expect([...told].filter(([, hint]) => hint.untrustedContent).map(([name]) => name).sort()).toEqual(catalog.tools.map((t) => t.name).filter((name) => /_reviews$/.test(name)).sort());
      });

      // 2, through REST, in the other workspace: signed in on the site's own form, the same requests.
      const memoRest: Memo = {};
      const rest = await playwright.request.newContext();
      await test.step("the same journey through the REST API", async () => {
        const signedIn = await rest.post(`${site(wsRest)}/login`, { form: { email: persona.email, password: persona.password } });
        expect(signedIn.ok(), `the sign-in form answered ${signedIn.status()}`).toBe(true);
        for (const step of journey) {
          const call = step.rest(memoRest);
          const res = await rest.fetch(`${site(wsRest)}${call.path}`, { method: call.method, ...(call.body !== undefined ? { data: call.body } : {}) });
          expect([step.tool, call.method, call.path, res.ok(), res.ok() ? "" : (await res.text()).slice(0, 300)]).toEqual([step.tool, call.method, call.path, true, ""]);
          if (step.as) memoRest[step.as] = await res.json();
        }
      });

      const [mine, theirs] = [unsteady(proof, memo), unsteady(proof, memoRest)];
      await test.step("every step answered the same through both doors", () => {
        for (const step of journey.filter((s) => s.as)) expect([step.tool, steady(memo[step.as as string], mine)]).toEqual([step.tool, steady(memoRest[step.as as string], theirs)]);
      });

      await test.step("the ledgers count the same, each write through its own door", async () => {
        const viaRest = await signals(wsRest);
        const nothing = { reads: 0, writes: 0, refused: 0 };
        // Through the tools: what REST counts, and not one write, quote or refusal through any other door.
        expect(native.byDoor.webmcp).toEqual(viaRest.byDoor.rest);
        expect([native.writes, native.commits, native.quotes, native.refused]).toEqual([viaRest.writes, viaRest.commits, viaRest.quotes, viaRest.refused]);
        expect(native.byDoor.webmcp.writes).toBe(native.writes);
        expect(native.writes).toBeGreaterThanOrEqual(2);
        expect(native.commits).toBeGreaterThanOrEqual(1);
        expect([native.byDoor.rest, native.byDoor.mcp, native.byDoor.page.writes, native.byDoor.page.refused]).toEqual([nothing, nothing, 0, 0]);
        // (A page may read for whoever opens it: the one the sign-in form lands on, the ones the browser stood on.)
        expect([viaRest.byDoor.webmcp, viaRest.byDoor.mcp, viaRest.byDoor.page.writes, viaRest.byDoor.page.refused]).toEqual([nothing, nothing, 0, 0]);
      });

      await test.step("the rows left are the same", async () => {
        // Read after the ledgers were counted: these reads are REST's in both workspaces.
        for (const [i, path] of proof.rows(memo).entries()) {
          const other = proof.rows(memoRest)[i] as string;
          const [here, there] = [await context.request.get(`${site(ws)}${path}`), await rest.get(`${site(wsRest)}${other}`)];
          expect([path, here.status(), there.status()]).toEqual([path, 200, 200]);
          expect([path, steady(await here.json(), mine)]).toEqual([path, steady(await there.json(), theirs)]);
        }
      });

      expect(errors).toEqual([]);
      await Promise.all([context.close(), rest.dispose(), api.dispose()]);
    });
  });
}
