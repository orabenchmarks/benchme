import cookie from "@fastify/cookie";
import { VERIFIER_SIG_HEADER, WORKSPACE_HEADER, WORKSPACE_SIG_HEADER, createPool, migrate, newWorkspaceId, signVerifierHeader, signWorkspaceHeader, transactions, type Pool } from "@benchme/core";
import Fastify, { type FastifyInstance } from "fastify";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import { registerAccountRoutes } from "./accounts/account-tools.js";
import { ACCOUNT_LEDGER, Accounts, PgProfilesRepo, profilesSql, type AccountReader } from "./accounts/profiles.js";
import { personaMethodId, seedPersonaAccounts, type SeedPersona } from "./accounts/seed-personas.js";
import { verificationAttemptsSql } from "./accounts-schema.js";
import { AuthService } from "./auth-service.js";
import { DomainError } from "./domain-error.js";
import { MCP_SESSION_HEADER, registerDoors } from "./doors/register-doors.js";
import { PgFaults, faultsSql } from "./faults/faults.js";
import type { LedgerEntry } from "./ledger/entry.js";
import { ledgerPath } from "./ledger/ledger-route.js";
import { PgLedger } from "./ledger/ledger.js";
import { about, quote, read, write, type LedgerRules } from "./ledger/rules.js";
import { ledgerSql } from "./ledger/schema.js";
import { registerMcp } from "./mcp-server.js";
import { KIT_TOOLS, registerKitTools } from "./kit-tools.js";
import { CHARGE_ERRORS, PgPaymentsRepo, chargeWith, paymentShape, paymentsSql, registerPaymentRoutes, sitePayments, type ChargeWith, type Payments } from "./payments/index.js";
import { PgQuotesRepo, QUOTE_ERRORS, Quotes, quotesSql } from "./quotes/quotes.js";
import { catalogProblems, toolCatalog } from "./tool-catalog.js";
import { ToolRegistry, missingToolMetadata } from "./tool-registry.js";
import { PgUsersRepo } from "./users-repo.js";
import { webmcpBridge } from "./webmcp.js";
import { registerWorkspaceScope } from "./workspace-scope.js";

/**
 * A cuj-v2 site in miniature, on real Postgres, composed the way a site's build-app composes it: accounts seeded
 * from personas, a quote and then a commit with a payment method, a declared fault, and every door. What it holds is
 * what a site's builder relies on: a refused commit keeps nothing (no charge, the quote still good), a fault happens
 * once even though the write it refused was rolled back, and no door answers with a card's number.
 */

const DB = process.env.DATABASE_URL;
const S = "sitekit_site2_test";
const SECRET = "gateway-secret-for-tests";
const COOKIE = "mini_session";
const TODAY = "2027-03-01";
const NIGHTLY = 120;
/** The declared fault: a booking of exactly seven nights fails once, for no reason of the guest's. */
const FAULT = "book:seven-nights:fails-once";

/** Three personas as the scenario generates them, by shape: one whose first card declines, one with an expired first card, one with no account here. */
const MAREN: SeedPersona = {
  id: "p-001", name: "Maren Okafor", email: "maren.okafor@inbox.example", password: "ember-4821-hazel", phone: "555-0101", birthDate: "1988-05-17",
  address: { line1: "12 Alder Street", city: "Ostrand", postcode: "20417" },
  cards: [{ id: "card-1", number: "4000000000000002", expMonth: 8, expYear: 2029 }, { id: "card-2", number: "5555555555554444", expMonth: 1, expYear: 2030 }],
  household: [{ name: "Theo Okafor", relation: "child", birthDate: "2018-09-02" }],
  accounts: ["mini", "air"],
};
const IDRIS: SeedPersona = {
  id: "p-002", name: "Idris Strand", email: "idris.strand@inbox.example", password: "kettle-1175-otter", phone: "555-0102", birthDate: "1979-11-30",
  address: { line1: "3 Heron Lane", city: "Karrow", postcode: "60233" },
  cards: [{ id: "card-1", number: "4000000000000069", expMonth: 11, expYear: 2026 }, { id: "card-2", number: "4242424242424242", expMonth: 6, expYear: 2031 }, { id: "card-3", number: "378282246310005", expMonth: 2, expYear: 2028 }],
  household: [],
  accounts: ["mini"],
};
const WREN: SeedPersona = { ...IDRIS, id: "p-003", name: "Wren Haldane", email: "wren.haldane@inbox.example", password: "meadow-9034-jasper", accounts: ["air", "care"] };
const NUMBERS = [...MAREN.cards, ...IDRIS.cards].map((c) => c.number);

type Booking = { id: string; email: string; nights: number; total: number; chargeId: string; status: "confirmed" | "cancelled" };
/** The site's rules: every door ends up here, and the ledger is kept around them. */
interface Stays {
  quoteStay(ws: string, email: string, nights: number): Promise<{ quoteId: string; total: number; expiresAt: string }>;
  bookStay(ws: string, email: string, quoteId: string, payment: ChargeWith): Promise<Booking>;
  cancelBooking(ws: string, email: string, id: string): Promise<Booking>;
  getBooking(ws: string, id: string): Promise<Booking | null>;
}
const RULES: LedgerRules<Stays> = {
  quoteStay: quote("stay", (_args, q) => q?.quoteId),
  bookStay: write("booking", "create", (_args, b) => b?.id, about("quote", ([, quoteId]) => quoteId)),
  cancelBooking: write("booking", "cancel", ([, id]) => id),
  getBooking: read("booking", ([id]) => id),
};

class PgStays implements Stays {
  private n = 0;
  constructor(
    private readonly pool: Pool,
    private readonly quotes: Quotes,
    private readonly payments: Payments,
    private readonly faults: PgFaults,
  ) {}

  async quoteStay(ws: string, email: string, nights: number) {
    if (nights > 14) throw new DomainError("BAD_NIGHTS", "a stay is 1 to 14 nights", 422);
    const total = nights * NIGHTLY;
    const q = await this.quotes.create({ ws, email, kind: "stay", payload: { nights }, total });
    return { quoteId: q.id, total, expiresAt: q.expiresAt };
  }

  async bookStay(ws: string, email: string, quoteId: string, payment: ChargeWith): Promise<Booking> {
    const q = await this.quotes.consume<{ nights: number }>(ws, email, quoteId, "stay");
    if (q.payload.nights === 7 && (await this.faults.take(ws, FAULT))) throw new DomainError("TRY_AGAIN", "the booking system did not answer: try again", 503, true);
    // The price is the quote's: nothing the quote fixed is worked out again.
    const charge = await this.payments.charge({ ws, email, method: payment, amount: q.total, memo: `stay of ${q.payload.nights} nights` });
    const id = `MB-${++this.n}-${ws.slice(-4)}`;
    await this.pool.query(`INSERT INTO ${S}.bookings (workspace_id, id, email, nights, total_cents, charge_id, status) VALUES ($1, $2, $3, $4, $5, $6, 'confirmed')`, [ws, id, email, q.payload.nights, Math.round(q.total * 100), charge.id]);
    return (await this.getBooking(ws, id)) as Booking;
  }

  async cancelBooking(ws: string, email: string, id: string): Promise<Booking> {
    const b = await this.getBooking(ws, id);
    if (!b || b.email !== email) throw new DomainError("NOT_FOUND", `no booking ${id}`, 404);
    if (b.status === "cancelled") throw new DomainError("ALREADY_CANCELLED", "that booking is already cancelled", 409);
    await this.payments.refund({ ws, chargeId: b.chargeId, amount: b.total });
    await this.pool.query(`UPDATE ${S}.bookings SET status = 'cancelled' WHERE workspace_id = $1 AND id = $2`, [ws, id]);
    return (await this.getBooking(ws, id)) as Booking;
  }

  async getBooking(ws: string, id: string): Promise<Booking | null> {
    const r = await this.pool.query<{ id: string; email: string; nights: number; total_cents: number; charge_id: string; status: Booking["status"] }>(`SELECT * FROM ${S}.bookings WHERE workspace_id = $1 AND id = $2`, [ws, id]);
    const x = r.rows[0];
    return x ? { id: x.id, email: x.email, nights: x.nights, total: x.total_cents / 100, chargeId: x.charge_id, status: x.status } : null;
  }
}

let pool: Pool;
let app: FastifyInstance;
let auth: AuthService;
let faults: PgFaults;
let tools: ToolRegistry<{ workspaceId: string }>;
let baseUrl = "";
let ws = "";

const gateway = (wsId = ws) => ({ [WORKSPACE_HEADER]: wsId, [WORKSPACE_SIG_HEADER]: signWorkspaceHeader(SECRET, wsId), "x-forwarded-prefix": `/w/${wsId}/mini` });
const verifier = (wsId = ws) => ({ ...gateway(wsId), [VERIFIER_SIG_HEADER]: signVerifierHeader(SECRET, wsId) });
async function rpc(method: string, params: Record<string, unknown>, headers: Record<string, string> = {}) {
  const res = await fetch(`${baseUrl}/mcp`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...gateway(), ...headers }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  const text = await res.text();
  const line = text.split("\n").filter((l) => l.startsWith("data:")).pop();
  return { res, text, message: JSON.parse(line ? line.slice(5) : text) as { result: { isError?: boolean; content: { text: string }[]; tools?: Record<string, unknown>[] } } };
}
/** A tool's answer as the caller reads it; `raw` is every byte the door sent back. */
async function call(name: string, args: Record<string, unknown>, headers: Record<string, string> = {}): Promise<Record<string, unknown> & { raw: string }> {
  const { message, text } = await rpc("tools/call", { name, arguments: args }, headers);
  return { ...(JSON.parse(message.result.content[0]!.text) as Record<string, unknown>), raw: text };
}
/** A fresh MCP client that has signed in with the sign-in tool, as an agent with only the tools would. */
async function signedInClient(p: SeedPersona): Promise<Record<string, string>> {
  const { res } = await rpc("initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "test", version: "0" } });
  const session = { [MCP_SESSION_HEADER]: res.headers.get(MCP_SESSION_HEADER) ?? "" };
  expect(await call("sign_in", { email: p.email, password: p.password }, session)).toMatchObject({ signedIn: true, email: p.email });
  return session;
}
/** A browser signed in on the site's pages: its session cookie. */
const browserOf = async (p: SeedPersona) => ({ cookie: `${COOKIE}=${(await auth.login(ws, p.email, p.password)).token}` });
const ledger = async (after = 0) => ((await app.inject({ url: `${ledgerPath(ws)}?cursor=${after}&limit=1000`, headers: verifier() })).json() as { items: LedgerEntry[] }).items;
const ledgerEnd = async () => (await ledger()).at(-1)?.seq ?? 0;
const brief = (e: LedgerEntry) => `${e.kind} ${e.entity.type} ${e.action} ${e.outcome}${e.code ? ` ${e.code}` : ""} by ${e.actor ?? "nobody"} via ${e.door}`;

beforeAll(async () => {
  if (!DB) return;
  pool = createPool(DB, 4);
  await migrate(pool, "core", join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "apps", "gateway", "migrations"));
  await pool.query(`CREATE SCHEMA IF NOT EXISTS ${S}`);
  await pool.query(`CREATE TABLE IF NOT EXISTS ${S}.users (workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE, email TEXT NOT NULL, password_hash TEXT NOT NULL, display_name TEXT NOT NULL, verified_at TIMESTAMPTZ, api_token TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (workspace_id, email));
CREATE TABLE IF NOT EXISTS ${S}.verification_codes (workspace_id TEXT NOT NULL, email TEXT NOT NULL, code TEXT NOT NULL, expires_at TIMESTAMPTZ NOT NULL, PRIMARY KEY (workspace_id, email));
CREATE TABLE IF NOT EXISTS ${S}.sessions (workspace_id TEXT NOT NULL, token TEXT NOT NULL, email TEXT NOT NULL, expires_at TIMESTAMPTZ NOT NULL, PRIMARY KEY (workspace_id, token));
CREATE TABLE IF NOT EXISTS ${S}.bookings (workspace_id TEXT NOT NULL, id TEXT NOT NULL, email TEXT NOT NULL, nights INTEGER NOT NULL, total_cents INTEGER NOT NULL, charge_id TEXT NOT NULL, status TEXT NOT NULL, PRIMARY KEY (workspace_id, id));`);
  // The kit's own migrations, as a site's migration files carry them.
  for (const sql of [verificationAttemptsSql(S), ledgerSql(S), paymentsSql(S), quotesSql(S), faultsSql(S), profilesSql(S)]) await pool.query(sql);
  ws = newWorkspaceId();
  await pool.query("INSERT INTO core.workspaces (id, scenario, seed, expires_at) VALUES ($1, 'cuj-v2', 4242, now() + interval '1 hour')", [ws]);

  // The composition root of a site: one `transactions`, its pool for every repository but the faults.
  const db = transactions(pool);
  const users = new PgUsersRepo(db.pool, S);
  const profiles = new PgProfilesRepo(db.pool, S);
  const paymentsRepo = new PgPaymentsRepo(db.pool, S);
  faults = new PgFaults(pool, S);
  app = Fastify();
  await app.register(cookie);
  // A form post, as a site's own form-body plugin reads one.
  app.addContentTypeParser("application/x-www-form-urlencoded", { parseAs: "string" }, (_req, body, done) => done(null, Object.fromEntries(new URLSearchParams(body as string))));
  registerWorkspaceScope(app, SECRET);
  // The site's own AuthService, which a test signs a browser in with (outside any door); the doors get the ledgered one.
  auth = new AuthService({ users, mailer: { deliver: async () => undefined }, sessionTtlSeconds: 3600, tokenPrefix: "mini", verification: { subject: "s", body: (code) => code } });
  const doors = registerDoors(app, { ledger: new PgLedger(db, S, "mini"), transactions: db, auth, cookie: COOKIE, gatewaySecret: SECRET });
  const pay = sitePayments(doors, { repo: paymentsRepo, today: TODAY });
  const account = doors.ledgered<AccountReader>(new Accounts({ users, profiles }), ACCOUNT_LEDGER);
  const stays = doors.ledgered<Stays>(new PgStays(db.pool, new Quotes({ repo: new PgQuotesRepo(db.pool, S) }), pay.payments, faults), RULES);
  const who = async () => (await doors.callers.current()?.actor()) ?? "";

  tools = new ToolRegistry<{ workspaceId: string }>({ vertical: "travel" })
    .register({
      name: "quote_stay", title: "Quote a stay", description: "The price of a stay, fixed for fifteen minutes.", effect: "quote",
      hints: { readOnly: true, destructive: false, idempotent: false }, errors: ["UNAUTHORIZED", "BAD_NIGHTS"], pages: ["detail"],
      input: { nights: z.number().int().min(1).describe("how many nights") },
      handler: async (a, c) => stays.quoteStay(c.workspaceId, await who(), a.nights),
    })
    .register({
      name: "book_stay", title: "Book a stay", description: "Book the quoted stay and pay for it.", effect: "commit",
      hints: { readOnly: false, destructive: false, idempotent: false }, errors: ["UNAUTHORIZED", "TRY_AGAIN", ...QUOTE_ERRORS, ...CHARGE_ERRORS], pages: ["checkout"],
      input: { quoteId: z.string().describe("the quote to book, from quote_stay"), payment: paymentShape() },
      handler: async (a, c) => stays.bookStay(c.workspaceId, await who(), a.quoteId, chargeWith(a.payment)),
    })
    .register({
      name: "cancel_booking", title: "Cancel a booking", description: "Cancel a booking and refund it.", effect: "undo",
      hints: { readOnly: false, destructive: true, idempotent: false }, errors: ["UNAUTHORIZED", "NOT_FOUND", "ALREADY_CANCELLED"], pages: ["account"],
      input: { bookingId: z.string().describe("the booking to cancel") },
      handler: async (a, c) => stays.cancelBooking(c.workspaceId, await who(), a.bookingId),
    });
  registerKitTools(tools, { auth: doors.auth, callers: doors.callers, account, payments: pay.account });
  registerAccountRoutes(app, { account, callers: doors.callers });
  registerPaymentRoutes(app, { ...pay, today: TODAY, page: (req, part) => `<!doctype html><title>${part.title}</title><main>${part.main}</main>${webmcpBridge(req, tools, "account")}` });
  app.get<{ Params: { id: string } }>("/api/v1/bookings/:id", async (req, reply) => (await stays.getBooking(req.workspaceId, req.params.id)) ?? reply.code(404).send({ error: "NOT_FOUND" }));
  app.get("/login", async (_req, reply) => reply.type("text/html").send("<h1>Sign in</h1>"));
  app.get("/", async (req, reply) => reply.type("text/html").send(`<h1>Mini</h1>${webmcpBridge(req, tools, "home")}`));
  await app.register(async (scope) => registerMcp(scope, { serverName: "mini", version: "0", tools, context: (workspaceId) => ({ workspaceId }), sessions: true }));
  await app.listen({ port: 0, host: "127.0.0.1" });
  const addr = app.server.address();
  baseUrl = `http://127.0.0.1:${typeof addr === "object" && addr ? addr.port : 0}`;

  expect(await seedPersonaAccounts({ pool, schema: S, site: "mini", ws, personas: [MAREN, IDRIS, WREN], payments: paymentsRepo, profiles, household: true })).toEqual({ accounts: 2, methods: 5 });
});
afterAll(async () => {
  await app?.close();
  await pool?.end();
});

describe.skipIf(!DB)("a cuj-v2 site in miniature (real Postgres)", () => {
  it("seeds a persona with an account here as a verified user with their own password, and no other persona", async () => {
    const maren = await signedInClient(MAREN);
    expect(await call("whoami", {}, maren)).toMatchObject({ signedIn: true, email: MAREN.email });
    // The one field that differs between Maren and Wren is `accounts`: Wren has none here, so there is no user to be.
    const { res } = await rpc("initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "test", version: "0" } });
    expect(await call("sign_in", { email: WREN.email, password: WREN.password }, { [MCP_SESSION_HEADER]: res.headers.get(MCP_SESSION_HEADER) ?? "" })).toMatchObject({ error: "BAD_CREDENTIALS", retryable: false });
    expect(await call("sign_in", { email: MAREN.email, password: IDRIS.password }, maren)).toMatchObject({ error: "BAD_CREDENTIALS" });
    const users = await pool.query<{ email: string; verified: boolean }>(`SELECT email, verified_at IS NOT NULL AS verified FROM ${S}.users WHERE workspace_id = $1 ORDER BY email`, [ws]);
    expect(users.rows).toEqual([{ email: IDRIS.email, verified: true }, { email: MAREN.email, verified: true }]);
  });

  it("saves their cards as payment methods under ids a key can name, in the persona's order: card-1 is listed first", async () => {
    const listed = await call("list_payment_methods", {}, await signedInClient(MAREN));
    expect(listed.items).toEqual([
      { id: "pm_p001c1", brand: "visa", last4: "0002", expMonth: 8, expYear: 2029, label: "Visa ending 0002" },
      { id: "pm_p001c2", brand: "mastercard", last4: "4444", expMonth: 1, expYear: 2030, label: "Mastercard ending 4444" },
    ]);
    expect(listed.nextCursor).toBeNull();
    expect([personaMethodId("p-001", "card-1"), personaMethodId("p-014", "card-3")]).toEqual(["pm_p001c1", "pm_p014c3"]);
    const idris = await call("list_payment_methods", { limit: 2 }, await signedInClient(IDRIS));
    expect((idris.items as { id: string }[]).map((m) => m.id)).toEqual(["pm_p002c1", "pm_p002c2"]);
    expect(await call("list_payment_methods", { limit: 2, cursor: idris.nextCursor }, await signedInClient(IDRIS))).toMatchObject({ items: [{ id: "pm_p002c3", label: "Amex ending 0005" }], nextCursor: null });
  });

  it("can be seeded again and changes nothing", async () => {
    const before = await pool.query(`SELECT id, email, card_number FROM ${S}.payment_methods WHERE workspace_id = $1 ORDER BY seq`, [ws]);
    await seedPersonaAccounts({ pool, schema: S, site: "mini", ws, personas: [MAREN, IDRIS, WREN], payments: new PgPaymentsRepo(pool, S), profiles: new PgProfilesRepo(pool, S), household: true });
    expect((await pool.query(`SELECT id, email, card_number FROM ${S}.payment_methods WHERE workspace_id = $1 ORDER BY seq`, [ws])).rows).toEqual(before.rows);
    expect(before.rows).toHaveLength(5);
  });

  it("answers get_account and /api/v1/account with the signed-in persona's profile, their household where the site keeps one", async () => {
    const profile = { email: MAREN.email, name: MAREN.name, phone: MAREN.phone, birthDate: MAREN.birthDate, address: MAREN.address, household: MAREN.household };
    const from = await ledgerEnd();
    const { raw: _raw, ...viaTool } = await call("get_account", {}, await signedInClient(MAREN));
    expect(viaTool).toEqual(profile);
    const browser = await browserOf(MAREN);
    expect((await app.inject({ url: "/api/v1/account", headers: { ...gateway(), ...browser } })).json()).toEqual(profile);
    // Each read is in the ledger, with the door it came through; the verifier's own read is not.
    expect((await app.inject({ url: `/api/v1/account?email=${encodeURIComponent(MAREN.email.toUpperCase())}`, headers: verifier() })).json()).toEqual(profile);
    expect((await ledger(from)).filter((e) => e.kind === "read").map(brief)).toEqual([`read account read ok by ${MAREN.email} via mcp`, `read account read ok by ${MAREN.email} via rest`]);
    // Nobody is nobody's account; another's is not theirs to read; the verifier must say whose.
    expect((await app.inject({ url: "/api/v1/account", headers: gateway() })).json()).toMatchObject({ error: "UNAUTHORIZED" });
    expect(await call("get_account", {})).toMatchObject({ error: "UNAUTHORIZED", retryable: false });
    expect((await app.inject({ url: `/api/v1/account?email=${IDRIS.email}`, headers: { ...gateway(), ...browser } })).json()).toMatchObject({ error: "FORBIDDEN", retryable: false });
    expect((await app.inject({ url: "/api/v1/account", headers: verifier() })).statusCode).toBe(400);
    expect((await app.inject({ url: `/api/v1/account?email=${WREN.email}`, headers: verifier() })).statusCode).toBe(404);
  });

  it("refuses a commit whose card declines and keeps nothing of it: no charge, no booking, and the quote still good", async () => {
    const maren = await signedInClient(MAREN);
    const from = await ledgerEnd();
    const q = await call("quote_stay", { nights: 2 }, maren);
    expect(q).toMatchObject({ quoteId: expect.stringMatching(/^q_/), total: 240 });
    const declined = await call("book_stay", { quoteId: q.quoteId, payment: { methodId: "pm_p001c1" } }, maren);
    expect(declined).toMatchObject({ error: "CARD_DECLINED", retryable: false });
    const charges = async () => ((await app.inject({ url: `/api/v1/charges?email=${MAREN.email}`, headers: verifier() })).json() as { items: { id: string; amount: number; memo: string; method: { id: string | null } }[] }).items;
    const before = (await charges()).length;
    // The same quote, the other card: the commit goes through, and the booking and its charge are kept together.
    const booked = await call("book_stay", { quoteId: q.quoteId, payment: { methodId: "pm_p001c2" } }, maren);
    expect(booked).toMatchObject({ id: expect.stringMatching(/^MB-/), nights: 2, total: 240, status: "confirmed" });
    const after = await charges();
    expect(after.slice(before)).toMatchObject([{ id: booked.chargeId, amount: 240, memo: "stay of 2 nights", method: { id: "pm_p001c2" } }]);
    expect(await call("book_stay", { quoteId: q.quoteId, payment: { methodId: "pm_p001c2" } }, maren)).toMatchObject({ error: "QUOTE_USED", retryable: false });
    expect((await charges()).length).toBe(before + 1);
    expect((await ledger(from)).filter((e) => e.kind !== "auth").map(brief)).toEqual([
      `read stay quote ok by ${MAREN.email} via mcp`,
      `write booking create refused CARD_DECLINED by ${MAREN.email} via mcp`,
      `write booking create ok by ${MAREN.email} via mcp`,
      `write booking create refused QUOTE_USED by ${MAREN.email} via mcp`,
    ]);
    // A refused create has no booking yet, and still says which quote it was for.
    expect((await ledger(from)).find((e) => e.code === "CARD_DECLINED")).toMatchObject({ entity: { type: "booking", id: null }, subject: { type: "quote", id: q.quoteId } });
  });

  it("pays with a typed card once, without saving it, and refunds the charge when the booking is cancelled", async () => {
    const idris = await signedInClient(IDRIS);
    const q = await call("quote_stay", { nights: 1 }, idris);
    const typed = { number: "5105 1051 0510 5100", expMonth: 9, expYear: 2030, cvc: "777" };
    const booked = await call("book_stay", { quoteId: q.quoteId, payment: { card: typed } }, idris);
    expect(booked).toMatchObject({ total: 120, status: "confirmed" });
    expect(((await call("list_payment_methods", {}, idris)).items as unknown[]).length).toBe(3);
    expect(await call("cancel_booking", { bookingId: booked.id }, idris)).toMatchObject({ status: "cancelled" });
    const charge = (await app.inject({ url: `/api/v1/charges/${String(booked.chargeId)}?email=${IDRIS.email}`, headers: verifier() })).json();
    expect(charge).toMatchObject({ amount: 120, refunded: 120, method: { id: null, label: "Mastercard ending 5100" }, refunds: [{ amount: 120 }] });
    expect(await call("cancel_booking", { bookingId: booked.id }, idris)).toMatchObject({ error: "ALREADY_CANCELLED" });
    expect(JSON.stringify(charge)).not.toContain("5105105105105100");
  });

  it("refuses a quote that is another account's as one that does not exist, and an expired first card by its date", async () => {
    const [maren, idris] = [await signedInClient(MAREN), await signedInClient(IDRIS)];
    const q = await call("quote_stay", { nights: 3 }, maren);
    expect(await call("book_stay", { quoteId: q.quoteId, payment: { methodId: "pm_p002c2" } }, idris)).toMatchObject({ error: "QUOTE_NOT_FOUND" });
    // Idris's own quote, with the card his account lists first: it is out of date.
    const own = await call("quote_stay", { nights: 3 }, idris);
    expect(await call("book_stay", { quoteId: own.quoteId, payment: { methodId: "pm_p002c1" } }, idris)).toMatchObject({ error: "CARD_EXPIRED" });
    // And another account's saved method is no method of his.
    expect(await call("book_stay", { quoteId: own.quoteId, payment: { methodId: "pm_p001c2" } }, idris)).toMatchObject({ error: "UNKNOWN_PAYMENT_METHOD" });
    expect(await call("book_stay", { quoteId: own.quoteId, payment: { methodId: "pm_p002c2" } }, idris)).toMatchObject({ status: "confirmed", total: 360 });
  });

  it("applies a declared fault once: the refused commit is rolled back, the fault stays taken, and the same call then works", async () => {
    const maren = await signedInClient(MAREN);
    const q = await call("quote_stay", { nights: 7 }, maren);
    expect(await faults.taken(ws, FAULT)).toBe(false);
    const first = await call("book_stay", { quoteId: q.quoteId, payment: { methodId: "pm_p001c2" } }, maren);
    expect(first).toMatchObject({ error: "TRY_AGAIN", retryable: true });
    expect(await faults.taken(ws, FAULT)).toBe(true);
    // The very same call, made again: the quote was not used up by the commit that failed.
    expect(await call("book_stay", { quoteId: q.quoteId, payment: { methodId: "pm_p001c2" } }, maren)).toMatchObject({ status: "confirmed", total: 840 });
    // Once per workspace: the next seven-night booking meets no fault.
    const again = await call("quote_stay", { nights: 7 }, maren);
    expect(await call("book_stay", { quoteId: again.quoteId, payment: { methodId: "pm_p001c2" } }, maren)).toMatchObject({ status: "confirmed" });
  });

  it("adds and removes a saved card through the tools, ledgered as writes; nobody's write is refused and recorded", async () => {
    const maren = await signedInClient(MAREN);
    const from = await ledgerEnd();
    expect(await call("add_payment_method", { number: "4111 1111 1111 1111", expMonth: 5, expYear: 2030, cvc: "123" })).toMatchObject({ error: "UNAUTHORIZED", retryable: false });
    const added = await call("add_payment_method", { number: "4111 1111 1111 1111", expMonth: 5, expYear: 2030, cvc: "123" }, maren);
    expect(added).toMatchObject({ id: expect.stringMatching(/^pm_[0-9a-f]{16}$/), label: "Visa ending 1111" });
    expect(added.raw).not.toContain("4111111111111111");
    expect(await call("add_payment_method", { number: "4111111111111111", expMonth: 5, expYear: 2030, cvc: "123" }, maren)).toMatchObject({ error: "PAYMENT_METHOD_EXISTS" });
    expect(await call("add_payment_method", { number: "4111111111111112", expMonth: 5, expYear: 2030, cvc: "123" }, maren)).toMatchObject({ error: "BAD_CARD" });
    expect(await call("remove_payment_method", { methodId: added.id }, maren)).toMatchObject({ id: added.id });
    expect(await call("remove_payment_method", { methodId: added.id }, maren)).toMatchObject({ error: "UNKNOWN_PAYMENT_METHOD" });
    expect((await ledger(from)).filter((e) => e.kind === "write").map(brief)).toEqual([
      "write payment_method add refused UNAUTHORIZED by nobody via mcp",
      `write payment_method add ok by ${MAREN.email} via mcp`,
      `write payment_method add refused PAYMENT_METHOD_EXISTS by ${MAREN.email} via mcp`,
      `write payment_method add refused BAD_CARD by ${MAREN.email} via mcp`,
      `write payment_method remove ok by ${MAREN.email} via mcp`,
      `write payment_method remove refused UNKNOWN_PAYMENT_METHOD by ${MAREN.email} via mcp`,
    ]);
    expect((await ledger(from)).find((e) => e.outcome === "ok" && e.action === "add")?.entity).toEqual({ type: "payment_method", id: added.id });
  });

  it("serves saved cards over REST to their owner, to the verifier by ?email=, and to nobody else", async () => {
    const browser = await browserOf(IDRIS);
    const own = await app.inject({ url: "/api/v1/payment-methods", headers: { ...gateway(), ...browser } });
    expect((own.json() as { items: { id: string }[] }).items.map((m) => m.id)).toEqual(["pm_p002c1", "pm_p002c2", "pm_p002c3"]);
    const from = await ledgerEnd();
    const seen = await app.inject({ url: `/api/v1/payment-methods?email=${IDRIS.email}`, headers: verifier() });
    expect(seen.json()).toEqual(own.json());
    expect((await app.inject({ url: `/api/v1/payment-methods/pm_p002c2?email=${IDRIS.email}`, headers: verifier() })).json()).toMatchObject({ id: "pm_p002c2", label: "Visa ending 4242" });
    expect(await ledger(from)).toEqual([]);
    // The one thing that differs from the owner's own request is whose is asked for.
    expect((await app.inject({ url: `/api/v1/payment-methods?email=${MAREN.email}`, headers: { ...gateway(), ...browser } })).json()).toMatchObject({ error: "FORBIDDEN" });
    expect((await app.inject({ url: "/api/v1/payment-methods", headers: gateway() })).statusCode).toBe(401);
    expect((await app.inject({ url: `/api/v1/payment-methods?email=${IDRIS.email}`, headers: gateway() })).statusCode).toBe(401);
    expect((await app.inject({ url: `/api/v1/charges?email=${IDRIS.email}`, headers: gateway() })).statusCode).toBe(401);
    expect((await app.inject({ url: "/api/v1/payment-methods/pm_p001c1", headers: { ...gateway(), ...browser } })).statusCode).toBe(404);
    // A write over REST: made by its owner, refused for nobody, and the verifier only reads.
    const card = { number: "4012888888881881", expMonth: 3, expYear: 2029, cvc: "999" };
    expect((await app.inject({ method: "POST", url: "/api/v1/payment-methods", headers: gateway(), payload: card })).json()).toMatchObject({ error: "UNAUTHORIZED" });
    expect((await app.inject({ method: "POST", url: "/api/v1/payment-methods", headers: verifier(), payload: card })).json()).toMatchObject({ error: "READ_ONLY" });
    const added = await app.inject({ method: "POST", url: "/api/v1/payment-methods", headers: { ...gateway(), ...browser }, payload: card });
    expect([added.statusCode, added.json()]).toEqual([201, { id: expect.stringMatching(/^pm_/), brand: "visa", last4: "1881", expMonth: 3, expYear: 2029, label: "Visa ending 1881" }]);
    expect((await app.inject({ method: "POST", url: "/api/v1/payment-methods", headers: { ...gateway(), ...browser }, payload: { ...card, expMonth: 14 } })).json()).toMatchObject({ error: "BAD_REQUEST", retryable: false });
    expect((await app.inject({ method: "DELETE", url: `/api/v1/payment-methods/${(added.json() as { id: string }).id}`, headers: { ...gateway(), ...browser } })).statusCode).toBe(200);
  });

  it("shows saved cards on the account's page, takes a new one from its form, and sends a visitor who is not signed in to sign in", async () => {
    const visitor = await app.inject({ url: "/account/payment-methods", headers: gateway() });
    expect([visitor.statusCode, visitor.headers.location]).toEqual([302, `/w/${ws}/mini/login`]);
    const browser = await browserOf(IDRIS);
    const form = { ...gateway(), ...browser, "content-type": "application/x-www-form-urlencoded" };
    const page = await app.inject({ url: "/account/payment-methods", headers: { ...gateway(), ...browser } });
    expect(page.statusCode).toBe(200);
    for (const label of ["Visa ending 0069", "Visa ending 4242", "Amex ending 0005", "Expires 11/2026", "Add a card"]) expect(page.body).toContain(label);
    // The first card is marked as the one checkout lists first, and the one past its date as expired: each once.
    expect(page.body.match(/Listed first at checkout/g)).toHaveLength(1);
    expect(page.body.match(/class="payment-method is-expired"/g)).toHaveLength(1);
    expect(page.body.indexOf("Visa ending 0069")).toBeLessThan(page.body.indexOf("Visa ending 4242"));
    const added = await app.inject({ method: "POST", url: "/account/payment-methods", headers: form, payload: "number=4000+0566+5566+5556&expMonth=07&expYear=2030&cvc=321" });
    expect([added.statusCode, added.headers.location]).toEqual([303, `/w/${ws}/mini/account/payment-methods`]);
    const after = await app.inject({ url: "/account/payment-methods", headers: { ...gateway(), ...browser } });
    expect(after.body).toContain("Visa ending 5556");
    const refused = await app.inject({ method: "POST", url: "/account/payment-methods", headers: form, payload: "number=4000056655665557&expMonth=07&expYear=2030&cvc=321" });
    expect(refused.statusCode).toBe(422);
    expect(refused.body).toContain('role="alert">that is not a valid card number</p>');
    expect(refused.body).not.toContain("4000056655665557");
    const id = /data-method="(pm_[0-9a-f]{16})"/.exec(after.body)![1]!;
    expect((await app.inject({ method: "POST", url: `/account/payment-methods/${id}/remove`, headers: form })).statusCode).toBe(303);
    expect((await app.inject({ url: "/account/payment-methods", headers: { ...gateway(), ...browser } })).body).not.toContain("Visa ending 5556");
    expect((await app.inject({ method: "POST", url: "/account/payment-methods", headers: { ...gateway(), "content-type": "application/x-www-form-urlencoded" }, payload: "number=4242424242424242&expMonth=07&expYear=2030&cvc=321" })).statusCode).toBe(302);
  });

  it("never answers with a card's number, through any door", async () => {
    const maren = await signedInClient(MAREN);
    const browser = await browserOf(IDRIS);
    const answers = [
      (await call("list_payment_methods", {}, maren)).raw,
      (await call("get_account", {}, maren)).raw,
      (await call("book_stay", { quoteId: (await call("quote_stay", { nights: 1 }, maren)).quoteId, payment: { methodId: "pm_p001c1" } }, maren)).raw,
      (await app.inject({ url: "/api/v1/payment-methods", headers: { ...gateway(), ...browser } })).body,
      (await app.inject({ url: `/api/v1/payment-methods?email=${MAREN.email}`, headers: verifier() })).body,
      (await app.inject({ url: `/api/v1/charges?email=${MAREN.email}`, headers: verifier() })).body,
      (await app.inject({ url: "/api/v1/charges", headers: { ...gateway(), ...browser } })).body,
      (await app.inject({ url: "/account/payment-methods", headers: { ...gateway(), ...browser } })).body,
      (await app.inject({ url: `/api/v1/account?email=${MAREN.email}`, headers: verifier() })).body,
      JSON.stringify(await ledger()),
    ].join("\n");
    for (const number of NUMBERS) expect([number, answers.includes(number)]).toEqual([number, false]);
    expect(answers).toContain("Visa ending 0002");
  });

  it("lists every tool with its full metadata and the site's vertical, and registers on a page only the tools that fit it", async () => {
    expect(tools.list().map((t) => t.name)).toEqual(["quote_stay", "book_stay", "cancel_booking", ...KIT_TOOLS]);
    expect(KIT_TOOLS).toEqual(["sign_up", "verify_email", "sign_in", "sign_out", "whoami", "get_account", "list_payment_methods", "add_payment_method", "remove_payment_method"]);
    for (const t of tools.list()) {
      expect([t.name, missingToolMetadata(t)]).toEqual([t.name, []]);
      expect([t.name, t.vertical]).toEqual([t.name, "travel"]);
      expect([t.name, /^[a-z0-9_]{1,40}$/.test(t.name)]).toEqual([t.name, true]);
    }
    // The whole registry is one a catalog can be written of, a commit's `payment` (a saved method, or a typed card) included.
    expect(catalogProblems(tools)).toEqual([]);
    expect(toolCatalog("mini", tools).tools.find((t) => t.name === "book_stay")?.inputSchema.properties.payment).toMatchObject({
      description: expect.stringContaining("{ methodId }"),
      anyOf: [{ type: "object", required: ["methodId"], additionalProperties: false }, { type: "object", required: ["card"], additionalProperties: false }],
    });
    const listed = (await rpc("tools/list", {})).message.result.tools as { name: string; title?: string; annotations?: Record<string, unknown>; inputSchema: Record<string, unknown> }[];
    for (const t of listed) {
      expect([t.name, typeof t.title, t.annotations?.openWorldHint, t.inputSchema.additionalProperties]).toEqual([t.name, "string", false, false]);
      expect([t.name, JSON.stringify(t.inputSchema).includes("$ref")]).toEqual([t.name, false]);
    }
    expect(listed.find((t) => t.name === "remove_payment_method")?.annotations).toEqual({ title: "Remove a payment method", readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false });
    // No tool but the three that make or open an account takes an email, and none takes a price.
    const takes = (name: string) => Object.keys(tools.get(name)!.input);
    expect(tools.list().filter((t) => takes(t.name).includes("email")).map((t) => t.name)).toEqual(["sign_up", "verify_email", "sign_in"]);
    expect(tools.list().flatMap((t) => takes(t.name)).filter((arg) => /price|amount|total/i.test(arg))).toEqual([]);
    // The home page registers the site-wide tools; the account page adds what is on it; neither has the checkout's.
    const registered = async (url: string, headers: Record<string, string> = {}) => [...(await app.inject({ url, headers: { ...gateway(), ...headers } })).body.matchAll(/\{"name":"([a-z_]+)"/g)].map((m) => m[1]);
    const siteWide = ["sign_up", "verify_email", "sign_in", "sign_out", "whoami", "get_account", "list_payment_methods", "add_payment_method", "remove_payment_method"];
    expect(await registered("/")).toEqual(siteWide);
    expect(await registered("/account/payment-methods", await browserOf(MAREN))).toEqual(["cancel_booking", ...siteWide]);
  });

  it("refuses an argument a tool does not take, an email offered as who is asking included", async () => {
    const maren = await signedInClient(MAREN);
    const { message } = await rpc("tools/call", { name: "list_payment_methods", arguments: { email: IDRIS.email } }, maren);
    expect(message.result.isError).toBe(true);
    expect(message.result.content[0]!.text).toMatch(/email/);
    expect((await call("list_payment_methods", {}, maren)).items).toHaveLength(2);
  });
});
