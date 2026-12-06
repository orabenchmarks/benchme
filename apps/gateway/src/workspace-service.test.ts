import { DoorSet } from "@benchme/core";
import { ScenarioRegistry, scenarios, type Scenario } from "@benchme/scenarios";
import { describe, expect, it } from "vitest";
import { AppRegistry } from "./app-registry.js";
import { seedTargetsFor } from "./seeder.js";
import { WorkspaceError, WorkspaceService, type WorkspaceServiceDeps } from "./workspace-service.js";

/** Only what validate()/advertised()/urls() read — no database, no seeder. */
function service(apps: AppRegistry, registry: ScenarioRegistry = scenarios, doors?: DoorSet): WorkspaceService {
  const deps = { scenarios: registry, apps, publicBaseUrl: "https://benchme.test/", defaultTtlSeconds: 3600, maxTtlSeconds: 7200, doors };
  return new WorkspaceService(deps as unknown as WorkspaceServiceDeps);
}

const empty = scenarios.get("shops-v1").generate(1);
const named = (key: string, apps: readonly string[]): Scenario => ({ key, description: key, apps, generate: () => empty });

describe("WorkspaceService — the apps a scenario advertises", () => {
  it("advertises a scenario's own apps in its order, unlisted ones included; every listed app otherwise", () => {
    const apps = new AppRegistry({ warehouse: "http://w", guide: "http://g", mail: "http://m" }, [], [], [], [], ["guide", "mail"]);
    const reg = new ScenarioRegistry().register(named("two", ["mail", "guide"])).register({ ...named("plain", []), apps: undefined });
    const s = service(apps, reg);
    expect(s.advertised("two").map((a) => a.name)).toEqual(["mail", "guide"]);
    expect(s.advertised("plain").map((a) => a.name)).toEqual(["warehouse"]);
    expect(s.urls({ id: "ws_0123456789ab", scenario: "two", doors: null }).apps).toEqual({
      mail: "https://benchme.test/w/ws_0123456789ab/mail",
      guide: "https://benchme.test/w/ws_0123456789ab/guide",
    });
  });

  it("refuses to mint a scenario whose apps the deployment does not serve (422 SCENARIO_UNAVAILABLE)", () => {
    const s = service(new AppRegistry({ warehouse: "http://w" }, []));
    let caught: unknown;
    try {
      s.validate({ scenario: "guide-v1" });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(WorkspaceError);
    expect(caught).toMatchObject({ status: 422, code: "SCENARIO_UNAVAILABLE" });
    expect((caught as Error).message).toContain("guide");
    expect(s.validate({ scenario: "acme-v1" })).toEqual({ ttl: 3600, doors: null, toolset: null });
  });

  it("serves guide-v1 where the guide is routed", () => {
    const s = service(new AppRegistry({ warehouse: "http://w", guide: "http://g" }, [], [], [], [], ["guide"]));
    expect(s.validate({ scenario: "guide-v1", seed: 104_729 })).toEqual({ ttl: 3600, doors: null, toolset: null });
    expect(Object.keys(s.urls({ id: "ws_0123456789ab", scenario: "guide-v1", doors: null }).apps)).toEqual(["guide"]);
  });
});

// The six cuj-v2 sites need nothing new of the gateway: a deployment serves them unlisted, as it serves the nine
// older sites, and `Scenario.apps` does the rest. (That a deployment file lists them so is held by the app catalog's
// own test, packages/scenarios/src/apps.test.ts.)
describe("WorkspaceService — the cuj-v2 sites", () => {
  const SITES = ["market", "air", "stays", "tables", "tickets", "care"];
  const LISTED = ["warehouse", "mail"];
  const served = (unlisted: readonly string[]) => new AppRegistry(Object.fromEntries([...LISTED, ...SITES].map((name) => [name, `http://${name}`])), [...LISTED, ...SITES], [], [], [], unlisted);
  const id = "ws_0123456789ab";
  const others = scenarios.list().filter((x) => x.key !== "cuj-v2");

  it("are advertised, in the scenario's order with the inbox last, by a cuj-v2 workspace, and it can be minted", () => {
    const s = service(served(SITES));
    expect(s.validate({ scenario: "cuj-v2", seed: 4242 })).toEqual({ ttl: 3600, doors: null, toolset: null });
    expect(Object.keys(s.urls({ id, scenario: "cuj-v2", doors: null }).apps)).toEqual([...SITES, "mail"]);
  });

  it("are advertised by no other scenario's workspace, and seeded for none, while the deployment keeps them unlisted", () => {
    const apps = served(SITES);
    const s = service(apps);
    const targets = seedTargetsFor(apps, scenarios);
    for (const other of others) {
      expect([other.key, Object.keys(s.urls({ id, scenario: other.key, doors: null }).apps).filter((name) => SITES.includes(name))]).toEqual([other.key, []]);
      expect([other.key, targets({ scenario: other.key }).map((a) => a.name)]).toEqual([other.key, LISTED]);
    }
    expect(targets({ scenario: "cuj-v2" }).map((a) => a.name)).toEqual([...LISTED, ...SITES]);
  });

  // What the unlisted flag is for: left listed, every scenario that names no apps of its own would carry the six.
  it("would be in acme-v1's workspaces, and seeded for every scenario, were they left listed", () => {
    const apps = served([]);
    expect(Object.keys(service(apps).urls({ id, scenario: "acme-v1", doors: null }).apps)).toEqual([...LISTED, ...SITES]);
    for (const other of others) expect(seedTargetsFor(apps, scenarios)({ scenario: other.key }).map((a) => a.name)).toEqual([...LISTED, ...SITES]);
  });

  it("cannot be minted where the deployment does not serve its sites (422 SCENARIO_UNAVAILABLE), and other scenarios still can", () => {
    const s = service(new AppRegistry({ warehouse: "http://w", mail: "http://m" }, []));
    expect(() => s.validate({ scenario: "cuj-v2" })).toThrow(/needs market, air, stays, tables, tickets, care/);
    expect(s.validate({ scenario: "acme-v1" })).toEqual({ ttl: 3600, doors: null, toolset: null });
  });
});

describe("WorkspaceService — the doors a workspace is served through", () => {
  // warehouse has every capability; mail an MCP server and WebMCP, no NLWeb.
  const apps = new AppRegistry({ warehouse: "http://w", mail: "http://m" }, [], ["warehouse", "mail"], ["warehouse"], ["warehouse", "mail"]);
  const id = "ws_0123456789ab";
  const at = (path: string) => `https://benchme.test/w/${id}/${path}`;

  it("validates the doors a workspace asks for against DOORS, pages always among them (422 UNKNOWN_DOOR)", () => {
    const s = service(apps);
    expect(s.validate({ scenario: "acme-v1", doors: ["webmcp"] }).doors?.list()).toEqual(["page", "webmcp"]);
    expect(s.validate({ scenario: "acme-v1", doors: [] }).doors?.list()).toEqual(["page"]);
    let caught: unknown;
    try {
      s.validate({ scenario: "acme-v1", doors: ["page", "ftp"] });
    } catch (err) {
      caught = err;
    }
    expect(caught).toMatchObject({ status: 422, code: "UNKNOWN_DOOR", message: 'unknown door "ftp": the doors are page, rest, mcp, webmcp' });
  });

  it("serves a workspace through its own doors, else the deployment's", () => {
    const s = service(apps, scenarios, DoorSet.parse("page,webmcp"));
    expect(s.doorsOf({ doors: null }).list()).toEqual(["page", "webmcp"]);
    expect(s.doorsOf({ doors: ["page", "rest"] }).list()).toEqual(["page", "rest"]);
    expect(service(apps).doorsOf({ doors: null }).list()).toEqual(["page", "rest", "mcp", "webmcp"]);
  });

  // One open door per case beside the pages: each map is filled only by its own door.
  it.each([
    [[], { mcp: {}, ask: {}, askMcp: {}, webmcp: {} }],
    [["rest"], { mcp: {}, ask: { warehouse: at("warehouse/ask") }, askMcp: {}, webmcp: {} }],
    [["mcp"], { mcp: { warehouse: at("warehouse/mcp"), mail: at("mail/mcp") }, ask: {}, askMcp: { warehouse: at("warehouse/ask/mcp") }, webmcp: {} }],
    [["webmcp"], { mcp: {}, ask: {}, askMcp: {}, webmcp: { warehouse: at("warehouse/"), mail: at("mail/") } }],
  ])("advertises, beside every app's pages, only what is behind the open doors: %j", (open, expected) => {
    const urls = service(apps).urls({ id, scenario: "acme-v1", doors: ["page", ...(open as string[])] as never });
    expect(urls.apps).toEqual({ warehouse: at("warehouse"), mail: at("mail") });
    expect({ mcp: urls.mcp, ask: urls.ask, askMcp: urls.askMcp, webmcp: urls.webmcp }).toEqual(expected);
  });
});
