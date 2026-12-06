import { DoorSet, PgWorkspaceRepo, createApp, type Pool, type ReceiptSigner, type ToolsetSelection } from "@benchme/core";
import { errorCodes, type FastifyInstance } from "fastify";
import type { ScenarioRegistry } from "@benchme/scenarios";
import { AppRegistry } from "./app-registry.js";
import type { RateLimiter } from "./rate-limit.js";
import type { ITaskLists } from "./landing/task-lists.js";
import type { IToolCatalogs } from "./landing/tool-catalogs.js";
import { loadPageFiles, type PageFiles } from "./landing/page-files.js";
import { useClientBundle } from "./landing/visual.js";
import { assetPath, loadClientAssets, registerAssets, type ClientAssets } from "./routes/assets.js";
import { loadBrandIcons, registerBrand, type ServedIcon } from "./routes/brand.js";
import { registerPageFiles } from "./routes/page-files.js";
import { registerPortal } from "./routes/portal.js";
import { registerProxy } from "./routes/proxy.js";
import { registerRobots } from "./routes/robots.js";
import { registerServices } from "./routes/services.js";
import { registerWorkspaceRoutes } from "./routes/workspaces.js";
import type { WorkspaceSeeder } from "./seeder.js";
import { NO_TOOLSETS, type ToolsetDirectory } from "./toolset-directory.js";
import { WorkspaceService } from "./workspace-service.js";

export type BuildDeps = {
  pool: Pool;
  scenarios: ScenarioRegistry;
  apps: AppRegistry;
  seeder: WorkspaceSeeder;
  receipts: ReceiptSigner;
  limiter: RateLimiter;
  gatewaySecret: string;
  operatorKey: string;
  publicBaseUrl: string;
  internalBaseUrl: string;
  defaultTtlSeconds: number;
  maxTtlSeconds: number;
  /** Seed of the shared-<scenario>-<seed> workspace advertised in /robots.txt. */
  sharedSeed: number;
  /** Services fronted at the root, outside any workspace (SERVICE_TARGETS): /<name>/* → <url>/*. */
  services?: Record<string, string>;
  /** The doors a workspace is served through unless it was created with its own (BENCHME_DOORS); default every door. */
  doors?: DoorSet;
  /** The toolsets a workspace's sites serve unless it was created with its own (BENCHME_TOOLSET); default none: each site's own tools. */
  toolset?: ToolsetSelection | null;
  /** What each site publishes of its toolsets (the server's: `HttpToolsetDirectory`, which asks the sites); default: none publishes any. */
  toolsets?: ToolsetDirectory;
  /** The public task lists the scenario pages show (PUBLIC_TASKS_DIR); default none, and the pages say so. */
  lists?: ITaskLists;
  /** The sites' tool catalogs the scenario and app pages show (beside the task lists, in `tools/`); default none, and the apps are shown without their tools. */
  catalogs?: IToolCatalogs;
  /** The icons of the gateway's own pages; default the files in apps/gateway/brand. */
  icons?: readonly ServedIcon[];
  /** The front page's client bundle; default what the build left in apps/gateway/dist/client (none: the page's pictures stay still). */
  client?: ClientAssets;
  /** The typefaces and site pictures of the gateway's own pages; default the repository's (landing/page-files.ts). */
  pageFiles?: PageFiles;
  /** Where the pages' "Leaderboards" link goes (BENCHME_LEADERBOARDS_URL); null or absent, no such link. */
  leaderboardsUrl?: string | null;
  logLevel?: string;
};

/** No public task lists: every scenario page says this deployment does not carry its list. */
const NO_LISTS: ITaskLists = { listOf: () => null };

/** Composition root shared by server.ts and the tests (which inject a stub seeder + memory limiter). */
export async function buildGateway(d: BuildDeps): Promise<{ app: FastifyInstance; service: WorkspaceService }> {
  const service = new WorkspaceService({
    repo: new PgWorkspaceRepo(d.pool),
    pool: d.pool,
    scenarios: d.scenarios,
    apps: d.apps,
    seeder: d.seeder,
    receipts: d.receipts,
    publicBaseUrl: d.publicBaseUrl,
    internalBaseUrl: d.internalBaseUrl,
    defaultTtlSeconds: d.defaultTtlSeconds,
    maxTtlSeconds: d.maxTtlSeconds,
    doors: d.doors ?? DoorSet.ALL,
    toolset: d.toolset ?? null,
    toolsets: d.toolsets ?? NO_TOOLSETS,
  });
  const app = createApp({
    name: "gateway",
    readiness: async () => (await d.pool.query("SELECT 1")).rowCount === 1,
    ...(d.logLevel ? { logLevel: d.logLevel } : {}),
  });
  // The gateway must forward ANY body byte-for-byte (form posts, MCP JSON-RPC,
  // uploads): parse JSON for its own API, hand everything else to reply-from
  // as a raw buffer instead of answering 415 for content types it never reads.
  app.removeAllContentTypeParsers();
  app.addContentTypeParser("application/json", { parseAs: "string" }, (_req, body, done) => {
    try {
      done(null, (body as string).length ? JSON.parse(body as string) : {});
    } catch {
      // Fastify's own 400, the answer a store gives itself for the same body. The bare
      // SyntaxError carries no status, so the error handler would render it as a 500.
      done(new errorCodes.FST_ERR_CTP_INVALID_JSON_BODY());
    }
  });
  app.addContentTypeParser("*", { parseAs: "buffer" }, (_req, body, done) => done(null, body));
  registerWorkspaceRoutes(app, { service, limiter: d.limiter, operatorKey: d.operatorKey });
  registerBrand(app, d.icons ?? loadBrandIcons());
  const client = d.client ?? loadClientAssets();
  registerAssets(app, client);
  useClientBundle(client.hero ? { src: assetPath(client.hero), integrity: client.hero.integrity } : null);
  const pageFiles = d.pageFiles ?? loadPageFiles();
  registerPageFiles(app, pageFiles.files);
  registerPortal(app, {
    apps: d.apps,
    scenarios: d.scenarios,
    service,
    publicBaseUrl: d.publicBaseUrl,
    doors: service.defaultDoors,
    lists: d.lists ?? NO_LISTS,
    catalogs: d.catalogs,
    pictures: pageFiles.pictures,
    leaderboardsUrl: d.leaderboardsUrl ?? null,
  });
  // Registered before the /w/ proxy's catch-all so /robots.txt is never
  // swallowed by the "/w/:id/:app/*" route.
  registerRobots(app, { apps: d.apps, scenarios: d.scenarios, publicBaseUrl: d.publicBaseUrl, sharedSeed: d.sharedSeed });
  await registerProxy(app, { apps: d.apps, service, gatewaySecret: d.gatewaySecret, publicBaseUrl: d.publicBaseUrl });
  await registerServices(app, { services: d.services ?? {}, publicBaseUrl: d.publicBaseUrl });
  return { app, service };
}
