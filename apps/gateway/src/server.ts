import { HmacReceiptSigner, createPool, createRedis } from "@benchme/core";
import { scenarios } from "@benchme/scenarios";
import { AppRegistry } from "./app-registry.js";
import { buildGateway } from "./build-app.js";
import { readConfig } from "./config.js";
import { DirectoryTaskLists, defaultTaskListsDir } from "./landing/task-lists.js";
import { DirectoryToolCatalogs, toolCatalogsDirOf } from "./landing/tool-catalogs.js";
import { RedisRateLimiter } from "./rate-limit.js";
import { HttpWorkspaceSeeder, seedTargetsFor } from "./seeder.js";
import { HttpToolsetDirectory } from "./toolset-directory.js";

const cfg = readConfig();
const pool = createPool(cfg.DATABASE_URL);
const redis = createRedis(cfg.REDIS_URL);
const apps = new AppRegistry(cfg.APP_TARGETS, cfg.SEEDED_APPS, cfg.MCP_APPS, cfg.ASK_APPS, cfg.WEBMCP_APPS, cfg.UNLISTED_APPS);

/** Where the public task lists are, and the sites' tool catalogs beside them (in `tools/`). */
const listsDir = cfg.PUBLIC_TASKS_DIR ?? defaultTaskListsDir();
const { app } = await buildGateway({
  pool,
  scenarios,
  apps,
  seeder: new HttpWorkspaceSeeder(seedTargetsFor(apps, scenarios), cfg.GATEWAY_SECRET),
  receipts: new HmacReceiptSigner(cfg.RECEIPT_SECRET),
  limiter: new RedisRateLimiter(redis, cfg.RATE_CREATE_PER_HOUR, 3600),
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
  redis.disconnect();
  process.exit(0);
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

await app.listen({ port: cfg.PORT, host: "0.0.0.0" });
