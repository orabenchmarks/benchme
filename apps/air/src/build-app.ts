import cookie from "@fastify/cookie";
import formbody from "@fastify/formbody";
import { createApp, transactions, type Pool } from "@benchme/core";
import { CUJ2_TODAY, UnknownScenarioError, type ScenarioRegistry } from "@benchme/scenarios";
import {
  ACCOUNT_LEDGER,
  Accounts,
  AuthService,
  PgFaults,
  PgLedger,
  PgPaymentsRepo,
  PgProfilesRepo,
  PgQuotesRepo,
  PgUsersRepo,
  Quotes,
  registerAccountRoutes,
  registerDoors,
  publishToolsets,
  registerKitTools,
  registerMcp,
  registerPaymentRoutes,
  registerWorkspaceScope,
  seedPersonaAccounts,
  sitePayments,
  type AccountReader,
  type Mailer,
} from "@benchme/site-kit";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { registerApi } from "./api/routes.js";
import { seedAir, seedCharges } from "./db/seed.js";
import { PgAirStore } from "./db/store.js";
import { PgWorlds } from "./db/worlds.js";
import { Catalog } from "./domain/catalog.js";
import { CATALOG_LEDGER, TRIPS_LEDGER } from "./domain/ledger.js";
import type { AirCatalog, AirTrips } from "./domain/ports.js";
import { Situations } from "./domain/situation.js";
import { Trips } from "./domain/trips.js";
import { airTools } from "./mcp/tools.js";
import { airCommonToolsets } from "./toolsets/common/index.js";
import { SITE_NAME } from "./skin.js";
import { registerUi } from "./ui/routes.js";
import { SESSION_COOKIE } from "./ui/site.js";

export type BuildDeps = {
  pool: Pool;
  scenarios: ScenarioRegistry;
  mailer: Mailer;
  gatewaySecret: string;
  sessionTtlSeconds: number;
  /** The deployment's directory of toolsets kept as files (`<dir>/<name>@<version>/air.json`), when it has one. */
  toolsetsDir?: string | undefined;
  logLevel?: string;
};

/** Composition root: repositories → rules → doors. The site's rules are two objects (`catalog`, `trips`), each with the ledger kept; pages, REST and the tools all call those two. */
export async function buildAir(d: BuildDeps): Promise<FastifyInstance> {
  // One transaction for a write, its charge, its quote and its ledger entry: every repository but the faults shares its pool.
  const db = transactions(d.pool);
  const users = new PgUsersRepo(db.pool, "air");
  const profiles = new PgProfilesRepo(db.pool, "air");
  const paymentsRepo = new PgPaymentsRepo(db.pool, "air");
  const quotes = new Quotes({ repo: new PgQuotesRepo(db.pool, "air") });
  // The site's own pool: a fault refuses the write that met it, and must stay taken when that write is rolled back.
  const faults = new PgFaults(d.pool, "air");
  const store = new PgAirStore(db.pool);
  const worlds = new PgWorlds(db.pool, d.scenarios);
  const accounts = new AuthService({
    users,
    mailer: d.mailer,
    sessionTtlSeconds: d.sessionTtlSeconds,
    tokenPrefix: "air",
    verification: {
      subject: `Your ${SITE_NAME} verification code`,
      body: (code) => `Welcome to ${SITE_NAME}.\n\nYour verification code is ${code}. It expires in 30 minutes.\n\nIf you did not sign up, ignore this message.`,
    },
  });

  const app = createApp({ name: "air", readiness: async () => (await d.pool.query("SELECT 1")).rowCount === 1, ...(d.logLevel ? { logLevel: d.logLevel } : {}) });
  await app.register(cookie);
  await app.register(formbody);
  registerWorkspaceScope(app, d.gatewaySecret);
  const doors = registerDoors(app, { ledger: new PgLedger(db, "air"), transactions: db, auth: accounts, cookie: SESSION_COOKIE, gatewaySecret: d.gatewaySecret });
  const pay = sitePayments(doors, { repo: paymentsRepo, today: CUJ2_TODAY });
  const account = doors.ledgered<AccountReader>(new Accounts({ users, profiles }), ACCOUNT_LEDGER);
  const situations = new Situations(worlds, store, faults);
  const catalog = doors.ledgered<AirCatalog>(new Catalog(situations, faults), CATALOG_LEDGER);
  const trips = doors.ledgered<AirTrips>(new Trips({ situations, store, quotes, payments: pay.payments, faults }), TRIPS_LEDGER);

  app.post<{ Params: { id: string } }>("/internal/workspaces/:id/seed", async (req, reply) => {
    if (req.params.id !== req.workspaceId) return reply.code(400).send({ error: "WORKSPACE_MISMATCH" });
    const body = z.object({ scenario: z.string().min(1), seed: z.number().int().positive() }).parse(req.body);
    try {
      const rows = d.scenarios.get(body.scenario).generate(body.seed);
      // A scenario without the airline seeds nothing: the workspace's rows here are cleared, and that is all.
      await seedAir(d.pool, req.workspaceId, body.scenario, body.seed, rows.air);
      await faults.reset(req.workspaceId);
      const personas = rows.air ? (rows.personas ?? []) : [];
      // The airline keeps the people a persona lives with: they are who a family's booking names.
      const seeded = await seedPersonaAccounts({ pool: d.pool, schema: "air", site: "air", ws: req.workspaceId, personas, payments: new PgPaymentsRepo(d.pool, "air"), profiles: new PgProfilesRepo(d.pool, "air"), household: true });
      const charges = rows.air ? await seedCharges(new PgPaymentsRepo(d.pool, "air"), req.workspaceId, rows.air, personas) : 0;
      return reply.code(201).send({ ok: true, trips: rows.air?.trips.length ?? 0, accounts: seeded.accounts, charges });
    } catch (err) {
      if (err instanceof UnknownScenarioError) return reply.code(422).send({ error: "UNKNOWN_SCENARIO", message: err.message });
      throw err;
    }
  });

  // The site's toolsets: its own tools (native@1, the default), the catalog's (common@1 on every page, common-per-page@1 page by page), then the ones the deployment keeps as files.
  const native = registerKitTools(airTools(), { auth: doors.auth, callers: doors.callers, account, payments: pay.account });
  const common = airCommonToolsets({ kit: { callers: doors.callers, account, payments: pay.account }, today: CUJ2_TODAY });
  const tools = publishToolsets(app, { site: "air", native, more: common, dir: d.toolsetsDir });
  registerApi(app, { catalog, trips, callers: doors.callers });
  registerAccountRoutes(app, { account, callers: doors.callers });
  // The pages are given the same two objects the API and the tools have, and nothing behind them.
  const ui = registerUi(app, { catalog, trips, auth: doors.auth, callers: doors.callers, account, payments: pay.account, tools, today: CUJ2_TODAY });
  registerPaymentRoutes(app, { ...pay, today: CUJ2_TODAY, page: ui.paymentMethodsPage });
  await app.register(async (scope) => registerMcp(scope, { serverName: "benchme-air", version: "0.1.0", tools, context: (workspaceId) => ({ workspaceId, catalog, trips, callers: doors.callers }), sessions: true }));
  return app;
}
