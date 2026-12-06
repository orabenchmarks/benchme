import type { DoorSet } from "@benchme/core";
import { appInfo, type ScenarioRegistry } from "@benchme/scenarios";
import type { AppRegistry } from "../app-registry.js";
import type { WorkspaceService } from "../workspace-service.js";
import { scenarioCards, type ScenarioCard } from "./cards.js";
import { heroExample } from "./hero.js";
import type { NavView } from "./layout.js";
import type { SitePicture } from "./page-files.js";
import type { LandingView } from "./page.js";
import type { ScenarioPageView } from "./scenario-page.js";
import { doorPicture, siteTiles } from "./sites.js";
import type { ITaskLists } from "./task-lists.js";
import { NO_CATALOGS, type IToolCatalogs } from "./tool-catalogs.js";

export type PortalViewDeps = {
  apps: AppRegistry;
  scenarios: ScenarioRegistry;
  service: Pick<WorkspaceService, "validate" | "urls">;
  /** The deployment's doors. */
  doors: DoorSet;
  publicBaseUrl: string;
  /** The public task lists this deployment carries. */
  lists: ITaskLists;
  /** Whether the registry has anything behind an open door to list (the bar links it only then). */
  registry: boolean;
  /** The sites' tool catalogs this deployment carries (tool-catalogs.ts); none, and every app is shown without its tools. */
  catalogs?: IToolCatalogs;
  /** The pictures of the sites (page-files.ts); none, and the sites are shown without. */
  pictures?: ReadonlyMap<string, SitePicture>;
  /** Where the bar's "Leaderboards" link goes (BENCHME_LEADERBOARDS_URL); null, no such link. */
  leaderboardsUrl?: string | null;
};

export type PortalViews = { landing: LandingView; scenarios: ReadonlyMap<string, ScenarioPageView> };

/**
 * What the front page and every scenario's page show, computed once: a deployment's doors, apps, task lists and
 * pictures do not change while it runs.
 */
export function portalViews(d: PortalViewDeps): PortalViews {
  const cards = scenarioCards({ scenarios: d.scenarios, apps: d.apps, service: d.service, doors: d.doors, publicBaseUrl: d.publicBaseUrl, lists: d.lists, catalogs: d.catalogs ?? NO_CATALOGS });
  const pictures = d.pictures ?? new Map<string, SitePicture>();
  const nav: NavView = { registry: d.registry, leaderboards: d.leaderboardsUrl ?? null };
  const current = cards.find((c) => c.current) ?? null;
  const landing: LandingView = {
    cards,
    apps: d.apps.listed().map((a) => ({ key: a.name, name: appInfo(a.name).name, seeded: a.seeded, mcp: a.mcp })),
    doors: d.doors.list(),
    registry: d.registry,
    nav,
    publicBaseUrl: d.publicBaseUrl,
    hero: heroExample(cards, d.service),
    sites: current ? siteTiles([...current.sites, ...current.missing], pictures) : [],
    pictures,
    pagePicture: doorPicture(pictures),
  };
  return { landing, scenarios: new Map(cards.map((c) => [c.key, scenarioView(c, d, nav, pictures)])) };
}

function scenarioView(c: ScenarioCard, d: PortalViewDeps, nav: NavView, pictures: ReadonlyMap<string, SitePicture>): ScenarioPageView {
  const s = d.scenarios.get(c.key);
  return {
    key: c.key,
    title: c.title,
    about: c.about,
    links: c.links,
    sites: c.sites,
    missing: c.missing,
    doors: c.doors,
    mint: c.mint,
    toolset: c.toolset,
    tasks: d.lists.listOf(s),
    corpusTasks: s.docs.corpus?.tasks ?? null,
    registry: d.registry,
    nav,
    apps: c.apps,
    pictures,
  };
}
