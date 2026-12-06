import { DOORS, type Door, type DoorSet } from "@benchme/core";
import { appInfo, sitesOf, type Scenario, type ScenarioRegistry } from "@benchme/scenarios";
import type { AppRegistry } from "../app-registry.js";
import { WorkspaceError, type WorkspaceService } from "../workspace-service.js";
import { scenarioApps, toolTotal, type AppView } from "./apps/views.js";
import { blob } from "./source.js";
import type { ITaskLists } from "./task-lists.js";
import { NO_CATALOGS, type IToolCatalogs } from "./tool-catalogs.js";

export { SOURCE_URL } from "./source.js";

export type SiteView = { key: string; name: string };
export type LinkView = { label: string; href: string };

/** One scenario as the front page shows it. Everything on it comes from the scenario's own data and this deployment. */
export type ScenarioCard = {
  key: string;
  title: string;
  /** A few sentences about it: what its own page says. */
  about: string;
  /** What its card says, from its `docs`, in plain words: a few words under its title, two sentences, and how its outcome is known. */
  caption: string;
  summary: string;
  checked: string;
  /** Whether it is the current benchmark: the first card, and marked so. */
  current: boolean;
  /** The scenario's own page on this deployment: its tasks, where it publishes them. */
  page: string;
  /** The sites its tasks are about that this deployment serves. */
  sites: SiteView[];
  /** The ones it does not. */
  missing: SiteView[];
  /** The doors this deployment serves its sites through: pages always, and each other door that is open and that one of its sites has. */
  doors: Door[];
  /** How many tasks its corpus holds, where it has one: the public list's own count when this deployment carries it. */
  tasks: number | null;
  /** How many focus areas its tasks are in, where this deployment carries a list whose tasks have them. */
  areas: number | null;
  /** The seed its corpus is written against, where it has one: the seed its command mints. */
  seed: number | null;
  /**
   * Its write-up, then its public task list. Never its answer keys or their derivations: an agent under test can
   * open these pages, and they stay one step further away, in the repository.
   */
  links: LinkView[];
  /**
   * The command that mints a workspace of it here (at its corpus's seed, where it has one, and with its sites' own
   * toolset named, where they have toolsets), or null where this deployment cannot.
   */
  mint: string | null;
  /** The toolset that command names (`exampleToolset`): null where its sites have none to choose between. */
  toolset: string | null;
  /** Its apps, each with its tools where there are tools to show (apps/views.ts): what its own page's Apps section shows. */
  apps: AppView[];
  /** How many tools its apps have between them, where any are shown here; null where none is. */
  toolCount: number | null;
};

/** One plain fact on a card: a number and what it counts ("6 sites", "163 tools", "150 tasks"), or a few words alone (how it is checked). */
export type CardFact = { kind: "sites" | "tools" | "tasks" | "checked"; count: number | null; text: string };

export type CardDeps = {
  scenarios: ScenarioRegistry;
  apps: AppRegistry;
  service: Pick<WorkspaceService, "validate">;
  /** The deployment's doors. */
  doors: DoorSet;
  publicBaseUrl: string;
  /** The public task lists this deployment carries (none: each card counts its corpus from its metadata). */
  lists?: ITaskLists;
  /** The sites' tool catalogs this deployment carries (none: every app is shown without its tools). */
  catalogs?: IToolCatalogs;
};

/** What a person sees a door called. */
export const DOOR_LABELS: Readonly<Record<Door, string>> = { page: "Pages", rest: "REST", mcp: "MCP", webmcp: "WebMCP" };

/** "their pages", "their pages and MCP", "their pages, REST, MCP and WebMCP": the ways in, said in a sentence. */
export const waysIn = (doors: readonly Door[]): string => {
  const names = ["their pages", ...doors.filter((d) => d !== "page").map((d) => DOOR_LABELS[d])];
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
};

/**
 * The order the cards are shown in: the current benchmark first, then the older ones, newest first, then the studies.
 * A scenario this list does not know yet follows them, in the registry's order. The registry's own order is left
 * alone: other things read it (the shared workspace robots.txt advertises is its first scenario's).
 */
export const CARD_ORDER: readonly string[] = ["cuj-v2", "cuj-v1", "webmcp-v1", "acme-v1", "shops-v1", "guide-v1", "web-v1"];

/** `list` in the order its cards are shown: CARD_ORDER's, in its order, then the rest as they came. */
export function inShowOrder<T extends { key: string }>(list: readonly T[], order: readonly string[] = CARD_ORDER): T[] {
  const rank = (key: string) => (order.includes(key) ? order.indexOf(key) : order.length);
  return list.map((item, at) => ({ item, at })).sort((a, b) => rank(a.item.key) - rank(b.item.key) || a.at - b.at).map(({ item }) => item);
}

/** Every registered scenario's card, in the order they are shown; the current benchmark's, CARD_ORDER's first, is marked. */
export function scenarioCards(d: CardDeps): ScenarioCard[] {
  return inShowOrder(d.scenarios.list()).map((s) => cardOf(s, d));
}

/** The workspace inbox: every workspace's mail, which a scenario may list among its apps and nobody counts as a site. */
const INBOX = "mail";

/**
 * At most four plain facts for a card: how many sites it is about (where it is about several: one app such as the
 * guide is one site or a network of them, which its caption says better than a count), how many tools those sites
 * have between them (where any are shown here), how many tasks it has (where it has any), and how its outcome is
 * known. Its doors, its seed and its files are on its own page.
 */
export function cardFacts(c: Pick<ScenarioCard, "sites" | "missing" | "tasks" | "checked"> & Partial<Pick<ScenarioCard, "toolCount">>): CardFact[] {
  const sites = [...c.sites, ...c.missing].filter((site) => site.key !== INBOX).length;
  const tools = c.toolCount ?? null;
  return [
    ...(sites > 1 ? [{ kind: "sites" as const, count: sites, text: "sites" }] : []),
    ...(tools === null ? [] : [{ kind: "tools" as const, count: tools, text: tools === 1 ? "tool" : "tools" }]),
    ...(c.tasks === null ? [] : [{ kind: "tasks" as const, count: c.tasks, text: c.tasks === 1 ? "task" : "tasks" }]),
    { kind: "checked" as const, count: null, text: c.checked },
  ];
}

function cardOf(s: Scenario, d: CardDeps): ScenarioCard {
  const named = sitesOf(s).map((key) => ({ key, name: appInfo(key).name }));
  const sites = named.filter((site) => d.apps.get(site.key));
  const doors = DOORS.filter((door) => d.doors.has(door) && (door === "page" || sites.some((site) => (appInfo(site.key).doors as readonly string[]).includes(door))));
  const corpus = s.docs.corpus;
  const links: LinkView[] = [{ label: "The write-up", href: blob(s.docs.page) }];
  if (corpus) links.push({ label: "The task list in the repository", href: blob(corpus.public) });
  const list = d.lists?.listOf(s) ?? null;
  const areas = list ? new Set(list.map((t) => t.area).filter((a): a is string => a !== null)).size : 0;
  const apps = scenarioApps(s, { apps: d.apps, doors: d.doors, catalogs: d.catalogs ?? NO_CATALOGS });
  const toolset = exampleToolset(apps);
  return {
    key: s.key,
    title: s.title,
    about: s.about,
    caption: s.docs.caption,
    summary: s.docs.summary,
    checked: s.docs.checked,
    current: s.key === CARD_ORDER[0],
    page: `/scenarios/${encodeURIComponent(s.key)}`,
    sites,
    missing: named.filter((site) => !d.apps.get(site.key)),
    doors,
    tasks: list ? list.length : (corpus?.tasks ?? null),
    areas: areas > 0 ? areas : null,
    seed: corpus?.seed ?? null,
    links,
    mint: mintable(s, d) ? mintCommand(d.publicBaseUrl, mintBody(s.key, corpus?.seed ?? null, toolset)) : null,
    toolset,
    apps,
    toolCount: toolTotal(apps),
  };
}

/** Whether this deployment would mint a workspace of `s` (it serves every app the scenario names). */
export function mintable(s: Scenario, d: Pick<CardDeps, "service">): boolean {
  try {
    d.service.validate({ scenario: s.key });
    return true;
  } catch (err) {
    if (err instanceof WorkspaceError) return false;
    throw err;
  }
}

/**
 * The toolset a scenario's mint example names: its sites' own (docs/toolsets.md), where every site whose tools are
 * shown here has the same one. Naming it changes nothing, since a workspace minted without a toolset is served each
 * site's own: it is there so the command a person copies works as it is and shows where another toolset goes. Null
 * where no site of the scenario has toolsets (a request that names one is refused there) or they do not agree.
 */
export function exampleToolset(apps: readonly Pick<AppView, "toolset">[]): string | null {
  const own = new Set(apps.flatMap((a) => (a.toolset ? [a.toolset.id] : [])));
  const [only] = [...own];
  return own.size === 1 && only !== undefined ? only : null;
}

/**
 * What a mint example asks for, in the order a person reads it: the scenario, its corpus's seed, a toolset (one for
 * every site, or one for the sites it names). Each only where there is one.
 */
export const mintBody = (scenario: string, seed: number | null, toolset: string | Readonly<Record<string, string>> | null): Record<string, unknown> => ({ scenario, ...(seed === null ? {} : { seed }), ...(toolset === null ? {} : { toolset }) });

/** What a copy button copies, said: "the command that mints a cuj-v1 workspace", "… an acme-v1 workspace". */
export const mintsWhat = (key: string): string => `the command that mints ${/^[aeiou]/i.test(key) ? "an" : "a"} ${key} workspace`;

/** The curl that mints a workspace with `body`, as a person pastes it into a shell: the address on a line of its own, then one option a line. */
export const mintCommand = (publicBaseUrl: string, body: Record<string, unknown>): string =>
  ["curl -s -X POST", `${publicBaseUrl.replace(/\/+$/, "")}/api/workspaces`, `-H 'content-type: application/json'`, `-d '${JSON.stringify(body)}'`].join(" \\\n  ");

/** The words of a query, as a search box reads them. */
export const queryTerms = (query: string): string[] => normalize(query).split(/\s+/).filter(Boolean);

/** Text as the search box compares it: lower case, accents dropped. The page's script reads a query the same way. */
export const normalize = (text: string): string =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
