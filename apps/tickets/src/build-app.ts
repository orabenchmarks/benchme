import cookie from "@fastify/cookie";
import formbody from "@fastify/formbody";
import { createApp, transactions, type Pool } from "@benchme/core";
import { CUJ2_NOW, CUJ2_TODAY, UnknownScenarioError, type ScenarioRegistry } from "@benchme/scenarios";
import {
  ACCOUNT_LEDGER,
  Accounts,
  AuthService,
  PgFaults,
  PgLedger,
  PgPaymentsRepo,
  PgProfilesRepo,
  PgUsersRepo,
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
import { CatalogStore } from "./db/catalog-store.js";
import { BOX_OFFICE_LEDGER, CATALOG_LEDGER } from "./db/ledger.js";
import { SalesStore } from "./db/sales-store.js";
import { seedTickets } from "./db/seed.js";
import { ticketsTools } from "./mcp/tools.js";
import { ticketsCommonToolsets } from "./toolsets/common/index.js";
import { BoxOfficeService } from "./services/box-office-service.js";
import type { BoxOffice } from "./services/box-office.js";
import { CatalogService, type Catalog } from "./services/catalog.js";
import { FaultDesk } from "./services/fault-desk.js";
import { TicketMail } from "./services/mail.js";
import { ShowingStates } from "./services/showing-states.js";
import { SESSION_COOKIE, SITE, SITE_NAME } from "./site.js";
import { registerUi } from "./ui/routes.js";

export type BuildDeps = {
  pool: Pool;
  scenarios: ScenarioRegistry;
  mailer: Mailer;
  gatewaySecret: string;
  sessionTtlSeconds: number;
  /** The deployment's directory of toolsets kept as files (`<dir>/<name>@<version>/tickets.json`), when it has one. */
  toolsetsDir?: string | undefined;
  logLevel?: string;
  /** The wall clock a hold's minutes run on; default the real one. A test hands in one it can move. */
  wall?: () => Date;
};

/**
 * Composition root: stores → services → doors. One `transactions` for a write and its ledger entry: the stores,
 * the accounts, the payments and the ledger share its pool. The faults alone are on the site's own pool, so a fault
 * that refuses a purchase stays taken although the purchase is rolled back.
 */
export async function buildTickets(d: BuildDeps): Promise<FastifyInstance> {
  const db = transactions(d.pool);
  const users = new PgUsersRepo(db.pool, SITE);
  const profiles = new PgProfilesRepo(db.pool, SITE);
  const paymentsRepo = new PgPaymentsRepo(db.pool, SITE);
  const faults = new PgFaults(d.pool, SITE);
  const accounts = new AuthService({
    users,
    mailer: d.mailer,
    sessionTtlSeconds: d.sessionTtlSeconds,
    tokenPrefix: "tkt",
    verification: {
      subject: `Your ${SITE_NAME} verification code`,
      body: (code) => `Welcome to ${SITE_NAME}.\n\nYour verification code is ${code}. It expires in 30 minutes.\n\nIf you did not sign up, ignore this message.`,
    },
  });

  const app = createApp({ name: SITE, readiness: async () => (await d.pool.query("SELECT 1")).rowCount === 1, ...(d.logLevel ? { logLevel: d.logLevel } : {}) });
  await app.register(cookie);
  await app.register(formbody);
  registerWorkspaceScope(app, d.gatewaySecret);
  const doors = registerDoors(app, { ledger: new PgLedger(db, SITE), transactions: db, auth: accounts, cookie: SESSION_COOKIE, gatewaySecret: d.gatewaySecret });
  const pay = sitePayments(doors, { repo: paymentsRepo, today: CUJ2_TODAY });
  const account = doors.ledgered<AccountReader>(new Accounts({ users, profiles }), ACCOUNT_LEDGER);

  // Every deadline of the policy is read against the scenario's clock; only a hold's minutes run on the wall clock.
  const wall = d.wall ?? (() => new Date());
  const [catalogStore, sales] = [new CatalogStore(db.pool), new SalesStore(db.pool)];
  const desk = new FaultDesk({ catalog: catalogStore, faults, ownPool: d.pool, callers: doors.callers });
  const states = new ShowingStates({ catalog: catalogStore, sales, desk, wall, clock: CUJ2_NOW });
  const catalog = doors.ledgered<Catalog>(new CatalogService({ catalog: catalogStore, states, desk, clock: CUJ2_NOW }), CATALOG_LEDGER);
  const boxOffice = doors.ledgered<BoxOffice>(new BoxOfficeService({ catalog: catalogStore, sales, states, desk, payments: pay.payments, mail: new TicketMail(d.mailer), clock: CUJ2_NOW, wall }), BOX_OFFICE_LEDGER);

  app.post<{ Params: { id: string } }>("/internal/workspaces/:id/seed", async (req, reply) => {
    if (req.params.id !== req.workspaceId) return reply.code(400).send({ error: "WORKSPACE_MISMATCH" });
    const body = z.object({ scenario: z.string().min(1), seed: z.number().int().positive() }).parse(req.body);
    try {
      const rows = d.scenarios.get(body.scenario).generate(body.seed);
      // A scenario that is not about this site has no rows for it: nothing is seeded, and that is not an error.
      if (!rows.tickets) return reply.code(201).send({ ok: true, showings: 0, orders: 0, accounts: 0 });
      const personas = rows.personas ?? [];
      await seedTickets({ pool: d.pool, ws: req.workspaceId, rows: rows.tickets, personas, payments: paymentsRepo, faults });
      // The household is kept: who a family's tickets are for is read off the account.
      const seeded = await seedPersonaAccounts({ pool: d.pool, schema: SITE, site: SITE, ws: req.workspaceId, personas, payments: paymentsRepo, profiles, household: true });
      return reply.code(201).send({ ok: true, showings: rows.tickets.showings.length, orders: rows.tickets.orders.length, accounts: seeded.accounts });
    } catch (err) {
      if (err instanceof UnknownScenarioError) return reply.code(422).send({ error: "UNKNOWN_SCENARIO", message: err.message });
      throw err;
    }
  });

  // The site's toolsets: its own tools (native@1, the default), the catalog's (common@1 on every page, common-per-page@1 page by page), then the ones the deployment keeps as files.
  const native = registerKitTools(ticketsTools(), { auth: doors.auth, callers: doors.callers, account, payments: pay.account });
  const common = ticketsCommonToolsets({ kit: { callers: doors.callers, account, payments: pay.account } });
  const tools = publishToolsets(app, { site: "tickets", native, more: common, dir: d.toolsetsDir });
  registerAccountRoutes(app, { account, callers: doors.callers });
  registerApi(app, { catalog, boxOffice, callers: doors.callers });
  const ui = registerUi(app, { catalog, boxOffice, auth: doors.auth, account, payments: pay.account, tools, today: CUJ2_TODAY, clock: CUJ2_NOW });
  registerPaymentRoutes(app, { ...pay, today: CUJ2_TODAY, page: ui.paymentMethodsPage });
  await app.register(async (scope) => registerMcp(scope, { serverName: "orrowen-tickets", version: "0.1.0", tools, context: (workspaceId) => ({ workspaceId, catalog, boxOffice, callers: doors.callers }), sessions: true }));
  return app;
}
