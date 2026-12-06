import cookie from "@fastify/cookie";
import formbody from "@fastify/formbody";
import { createApp, transactions, type Pool } from "@benchme/core";
import { CUJ2_TODAY, UnknownScenarioError, type ScenarioRegistry } from "@benchme/scenarios";
import { ACCOUNT_LEDGER, Accounts, AuthService, PgFaults, PgLedger, PgPaymentsRepo, PgProfilesRepo, PgQuotesRepo, PgUsersRepo, Quotes, registerAccountRoutes, registerDoors, publishToolsets, registerKitTools, registerMcp, registerPaymentRoutes, registerWorkspaceScope, seedPersonaAccounts, sitePayments, type AccountReader, type Mailer } from "@benchme/site-kit";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { registerStoreAccountRoutes } from "./api/account-routes.js";
import { registerCatalogRoutes } from "./api/catalog-routes.js";
import { registerOrderRoutes } from "./api/order-routes.js";
import { registerShopRoutes } from "./api/shop-routes.js";
import { PgAccountRepo, type AccountRepo } from "./db/account-repo.js";
import { PgAfterSalesRepo, type AfterSalesRepo } from "./db/after-sales-repo.js";
import { PgBasketRepo, type BasketRepo } from "./db/basket-repo.js";
import { PgCatalogRepo, type CatalogRepo } from "./db/catalog-repo.js";
import { PgCheckoutRepo, type CheckoutRepo } from "./db/checkout-repo.js";
import { MarketFaults } from "./db/faults.js";
import { ACCOUNT_STORE_LEDGER, AFTER_SALES_LEDGER, BASKET_LEDGER, CATALOG_LEDGER, CHECKOUT_LEDGER, ORDERS_LEDGER } from "./db/ledger.js";
import { PgOrdersRepo, type OrdersRepo } from "./db/orders-repo.js";
import { seedMarket, seedOrderCharges } from "./db/seed.js";
import { marketTools } from "./mcp/tools.js";
import { SESSION_COOKIE, registerUi } from "./ui/routes.js";

export type BuildDeps = {
  pool: Pool;
  scenarios: ScenarioRegistry;
  mailer: Mailer;
  gatewaySecret: string;
  sessionTtlSeconds: number;
  /** The deployment's directory of toolsets kept as files (`<dir>/<name>@<version>/market.json`), when it has one. */
  toolsetsDir?: string | undefined;
  logLevel?: string;
};

/** Composition root of Halden Audio (`market`): repositories → the store's rules, ledgered → the doors. */
export async function buildMarket(d: BuildDeps): Promise<FastifyInstance> {
  // One transaction for a write, its charge or refund, and its ledger entry: every repository shares this pool.
  const db = transactions(d.pool);
  const users = new PgUsersRepo(db.pool, "market");
  const profiles = new PgProfilesRepo(db.pool, "market");
  const paymentsRepo = new PgPaymentsRepo(db.pool, "market");
  const quotes = new Quotes({ repo: new PgQuotesRepo(db.pool, "market") });
  // The faults alone are on the store's own pool: a fault outlives the write it refuses.
  const faults = new MarketFaults(d.pool, new PgFaults(d.pool, "market"));
  const accounts = new AuthService({
    users,
    mailer: d.mailer,
    sessionTtlSeconds: d.sessionTtlSeconds,
    tokenPrefix: "mkt",
    verification: {
      subject: "Your Halden Audio verification code",
      body: (code) => `Welcome to Halden Audio.\n\nYour verification code is ${code}. It expires in 30 minutes.\n\nIf you did not sign up, ignore this message.`,
    },
  });

  const app = createApp({ name: "market", readiness: async () => (await d.pool.query("SELECT 1")).rowCount === 1, ...(d.logLevel ? { logLevel: d.logLevel } : {}) });
  await app.register(cookie);
  await app.register(formbody);
  registerWorkspaceScope(app, d.gatewaySecret);
  const doors = registerDoors(app, { ledger: new PgLedger(db, "market"), transactions: db, auth: accounts, cookie: SESSION_COOKIE, gatewaySecret: d.gatewaySecret });
  const pay = sitePayments(doors, { repo: paymentsRepo, today: CUJ2_TODAY });
  const account = doors.ledgered<AccountReader>(new Accounts({ users, profiles }), ACCOUNT_LEDGER);

  const catalog = doors.ledgered<CatalogRepo>(new PgCatalogRepo(db.pool), CATALOG_LEDGER);
  const basket = doors.ledgered<BasketRepo>(new PgBasketRepo(db.pool, faults), BASKET_LEDGER);
  const checkout = doors.ledgered<CheckoutRepo>(new PgCheckoutRepo(db.pool, quotes, pay.payments, faults), CHECKOUT_LEDGER);
  const orders = doors.ledgered<OrdersRepo>(new PgOrdersRepo(db.pool, quotes, pay.payments), ORDERS_LEDGER);
  const afterSales = doors.ledgered<AfterSalesRepo>(new PgAfterSalesRepo(db.pool, pay.payments), AFTER_SALES_LEDGER);
  const storeAccount = doors.ledgered<AccountRepo>(new PgAccountRepo(db.pool), ACCOUNT_STORE_LEDGER);

  app.post<{ Params: { id: string } }>("/internal/workspaces/:id/seed", async (req, reply) => {
    if (req.params.id !== req.workspaceId) return reply.code(400).send({ error: "WORKSPACE_MISMATCH" });
    const body = z.object({ scenario: z.string().min(1), seed: z.number().int().positive() }).parse(req.body);
    try {
      const rows = d.scenarios.get(body.scenario).generate(body.seed);
      // A scenario that has no store seeds nothing: the site is there, and empty.
      if (!rows.market) return reply.code(201).send({ ok: true, products: 0, orders: 0, accounts: 0 });
      await seedMarket(d.pool, req.workspaceId, rows.market);
      const personas = rows.personas ?? [];
      const seeded = await seedPersonaAccounts({ pool: d.pool, schema: "market", site: "market", ws: req.workspaceId, personas, payments: new PgPaymentsRepo(d.pool, "market"), profiles: new PgProfilesRepo(d.pool, "market") });
      await seedOrderCharges(new PgPaymentsRepo(d.pool, "market"), req.workspaceId, rows.market, personas);
      return reply.code(201).send({ ok: true, products: rows.market.products.length, orders: rows.market.orders.length, accounts: seeded.accounts });
    } catch (err) {
      if (err instanceof UnknownScenarioError) return reply.code(422).send({ error: "UNKNOWN_SCENARIO", message: err.message });
      throw err;
    }
  });

  // The site's toolsets: its own tools (native@1, the default), then the ones the deployment keeps as files.
  const tools = publishToolsets(app, { site: "market", native: registerKitTools(marketTools(), { auth: doors.auth, callers: doors.callers, account, payments: pay.account }), dir: d.toolsetsDir });
  registerAccountRoutes(app, { account, callers: doors.callers });
  registerCatalogRoutes(app, { catalog });
  registerShopRoutes(app, { basket, checkout, callers: doors.callers });
  registerOrderRoutes(app, { orders, afterSales, callers: doors.callers });
  registerStoreAccountRoutes(app, { account: storeAccount, callers: doors.callers });
  const ui = registerUi(app, { catalog, basket, checkout, orders, afterSales, storeAccount, auth: doors.auth, account, payments: pay.account, tools, today: CUJ2_TODAY });
  registerPaymentRoutes(app, { ...pay, today: CUJ2_TODAY, page: ui.paymentMethodsPage });
  await app.register(async (scope) =>
    registerMcp(scope, { serverName: "benchme-market", version: "0.1.0", tools, context: (workspaceId) => ({ workspaceId, catalog, basket, checkout, orders, afterSales, account: storeAccount, callers: doors.callers }), sessions: true }),
  );
  return app;
}
