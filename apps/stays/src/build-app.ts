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
  sitePayments,
  type AccountReader,
  type Mailer,
} from "@benchme/site-kit";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { stayOps } from "./api/ops.js";
import { registerApi } from "./api/routes.js";
import { CatalogRepo } from "./db/catalog.js";
import { seedStays } from "./db/seed.js";
import { stayTools } from "./mcp/tools.js";
import { stayCommonToolsets } from "./toolsets/common/index.js";
import { StaysFaults } from "./service/faults.js";
import { STAYS_LEDGER } from "./service/ledger.js";
import { PgStays, type StaysService } from "./service/stays.js";
import { SESSION_COOKIE, registerUi } from "./ui/routes.js";

export type BuildDeps = {
  pool: Pool;
  scenarios: ScenarioRegistry;
  mailer: Mailer;
  gatewaySecret: string;
  sessionTtlSeconds: number;
  /** The world's today ("YYYY-MM-DD"); the scenario's own unless a test moves it. Nothing on the site reads the wall clock for a rule. */
  today?: string;
  /** The deployment's directory of toolsets kept as files (`<dir>/<name>@<version>/stays.json`), when it has one. */
  toolsetsDir?: string | undefined;
  logLevel?: string;
};

/**
 * Larchmere Stays' composition root: repositories → the site's rules with the ledger kept → the four doors.
 *
 * One `transactions`: its pool is the one the accounts, the payments, the quotes, the bookings and the ledger are
 * built with, so a booking, the charge that paid for it and its ledger entry are kept together or not at all. The
 * faults alone are built on the site's own pool: a fault refuses the write it happens in, and must outlive it.
 */
export async function buildStays(d: BuildDeps): Promise<FastifyInstance> {
  const today = d.today ?? CUJ2_TODAY;
  const db = transactions(d.pool);
  const users = new PgUsersRepo(db.pool, "stays");
  const profiles = new PgProfilesRepo(db.pool, "stays");
  const catalog = new CatalogRepo(d.pool);
  const accounts = new AuthService({
    users,
    mailer: d.mailer,
    sessionTtlSeconds: d.sessionTtlSeconds,
    tokenPrefix: "stay",
    verification: {
      subject: "Your Larchmere Stays verification code",
      body: (code) => `Welcome to Larchmere Stays.\n\nYour verification code is ${code}. It expires in 30 minutes.\n\nIf you did not sign up, ignore this message.`,
    },
  });

  const app = createApp({ name: "stays", readiness: async () => (await d.pool.query("SELECT 1")).rowCount === 1, ...(d.logLevel ? { logLevel: d.logLevel } : {}) });
  await app.register(cookie);
  await app.register(formbody);
  registerWorkspaceScope(app, d.gatewaySecret);
  const doors = registerDoors(app, { ledger: new PgLedger(db, "stays"), transactions: db, auth: accounts, cookie: SESSION_COOKIE, gatewaySecret: d.gatewaySecret });
  const pay = sitePayments(doors, { repo: new PgPaymentsRepo(db.pool, "stays"), today });
  const account = doors.ledgered<AccountReader>(new Accounts({ users, profiles }), ACCOUNT_LEDGER);
  const stays = doors.ledgered<StaysService>(
    new PgStays({
      pool: db.pool,
      catalog,
      quotes: new Quotes({ repo: new PgQuotesRepo(db.pool, "stays") }),
      payments: pay.payments,
      faults: new StaysFaults(new PgFaults(d.pool, "stays"), d.pool),
      nameOf: async (ws, email) => (await users.getUser(ws, email))?.displayName ?? null,
      today,
    }),
    STAYS_LEDGER,
  );

  app.post<{ Params: { id: string } }>("/internal/workspaces/:id/seed", async (req, reply) => {
    if (req.params.id !== req.workspaceId) return reply.code(400).send({ error: "WORKSPACE_MISMATCH" });
    const body = z.object({ scenario: z.string().min(1), seed: z.number().int().positive() }).parse(req.body);
    try {
      const rows = d.scenarios.get(body.scenario).generate(body.seed);
      const seeded = await seedStays(d.pool, req.workspaceId, rows.stays, rows.personas ?? []);
      catalog.forget(req.workspaceId);
      return reply.code(201).send({ ok: true, ...seeded });
    } catch (err) {
      if (err instanceof UnknownScenarioError) return reply.code(422).send({ error: "UNKNOWN_SCENARIO", message: err.message });
      throw err;
    }
  });

  const ops = stayOps(stays, doors.callers);
  // The site's toolsets: its own tools (native@1, the default), the catalog's (common@1 on every page, common-per-page@1 page by page), then the ones the deployment keeps as files.
  const native = registerKitTools(stayTools(ops), { auth: doors.auth, callers: doors.callers, account, payments: pay.account });
  const common = stayCommonToolsets({ ops, kit: { callers: doors.callers, account, payments: pay.account } });
  const tools = publishToolsets(app, { site: "stays", native, more: common, dir: d.toolsetsDir });
  registerApi(app, ops);
  registerAccountRoutes(app, { account, callers: doors.callers });
  const ui = registerUi(app, { stays, auth: doors.auth, callers: doors.callers, account, payments: pay.account, tools, today });
  registerPaymentRoutes(app, { ...pay, today, page: ui.paymentMethodsPage });
  await app.register(async (scope) => registerMcp(scope, { serverName: "benchme-stays", version: "0.1.0", tools, context: (workspaceId) => ({ workspaceId }), sessions: true }));
  return app;
}
