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
import { AccountStore } from "./db/account-store.js";
import { CatalogStore } from "./db/catalog-store.js";
import { seedCare, seedCharges } from "./db/seed.js";
import { careTools, type ToolContext } from "./mcp/tools.js";
import { careCommonToolsets } from "./toolsets/common/index.js";
import { AppointmentsService, type CareAppointments } from "./services/appointments.js";
import { CatalogService, type CareCatalog } from "./services/catalog.js";
import { APPOINTMENTS_LEDGER, CATALOG_LEDGER, PATIENTS_LEDGER, PRESCRIPTIONS_LEDGER } from "./services/ledger.js";
import { PatientsService, type CarePatients } from "./services/patients.js";
import { PrescriptionsService, type CarePrescriptions } from "./services/prescriptions.js";
import { CareWorld, PatientDirectory } from "./services/world.js";
import { APP, SESSION_COOKIE, SITE, TOKEN_PREFIX } from "./site.js";
import { registerUi } from "./ui/routes.js";

export type BuildDeps = {
  pool: Pool;
  scenarios: ScenarioRegistry;
  mailer: Mailer;
  gatewaySecret: string;
  sessionTtlSeconds: number;
  /** The deployment's directory of toolsets kept as files (`<dir>/<name>@<version>/care.json`), when it has one. */
  toolsetsDir?: string | undefined;
  logLevel?: string;
};

/** Composition root: stores → services (each with the ledger kept) → REST, tools, pages. */
export async function buildCare(d: BuildDeps): Promise<FastifyInstance> {
  // One transaction for a write and its ledger entry: the stores, the accounts, the payments, the quotes and the ledger share its pool.
  const db = transactions(d.pool);
  const users = new PgUsersRepo(db.pool, APP);
  const profiles = new PgProfilesRepo(db.pool, APP);
  const paymentsRepo = new PgPaymentsRepo(db.pool, APP);
  const quotes = new Quotes({ repo: new PgQuotesRepo(db.pool, APP) });
  // The site's own pool, not the transaction's: a fault that refuses a write must stay taken when the write is rolled back.
  const faults = new PgFaults(d.pool, APP);
  const accounts = new AuthService({
    users,
    mailer: d.mailer,
    sessionTtlSeconds: d.sessionTtlSeconds,
    tokenPrefix: TOKEN_PREFIX,
    verification: {
      subject: `Your ${SITE} verification code`,
      body: (code) => `Welcome to ${SITE}.\n\nYour verification code is ${code}. It expires in 30 minutes.\n\nIf you did not sign up, ignore this message.`,
    },
  });

  const app = createApp({ name: APP, readiness: async () => (await d.pool.query("SELECT 1")).rowCount === 1, ...(d.logLevel ? { logLevel: d.logLevel } : {}) });
  await app.register(cookie);
  await app.register(formbody);
  registerWorkspaceScope(app, d.gatewaySecret);
  const doors = registerDoors(app, { ledger: new PgLedger(db, APP), transactions: db, auth: accounts, cookie: SESSION_COOKIE, gatewaySecret: d.gatewaySecret });
  const pay = sitePayments(doors, { repo: paymentsRepo, today: CUJ2_TODAY });
  const account = doors.ledgered<AccountReader>(new Accounts({ users, profiles }), ACCOUNT_LEDGER);

  // The services read the catalogue and each other's rows themselves: those are not a door's reads, so they get the stores as they are.
  const world = new CareWorld(new CatalogStore(db.pool), new AccountStore(db.pool), faults, () => doors.callers.current()?.observer === true);
  const directory = new PatientDirectory(world.accounts, users, profiles);
  const catalog = doors.ledgered<CareCatalog>(new CatalogService(world), CATALOG_LEDGER);
  const patients = doors.ledgered<CarePatients>(new PatientsService(world, (ws, email) => directory.self(ws, email)), PATIENTS_LEDGER);
  const appointments = doors.ledgered<CareAppointments>(new AppointmentsService(world, directory, quotes, pay.payments, paymentsRepo), APPOINTMENTS_LEDGER);
  const prescriptions = doors.ledgered<CarePrescriptions>(new PrescriptionsService(world), PRESCRIPTIONS_LEDGER);

  app.post<{ Params: { id: string } }>("/internal/workspaces/:id/seed", async (req, reply) => {
    if (req.params.id !== req.workspaceId) return reply.code(400).send({ error: "WORKSPACE_MISMATCH" });
    const body = z.object({ scenario: z.string().min(1), seed: z.number().int().positive() }).parse(req.body);
    try {
      const rows = d.scenarios.get(body.scenario).generate(body.seed);
      // A scenario without this site seeds nothing here.
      if (!rows.care) return reply.code(201).send({ ok: true, clinicians: 0, appointments: 0, accounts: 0 });
      const personas = rows.personas ?? [];
      await seedCare(d.pool, req.workspaceId, rows.care);
      await faults.reset(req.workspaceId);
      const seeded = await seedPersonaAccounts({ pool: d.pool, schema: APP, site: APP, ws: req.workspaceId, personas, payments: new PgPaymentsRepo(d.pool, APP), profiles: new PgProfilesRepo(d.pool, APP), household: true });
      await seedCharges(new PgPaymentsRepo(d.pool, APP), req.workspaceId, rows.care, personas);
      return reply.code(201).send({ ok: true, clinicians: rows.care.clinicians.length, appointments: rows.care.appointments.length, accounts: seeded.accounts });
    } catch (err) {
      if (err instanceof UnknownScenarioError) return reply.code(422).send({ error: "UNKNOWN_SCENARIO", message: err.message });
      throw err;
    }
  });

  // The site's toolsets: its own tools (native@1, the default), the catalog's (common@1 on every page, common-per-page@1 page by page), then the ones the deployment keeps as files.
  const native = registerKitTools(careTools(), { auth: doors.auth, callers: doors.callers, account, payments: pay.account });
  const common = careCommonToolsets({ kit: { callers: doors.callers, account, payments: pay.account } });
  const tools = publishToolsets(app, { site: "care", native, more: common, dir: d.toolsetsDir });
  registerAccountRoutes(app, { account, callers: doors.callers });
  registerApi(app, { catalog, patients, appointments, prescriptions, callers: doors.callers });
  const ui = registerUi(app, { catalog, patients, appointments, prescriptions, auth: doors.auth, account, payments: pay.account, tools, today: CUJ2_TODAY });
  registerPaymentRoutes(app, { ...pay, today: CUJ2_TODAY, page: ui.paymentMethodsPage });
  await app.register(async (scope) =>
    registerMcp<ToolContext>(scope, { serverName: "benchme-care", version: "0.1.0", tools, context: (workspaceId) => ({ workspaceId, catalog, patients, appointments, prescriptions, callers: doors.callers }), sessions: true }),
  );
  return app;
}
