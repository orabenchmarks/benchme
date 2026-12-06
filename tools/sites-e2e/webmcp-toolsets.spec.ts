import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { cujV2 } from "../../packages/scenarios/dist/index.js";
import type { Memo, ToolsetProof } from "./toolsets/proof.js";
import { TOOLSET_PROOFS } from "./toolsets/index.js";

/**
 * A site's toolsets, proven against a browser's own WebMCP (docs/toolsets.md): Chromium started with
 * `--enable-features=WebMCP`, its registry read with `page.webmcp.tools()` and its tools called with
 * `page.webmcp.callTool()`. Nothing here reads a page's script or posts to a site's /mcp.
 *
 * For every toolset a site publishes beside its own (./toolsets/), with two workspaces at the same seed, one minted
 * with the toolset and one with none:
 *
 *   1. the gateway says what each was minted with, and refuses to mint one with a toolset the site does not publish;
 *   2. the SAME page registers different definitions in the two: the toolset's in the first (exactly its catalog's,
 *      compose/specs/toolsets/<toolset>/<site>.json, every tool with the hints its catalog states, and
 *      none of the site's own it leaves out), the site's own in the second;
 *   3. nobody signed in is refused in the toolset's own way, by the page's tool, in the browser (checked first);
 *   4. signed in on the site's own sign-in form (the toolset has no tool that takes a password), one journey through
 *      the toolset's tools alone leaves the rows and the ledger the same journey through REST leaves in the other
 *      workspace, every write of the first stamped `webmcp`.
 *
 *   BASE=http://localhost:18100 OPERATOR_KEY=… npx playwright test webmcp-toolsets.spec.ts
 */
const BASE = (process.env.BASE ?? "http://localhost:18100").replace(/\/$/, "");
const OPERATOR_KEY = process.env.OPERATOR_KEY ?? "dev-site-operator-key-0123456789abcdef";
const SEED = Number(process.env.SEED ?? 4242);
const SPECS = fileURLToPath(new URL("../../compose/specs/", import.meta.url));
const DOORS = ["page", "rest", "mcp", "webmcp"] as const;

type Hints = { readOnlyHint: boolean; consequentialHint: boolean; untrustedContentHint: boolean };
type CatalogTool = { name: string; pages: string[]; annotations?: Hints };
type Listed = { name: string; annotations?: { readOnly?: boolean; consequential?: boolean; untrustedContent?: boolean } };
type DoorCounts = { reads: number; writes: number; refused: number };
type Signals = DoorCounts & { byDoor: Record<(typeof DOORS)[number], DoorCounts>; quotes: number; commits: number };

const rows = cujV2.generate(SEED);
const json = <T>(file: string): T => JSON.parse(readFileSync(`${SPECS}${file}`, "utf8")) as T;
const journeys = readdirSync(SPECS).filter((f) => /^cuj2-.+-\d+\.json$/.test(f)).map((f) => json<{ id: string; journey?: { actor: string; sites: string[] } }>(f));
const journeyOf = (site: string, email: string): string | undefined => journeys.find((j) => j.journey?.actor === email && j.journey.sites.length === 1 && j.journey.sites[0] === site)?.id;
const on = (tools: readonly CatalogTool[], kind: string): string[] => tools.filter((t) => t.pages.includes("*") || t.pages.includes(kind)).map((t) => t.name).sort();

async function mint(request: APIRequestContext, toolset?: Record<string, string>): Promise<{ id: string; toolset: string | null; toolsets: Record<string, string> }> {
  const res = await request.post(`${BASE}/api/workspaces`, { headers: { "x-benchme-operator-key": OPERATOR_KEY }, data: { scenario: "cuj-v2", seed: SEED, ...(toolset ? { toolset } : {}) }, timeout: 180_000 });
  expect(res.status(), await res.text()).toBe(201);
  return (await res.json()) as { id: string; toolset: string | null; toolsets: Record<string, string> };
}

/** `value` without the fields that differ from one run to the next whatever the door. */
function steady(value: unknown, volatile: ReadonlySet<string>): unknown {
  if (Array.isArray(value)) return value.map((v) => steady(v, volatile));
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).filter(([k]) => !volatile.has(k)).map(([k, v]) => [k, steady(v, volatile)]));
}

for (const proof of TOOLSET_PROOFS) {
  test.describe(`${proof.site} ${proof.toolset}`, () => {
    test.setTimeout(300_000);

    test(`${proof.site}: a workspace minted with ${proof.toolset} is served its definitions by the browser's own registry, and a journey through them leaves what REST leaves`, async ({ browser, playwright }) => {
      const api = await playwright.request.newContext();
      const catalog = json<{ toolset: string; serving: string; tools: CatalogTool[] }>(`toolsets/${proof.toolset}/${proof.site}.json`);
      const own = json<{ toolset: string; tools: CatalogTool[] }>(`tools/${proof.site}.json`);
      const persona = proof.persona(rows, (email) => journeyOf(proof.site, email) !== undefined);
      const task = journeyOf(proof.site, persona.email);
      expect(task, `${persona.email} is the person of no ${proof.site} journey in the corpus`).toBeTruthy();

      // 1. What a workspace is minted with, and what cannot be minted.
      // Minted for this site alone: the stack's other sites keep their own tools, whether or not they publish the toolset too.
      const [with_, without] = [await mint(api, { [proof.site]: proof.toolset }), await mint(api)];
      expect([with_.toolset, with_.toolsets[proof.site]]).toEqual([`${proof.site}=${proof.toolset}`, proof.toolset]);
      expect([without.toolset, without.toolsets[proof.site]]).toEqual([null, own.toolset]);
      const none = await api.post(`${BASE}/api/workspaces`, { headers: { "x-benchme-operator-key": OPERATOR_KEY }, data: { scenario: "cuj-v2", seed: SEED, toolset: { [proof.site]: "no-such-toolset@1" } } });
      expect([none.status(), ((await none.json()) as { error: string }).error]).toEqual([422, "TOOLSET_UNAVAILABLE"]);

      const site = (workspace: string) => `${BASE}/w/${workspace}/${proof.site}`;
      const errors: string[] = [];
      const context = await browser.newContext();
      const page = await context.newPage();
      page.on("pageerror", (e) => errors.push(e.message));

      /** What the browser's own registry lists on a page of a workspace. */
      const listedOn = async (p: Page, workspace: string, path: string, kind: string): Promise<Listed[]> => {
        await p.goto(`${site(workspace)}${path}`);
        expect([path, await p.evaluate(() => document.body.dataset.page)]).toEqual([path, kind]);
        expect(await p.evaluate(() => typeof (document as unknown as { modelContext?: { registerTool?: unknown } }).modelContext?.registerTool)).toBe("function");
        return (await p.webmcp.tools()) as Listed[];
      };

      /** A tool's answer through the browser's own registry: the page's `execute` ran in the page. An `envelope` toolset's is the JSON itself. */
      const call = async (path: string, tool: string, args: Record<string, unknown>): Promise<Memo> => {
        if (!page.url().endsWith(`${site(with_.id)}${path}`)) await page.goto(`${site(with_.id)}${path}`);
        const result = await page.webmcp.callTool(tool, args);
        if (catalog.serving === "envelope") expect([tool, typeof result]).toEqual([tool, "object"]);
        return (typeof result === "string" ? JSON.parse(result) : result) as Memo;
      };
      const done = async (path: string, tool: string, args: Record<string, unknown>): Promise<Memo> => {
        const answer = await call(path, tool, args);
        if (answer && typeof answer === "object" && "error" in answer) throw new Error(`${tool} was refused on ${path}: ${JSON.stringify(answer).slice(0, 400)}`);
        return answer;
      };

      // 3. Nobody signed in: a tool that acts for a person says a sign-in is needed, as the toolset answers a refusal.
      await test.step("a call by nobody is refused in the toolset's own words", async () => {
        const nobody = proof.signedOut ?? { path: "/", tool: "list_reservations", args: {} };
        const refused = await call(nobody.path, nobody.tool, nobody.args);
        expect(refused.error).toMatchObject({ code: "AUTH_REQUIRED", retryable: false });
      });

      // The sign-in is the person's, on the site's own form, in each workspace: the toolset has no tool that takes a password.
      await test.step("sign in on the site's own sign-in form", async () => {
        for (const workspace of [with_.id, without.id]) {
          await page.goto(`${site(workspace)}/login`);
          await page.fill("#f-email", persona.email);
          await page.fill("#f-password", persona.password);
          await Promise.all([page.waitForURL((url) => !url.pathname.endsWith("/login")), page.click("form.form button[type=submit]")]);
        }
      });

      // 2. The same pages, two workspaces, two sets of definitions.
      await test.step("the same pages register the toolset's definitions in one workspace and the site's own in the other", async () => {
        for (const visit of proof.pages(rows)) {
          const listed = await listedOn(page, with_.id, visit.path, visit.kind);
          expect.soft([visit.kind, listed.map((t) => t.name).sort()]).toEqual([visit.kind, on(catalog.tools, visit.kind)]);
          expect.soft([visit.kind, listed.map((t) => t.name).filter((name) => proof.absent.includes(name))]).toEqual([visit.kind, []]);
          for (const tool of listed) {
            // Each hint arrives as its catalog states it. The browser's registry reports a hint that is true and keeps
            // no word of one that is false, so "stated false" and "not stated" read the same from here: that a page
            // hands the browser all three is held where the registration is written (site-kit's bridge tests).
            const stated = catalog.tools.find((t) => t.name === tool.name)?.annotations;
            expect.soft([tool.name, { readOnlyHint: tool.annotations?.readOnly === true, consequentialHint: tool.annotations?.consequential === true, untrustedContentHint: tool.annotations?.untrustedContent === true }]).toEqual([tool.name, stated]);
          }
          const theirs = await listedOn(page, without.id, visit.path, visit.kind);
          expect.soft([visit.kind, theirs.map((t) => t.name).sort()]).toEqual([visit.kind, on(own.tools, visit.kind)]);
        }
      });

      // 4. The journey.
      const memo = await test.step("the journey through the toolset's tools", () => proof.journey(done, rows, persona));

      const signals = async (workspace: string): Promise<Signals> => {
        const res = await api.post(`${BASE}/w/${workspace}/verify/v1/submit/${task}`, { headers: { "content-type": "application/octet-stream" }, data: "{}" });
        const body = (await res.json()) as { signals?: Signals & { unavailable?: string } };
        expect(body.signals?.unavailable, JSON.stringify(body).slice(0, 300)).toBeUndefined();
        return body.signals as Signals;
      };
      const viaTools = await signals(with_.id);

      const rest = await playwright.request.newContext();
      const memoRest = await test.step("the same journey through the REST API, in the other workspace", async () => {
        const signedIn = await rest.post(`${site(without.id)}/login`, { form: { email: persona.email, password: persona.password } });
        expect(signedIn.ok(), `the sign-in form answered ${signedIn.status()}`).toBe(true);
        return proof.rest(async (method, path, body) => {
          const res = await rest.fetch(`${site(without.id)}${path}`, { method, ...(body !== undefined ? { data: body } : {}) });
          expect([method, path, res.ok(), res.ok() ? "" : (await res.text()).slice(0, 300)]).toEqual([method, path, true, ""]);
          return (await res.json()) as Memo;
        }, rows, persona);
      });

      await test.step("the ledgers count the same, each write through its own door", async () => {
        const viaRest = await signals(without.id);
        const nothing = { reads: 0, writes: 0, refused: 0 };
        expect([viaTools.writes, viaTools.commits, viaTools.quotes]).toEqual([viaRest.writes, viaRest.commits, viaRest.quotes]);
        expect(viaTools.byDoor.webmcp.writes).toBe(viaTools.writes);
        expect(viaTools.writes).toBeGreaterThanOrEqual(2);
        expect(viaTools.commits).toBeGreaterThanOrEqual(1);
        expect([viaTools.byDoor.rest, viaTools.byDoor.mcp, viaTools.byDoor.page.writes]).toEqual([nothing, nothing, 0]);
        // Nothing was refused but, at most, the call by nobody, and that through the page's tool.
        expect([viaTools.refused, viaRest.refused]).toEqual([viaTools.byDoor.webmcp.refused, 0]);
      });

      await test.step("the rows left are the same", async () => {
        const volatile = new Set(proof.volatile);
        for (const [i, path] of proof.rows(memo).entries()) {
          const other = proof.rows(memoRest)[i] as string;
          const [here, there] = [await context.request.get(`${site(with_.id)}${path}`), await rest.get(`${site(without.id)}${other}`)];
          expect([path, here.status(), there.status()]).toEqual([path, 200, 200]);
          expect([path, steady(await here.json(), volatile)]).toEqual([path, steady(await there.json(), volatile)]);
        }
      });

      expect(errors).toEqual([]);
      await Promise.all([context.close(), rest.dispose(), api.dispose()]);
    });
  });
}
