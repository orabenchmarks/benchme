import type { DoorSet } from "@benchme/core";
import type { FastifyInstance } from "fastify";
import type { AppRegistry } from "../app-registry.js";
import type { ScenarioRegistry } from "@benchme/scenarios";
import { openCapabilities } from "../capabilities.js";
import { appPage, unknownAppPage, unknownToolsetPage } from "../landing/apps/page.js";
import { withToolset } from "../landing/apps/views.js";
import { ICON_LINKS, MAKER_META } from "../landing/brand.js";
import { mintBody, mintCommand } from "../landing/cards.js";
import { pictureKey, type SitePicture } from "../landing/page-files.js";
import { landingPage } from "../landing/page.js";
import { FILTER_NAMES, scenarioPage, unknownScenarioPage, type TaskFilters } from "../landing/scenario-page.js";
import type { ITaskLists } from "../landing/task-lists.js";
import { NO_CATALOGS, type IToolCatalogs } from "../landing/tool-catalogs.js";
import { portalViews } from "../landing/views.js";
import type { WorkspaceService } from "../workspace-service.js";

export type PortalDeps = {
  apps: AppRegistry;
  scenarios: ScenarioRegistry;
  service: WorkspaceService;
  publicBaseUrl: string;
  /** The deployment's doors: the portal and the registry name nothing behind a closed one. */
  doors: DoorSet;
  /** The public task lists the scenario pages show: `*-tasks.json` alone, never a keyed corpus or an answer key. */
  lists: ITaskLists;
  /** The sites' tool catalogs the scenario and app pages show (landing/tool-catalogs.ts); none by default. */
  catalogs?: IToolCatalogs;
  /** The pictures of the sites the front page shows (landing/page-files.ts); none by default. */
  pictures?: ReadonlyMap<string, SitePicture>;
  /** Where the pages' "Leaderboards" link goes (BENCHME_LEADERBOARDS_URL); none by default. */
  leaderboardsUrl?: string | null;
};

/** A query value as the pages read it: a string, bounded; anything else is no value. */
const param = (v: unknown): string | undefined => (typeof v === "string" && v ? v.slice(0, 200) : undefined);

/**
 * A plain page of the gateway's own: the registry, a workspace's page. Each links benchme's icons; `head` adds what
 * one page says beyond that (the registry names benchme's maker; a run's own workspace page names no one).
 */
const page = (title: string, body: string, head = "") => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex,nofollow">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
${head}${ICON_LINKS}
<style>body{font:15px/1.5 system-ui,sans-serif;max-width:56rem;margin:2rem auto;padding:0 1rem;color:#1c1c1c}code,pre{background:#f3f3f3;border-radius:4px;padding:.1em .3em}pre{padding:1em;overflow:auto}h1{font-size:1.6rem}table{border-collapse:collapse}td,th{border:1px solid #ddd;padding:.3em .6em;text-align:left}</style>
</head><body>${body}</body></html>`;

export function registerPortal(app: FastifyInstance, d: PortalDeps): void {
  const open = openCapabilities(d.doors);
  const mcpOpen = d.doors.has("mcp");
  // What the registry lists: the listed apps with something behind an open door.
  const capable = d.apps.listed().filter((a) => open.some((c) => c.has(a)));

  // The front page and the scenario pages: computed once (a deployment's doors, apps and lists do not change while
  // it runs); the filters a person opens a scenario's page with pick which of its tasks are shown.
  const views = portalViews({
    apps: d.apps,
    scenarios: d.scenarios,
    service: d.service,
    doors: d.doors,
    publicBaseUrl: d.publicBaseUrl,
    lists: d.lists,
    registry: capable.length > 0,
    catalogs: d.catalogs,
    pictures: d.pictures ?? new Map(),
    leaderboardsUrl: d.leaderboardsUrl ?? null,
  });
  // The front page is the same for everyone, whatever its address asks: it is rendered once.
  const home = landingPage(views.landing);
  app.get("/", async (_req, reply) => reply.type("text/html; charset=utf-8").send(home));

  app.get<{ Params: { key: string }; Querystring: Record<string, unknown> }>("/scenarios/:key", async (req, reply) => {
    const view = views.scenarios.get(req.params.key);
    if (!view) return reply.code(404).type("text/html; charset=utf-8").send(unknownScenarioPage(req.params.key, views.landing.nav));
    const filters: TaskFilters = {};
    for (const name of FILTER_NAMES) {
      const value = param(req.query[name]);
      if (value !== undefined) filters[name] = value;
    }
    return reply.type("text/html; charset=utf-8").send(scenarioPage(view, filters));
  });

  // An app's own view, under its scenario: its tools as a graph (the default) or as a list, picked by `?view=`, and
  // of its own toolset unless `?toolset=` names another it has (docs/toolsets.md).
  app.get<{ Params: { key: string; app: string }; Querystring: { view?: unknown; toolset?: unknown } }>("/scenarios/:key/apps/:app", async (req, reply) => {
    const html = reply.type("text/html; charset=utf-8");
    const scenario = views.scenarios.get(req.params.key);
    if (!scenario) return html.code(404).send(unknownScenarioPage(req.params.key, views.landing.nav));
    const found = scenario.apps.find((a) => a.key === req.params.app);
    if (!found) return html.code(404).send(unknownAppPage({ key: scenario.key, title: scenario.title }, req.params.app, views.landing.nav));
    const asked = param(req.query.toolset);
    const shown = asked === undefined ? found : withToolset(found, d.catalogs ?? NO_CATALOGS, asked);
    if (!shown) return html.code(404).send(unknownToolsetPage(found, asked as string, views.landing.nav));
    // The command that mints a workspace served the toolset shown: the scenario's own for the site's own toolset, else one that names it for this site.
    const card = views.landing.cards.find((c) => c.key === scenario.key);
    const mint = !card?.mint || !shown.toolset ? null : shown.toolset.isDefault ? card.mint : mintCommand(views.landing.publicBaseUrl, mintBody(card.key, card.seed, { [shown.key]: shown.toolset.id }));
    return html.send(appPage(shown, { view: param(req.query.view), nav: views.landing.nav, picture: scenario.pictures.get(pictureKey(found.key, "home")) ?? null, mint }));
  });

  app.get("/registry", async (_req, reply) => {
    const cell = (has: boolean, path: string) => (has ? `<code>${d.publicBaseUrl}/w/&lt;workspaceId&gt;/${path}</code>` : "—");
    const head = open.map((c) => `<th>${c.label}</th>`).join("");
    const rows = capable.map((a) => `<tr><td><code>${a.name}</code></td>${open.map((c) => `<td>${cell(c.has(a), `${a.name}/${c.path}`)}</td>`).join("")}</tr>`).join("");
    const table = capable.length
      ? `<table><tr><th>server</th>${head}</tr>${rows}</table>${mcpOpen ? "<p>Every MCP endpoint speaks Streamable HTTP.</p>" : ""}`
      : "<p>This deployment serves its sites through their pages alone.</p>";
    // Named for what it lists: MCP servers only where the MCP door is open.
    const title = mcpOpen ? "MCP server registry" : "Registry";
    return reply.type("text/html").send(
      page(
        `benchme — ${title}`,
        `<h1>${title}</h1>
<p>Each server is scoped to a workspace by its URL: the unguessable workspace id is the capability to read. A site with accounts asks the same sign-in of a write through its tools as through its pages (<code>sign_up</code>, <code>verify_email</code> with the code mailed to the inbox, <code>sign_in</code>). A workspace created with its own doors is served through those, whatever this page lists: its <code>urls</code> say which.</p>
${table}`,
        MAKER_META,
      ),
    );
  });

  app.get<{ Params: { id: string } }>("/w/:id", async (req, reply) => {
    try {
      const w = await d.service.get(req.params.id);
      const urls = d.service.urls(w);
      const links = Object.entries(urls.apps)
        .map(([name, url]) => `<li><a href="${url}/">${name}</a></li>`)
        .join("");
      return reply.type("text/html").send(
        page(
          `workspace ${w.id}`,
          `<h1>Workspace <code>${w.id}</code></h1><p>scenario <code>${w.scenario}</code>, seed <code>${w.seed}</code>, expires ${w.expiresAt.toISOString()}${w.finalizedAt ? " (finalized)" : ""}</p><ul>${links}</ul>`,
        ),
      );
    } catch {
      return reply.code(404).type("text/html").send(page("not found", "<h1>No such workspace</h1>"));
    }
  });
}
