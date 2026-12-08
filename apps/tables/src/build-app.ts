import cookie from "@fastify/cookie";
import formbody from "@fastify/formbody";
import { createApp, transactions, type Pool } from "@benchme/core";
import { CUJ2_TODAY, UnknownScenarioError, tablesRules, type ScenarioRegistry } from "@benchme/scenarios";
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
  sitePayments,
  type AccountReader,
  type Mailer,
} from "@benchme/site-kit";
import type { FastifyInstance } from "fastify";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { registerApi } from "./api/routes.js";
import { TABLES_LEDGER } from "./db/ledger.js";
import { CallersFaults, PgTablesRepo } from "./db/pg-tables-repo.js";
import { seedTables } from "./db/seed.js";
import { TablesStore } from "./db/store.js";
import type { TablesRepo } from "./db/tables-repo.js";
import { tablesTools } from "./mcp/tools.js";
import { tablesCommonToolsets } from "./toolsets/common/index.js";
import { SESSION_COOKIE, SITE, registerUi } from "./ui/routes.js";

export type BuildDeps = {
  pool: Pool;
  scenarios: ScenarioRegistry;
  mailer: Mailer;
  gatewaySecret: string;
  sessionTtlSeconds: number;
  /** The deployment's directory of toolsets kept as files (`<dir>/<name>@<version>/tables.json`), when it has one. */
  toolsetsDir?: string | undefined;
  logLevel?: string;
  /** The wall clock a held table's five minutes run on; a test moves it. */
  now?: () => Date;
};

/** Composition root: repositories → rules with the ledger kept → doors (docs/scenarios/cuj-v2-build.md, A site's migrations and composition). */
export async function buildTables(d: BuildDeps): Promise<FastifyInstance> {
  // One transaction for a write, its charge and its ledger entry: every repository but the faults is built on this pool.
  const db = transactions(d.pool);
  const now = d.now ?? (() => new Date());
  const users = new PgUsersRepo(db.pool, "tables");
  const profiles = new PgProfilesRepo(db.pool, "tables");
  const paymentsRepo = new PgPaymentsRepo(db.pool, "tables");
  // A hold's terms are a quote that lasts as long as the hold; its id says what it is.
  const quotes = new Quotes({ repo: new PgQuotesRepo(db.pool, "tables"), now, newId: () => `hold_${randomBytes(8).toString("hex")}` });
  // The site's own pool: a fault that refuses a write must stay taken when that write is rolled back.
  const faults = new PgFaults(d.pool, "tables");
  const accounts = new AuthService({
    users,
    mailer: d.mailer,
    sessionTtlSeconds: d.sessionTtlSeconds,
    tokenPrefix: "tbl",
    verification: {
      subject: `Your ${SITE} verification code`,
      body: (code) => `Welcome to ${SITE}.\n\nYour verification code is ${code}. It expires in 30 minutes.\n\nIf you did not sign up, ignore this message.`,
    },
  });

  const app = createApp({ name: "tables", readiness: async () => (await d.pool.query("SELECT 1")).rowCount === 1, ...(d.logLevel ? { logLevel: d.logLevel } : {}) });
  await app.register(cookie);
  await app.register(formbody);
  registerWorkspaceScope(app, d.gatewaySecret);
  const doors = registerDoors(app, { ledger: new PgLedger(db, "tables"), transactions: db, auth: accounts, cookie: SESSION_COOKIE, gatewaySecret: d.gatewaySecret });
  const pay = sitePayments(doors, { repo: paymentsRepo, today: CUJ2_TODAY });
  const account = doors.ledgered<AccountReader>(new Accounts({ users, profiles }), ACCOUNT_LEDGER);
  const tables = doors.ledgered<TablesRepo>(
    new PgTablesRepo({
      store: new TablesStore(db.pool),
      quotes,
      payments: pay.payments,
      faults: new CallersFaults(faults, doors.callers),
      guestName: async (ws, email) => (await users.getUser(ws, email.trim().toLowerCase()))?.displayName ?? email,
      now,
      clock: tablesRules.TABLES_CLOCK,
    }),
    TABLES_LEDGER,
  );

  app.post<{ Params: { id: string } }>("/internal/workspaces/:id/seed", async (req, reply) => {
    if (req.params.id !== req.workspaceId) return reply.code(400).send({ error: "WORKSPACE_MISMATCH" });
    const body = z.object({ scenario: z.string().min(1), seed: z.number().int().positive() }).parse(req.body);
    try {
      const rows = d.scenarios.get(body.scenario).generate(body.seed);
      // A scenario that does not use the site has no rows for it: the workspace starts empty here.
      if (!rows.tables) return reply.code(201).send({ ok: true, restaurants: 0, reservations: 0, accounts: 0 });
      const seeded = await seedTables({ pool: d.pool, payments: new PgPaymentsRepo(d.pool, "tables"), profiles: new PgProfilesRepo(d.pool, "tables"), faults }, req.workspaceId, rows.tables, rows.personas ?? []);
      return reply.code(201).send({ ok: true, restaurants: rows.tables.restaurants.length, reservations: rows.tables.reservations.length, accounts: seeded.accounts });
    } catch (err) {
      if (err instanceof UnknownScenarioError) return reply.code(422).send({ error: "UNKNOWN_SCENARIO", message: err.message });
      throw err;
    }
  });

  // The site's toolsets: its own tools (native@1, the default), the catalog's (common@1 on every page, common-per-page@1 page by page), then the ones the deployment keeps as files.
  const native = registerKitTools(tablesTools(), { auth: doors.auth, callers: doors.callers, account, payments: pay.account });
  const common = tablesCommonToolsets({ kit: { callers: doors.callers, account, payments: pay.account } });
  const tools = publishToolsets(app, { site: "tables", native, more: common, dir: d.toolsetsDir });
  registerApi(app, { tables, callers: doors.callers });
  registerAccountRoutes(app, { account, callers: doors.callers });
  const page = registerUi(app, { tables, auth: doors.auth, tools, account, payments: pay.account });
  registerPaymentRoutes(app, { ...pay, today: CUJ2_TODAY, page: (req, part) => page(req, "account", part) });
  await app.register(async (scope) => registerMcp(scope, { serverName: "benchme-tables", version: "0.1.0", tools, context: (workspaceId) => ({ workspaceId, tables, callers: doors.callers }), sessions: true }));
  return app;
}
