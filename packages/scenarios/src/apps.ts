/** A way into an app besides its pages, which every app has: its REST API, its MCP server, its pages' WebMCP tools. */
export type AppDoor = "rest" | "mcp" | "webmcp";

/**
 * What a person calls an app the scenarios' workspaces serve, and the ways into it its code has besides its pages.
 *
 * An `unlisted` app belongs to the scenarios that name it (`Scenario.apps`) and to no other: a deployment that serves
 * it names it in the gateway's UNLISTED_APPS, which keeps it out of every other scenario's workspaces (their urls,
 * their portal page) and out of what they wait on to be seeded. The gateway reads its own configuration, not this
 * flag; a test holds the deployments this repository ships (compose.yaml, the chart) to it, so an app added to one
 * cannot be left listed by forgetting.
 */
export type AppInfo = { readonly name: string; readonly doors: readonly AppDoor[]; readonly unlisted?: true };

const EVERY_DOOR: readonly AppDoor[] = ["rest", "mcp", "webmcp"];

/**
 * The apps by their key (the gateway's APP_TARGETS, `Scenario.apps`), for whoever presents a scenario to a person
 * choosing one: the deployment's front page names a scenario's sites from here, and says which doors they have. A
 * name is the one the app gives itself (a test holds the branded ones to the app's own source). `doors` are what the
 * app's code serves: NLWeb's `/ask` counts as REST and its `/ask/mcp` as MCP. A deployment may close any of them.
 */
export const APP_INFO: Readonly<Record<string, AppInfo>> = {
  warehouse: { name: "Warehouse", doors: EVERY_DOOR },
  helpdesk: { name: "Helpdesk", doors: EVERY_DOOR },
  vaultdocs: { name: "Document vault", doors: EVERY_DOOR },
  data: { name: "Company site", doors: [] },
  mail: { name: "Workspace inbox", doors: EVERY_DOOR },
  hotels: { name: "Larchmere Stays", doors: EVERY_DOOR, unlisted: true },
  flights: { name: "Tallowmere Flights", doors: EVERY_DOOR, unlisted: true },
  dining: { name: "Thistlecombe Tables", doors: EVERY_DOOR, unlisted: true },
  pizza: { name: "Marlivo Pizza", doors: EVERY_DOOR, unlisted: true },
  cinema: { name: "Orrowen Cinemas", doors: EVERY_DOOR, unlisted: true },
  sports: { name: "Brackenford Sports", doors: EVERY_DOOR, unlisted: true },
  homes: { name: "Corvane Homes", doors: EVERY_DOOR, unlisted: true },
  clinic: { name: "Calvenor Clinics", doors: EVERY_DOOR, unlisted: true },
  events: { name: "Fennick Events", doors: EVERY_DOOR, unlisted: true },
  // The sites of cuj-v2 (docs/scenarios/cuj-v2-design.md, section 3), by site id.
  market: { name: "Halden Audio", doors: EVERY_DOOR, unlisted: true },
  air: { name: "Tallowmere Air", doors: EVERY_DOOR, unlisted: true },
  stays: { name: "Larchmere Stays", doors: EVERY_DOOR, unlisted: true },
  tables: { name: "Thistlecombe Tables", doors: EVERY_DOOR, unlisted: true },
  tickets: { name: "Orrowen", doors: EVERY_DOOR, unlisted: true },
  care: { name: "Calvenor Health", doors: EVERY_DOOR, unlisted: true },
  wrenfield: { name: "Wrenfield Flowers", doors: [] },
  halden: { name: "Halden Audio", doors: [] },
  quillfeather: { name: "Quillfeather Coffee", doors: [] },
  guide: { name: "Shortlist", doors: [], unlisted: true },
  web: { name: "Site network", doors: [], unlisted: true },
  verify: { name: "Verifier", doors: [] },
};

/** What is known of the app with `key`: its entry, or its key for a name and pages alone for an app the catalog does not know. */
export const appInfo = (key: string): AppInfo => (Object.hasOwn(APP_INFO, key) ? (APP_INFO[key] as AppInfo) : { name: key, doors: [] });

/** The apps that belong only to the scenarios that name them: what a deployment serving them lists in UNLISTED_APPS. */
export const unlistedApps = (): string[] => Object.keys(APP_INFO).filter((key) => APP_INFO[key]?.unlisted === true);
