/**
 * The gateway as tools/dev-site.mjs runs it: the real one (apps/gateway), composed with a rate limiter in memory so
 * a developer's machine needs no Redis to look at a site. Everything else is the gateway's own configuration, read
 * from the environment as its server does.
 */
import { HmacReceiptSigner, createPool } from "@benchme/core";
import { ScenarioRegistry, scenarios as shipped } from "@benchme/scenarios";
import { AppRegistry } from "../../apps/gateway/src/app-registry.js";
import { buildGateway } from "../../apps/gateway/src/build-app.js";
import { readConfig } from "../../apps/gateway/src/config.js";
import { DirectoryTaskLists, defaultTaskListsDir } from "../../apps/gateway/src/landing/task-lists.js";
import { DirectoryToolCatalogs, toolCatalogsDirOf } from "../../apps/gateway/src/landing/tool-catalogs.js";
import { MemoryRateLimiter } from "../../apps/gateway/src/rate-limit.js";
import { HttpWorkspaceSeeder, seedTargetsFor } from "../../apps/gateway/src/seeder.js";
import { HttpToolsetDirectory } from "../../apps/gateway/src/toolset-directory.js";

const cfg = readConfig({ ...process.env, REDIS_URL: process.env.REDIS_URL ?? "redis://unused" });
const pool = createPool(cfg.DATABASE_URL);
const apps = new AppRegistry(cfg.APP_TARGETS, cfg.SEEDED_APPS, cfg.MCP_APPS, cfg.ASK_APPS, cfg.WEBMCP_APPS, cfg.UNLISTED_APPS);

/**
 * The shipped scenarios, each asked only for the apps this stack runs: a scenario names every app its workspaces
 * advertise, and the gateway refuses to mint one while any is missing. A developer looking at one site of six runs
 * that one; its rows are the scenario's own (the site seeds itself from the same scenario and seed), and the sites
 * that are not running are simply not in the workspace.
 */
const scenarios = new ScenarioRegistry();
for (const s of shipped.list()) scenarios.register(s.apps ? { ...s, apps: s.apps.filter((name) => apps.get(name) !== undefined), generate: (seed) => s.generate(seed) } : s);
/** Where the public task lists are, and the sites' tool catalogs beside them (in `tools/`). */
const listsDir = cfg.PUBLIC_TASKS_DIR ?? defaultTaskListsDir();
const { app } = await buildGateway({
  pool,
  scenarios,
  apps,
  seeder: new HttpWorkspaceSeeder(seedTargetsFor(apps, scenarios), cfg.GATEWAY_SECRET),
  receipts: new HmacReceiptSigner(cfg.RECEIPT_SECRET),
  limiter: new MemoryRateLimiter(cfg.RATE_CREATE_PER_HOUR, 3600),
  gatewaySecret: cfg.GATEWAY_SECRET,
  operatorKey: cfg.OPERATOR_KEY,
  publicBaseUrl: cfg.PUBLIC_BASE_URL,
  internalBaseUrl: cfg.INTERNAL_BASE_URL ?? cfg.PUBLIC_BASE_URL,
  defaultTtlSeconds: cfg.WORKSPACE_TTL_SECONDS,
  maxTtlSeconds: cfg.WORKSPACE_MAX_TTL_SECONDS,
  sharedSeed: cfg.SHARED_SEED,
  services: cfg.SERVICE_TARGETS,
  doors: cfg.BENCHME_DOORS,
  toolset: cfg.BENCHME_TOOLSET,
  toolsets: new HttpToolsetDirectory(),
  lists: new DirectoryTaskLists(listsDir),
  catalogs: new DirectoryToolCatalogs(toolCatalogsDirOf(listsDir)),
  leaderboardsUrl: cfg.BENCHME_LEADERBOARDS_URL ?? null,
  logLevel: cfg.LOG_LEVEL,
});
const shutdown = async () => {
  await app.close();
  await pool.end();
  process.exit(0);
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
await app.listen({ port: cfg.PORT, host: "0.0.0.0" });
