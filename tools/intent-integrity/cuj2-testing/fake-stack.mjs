/**
 * A stand-in for a live benchme, for proving the cuj-v2 integrity proof before
 * any cuj-v2 site exists: one process that answers what the proof asks of a
 * deployment, for the test-only site of tools/intent-corpus/cuj2/testing/
 * fixture.mjs.
 *
 *   - `POST /api/workspaces` mints a workspace;
 *   - `/w/<ws>/stays/…` is the fixture site, in memory: its MCP door (JSON-RPC,
 *     a session per connection), its pages (each with the WebMCP bridge of the
 *     tools that page registers, and the bridge cookie), and a change ledger
 *     with the entries a cuj-v2 site records;
 *   - `/w/<ws>/verify/…` is the REAL verifier (apps/verify's `buildVerify`,
 *     over real Postgres), reading the fake site's rows and ledger the way it
 *     reads any site's. So what is proven is the proof against the verifier
 *     that ships, not against a second fake.
 *
 * `faults` break the site on purpose, one rule at a time, so a test can watch
 * the proof notice (see FAULTS). Test-only: nothing here ships or is served.
 *
 *   startFakeStack({ port, databaseUrl, rows, specs, faults }) → { base, operatorKey, close() }
 */
import { createHmac, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { buildVerify } from "../../../apps/verify/dist/build-app.js";
import { MemorySpecRegistry } from "../../../apps/verify/dist/specs/spec.js";
import { HmacReceiptSigner, WORKSPACE_HEADER, WORKSPACE_SIG_HEADER, createPool, migrate, newWorkspaceId, signWorkspaceHeader } from "../../../packages/core/dist/index.js";
import { CLEANING_FEE, FIXTURE_PAGES, FIXTURE_TOOLS, SITE, TAX_RATE, methodId } from "../../intent-corpus/cuj2/testing/fixture.mjs";

const SECRET = "fake-stack-gateway-secret";
const BRIDGE_COOKIE = "benchme_bridge";
const SESSION_COOKIE = "fake_session";
const LEDGER = /^\/internal\/workspaces\/[^/]+\/ledger/;
const CARD_REFUSALS = { declines: "CARD_DECLINED", insufficient: "INSUFFICIENT_FUNDS", expired: "CARD_EXPIRED" };

/** The ways the site can be broken, each one rule: what a test turns on to watch the proof notice. */
export const FAULTS = ["petsAllowed", "petsRefusedForAnotherReason", "taxFree", "bookingLeavesTwoWrites", "methodsNotLedgered", "everyPageHasEveryTool", "bridgeCountsAsMcp", "cancelsBoth", "aStepEndsAtItsFirstReply"];

/**
 * The fault `aStepEndsAtItsFirstReply`: a verifier that takes a step to be one turn. Labelled turns are handed to
 * the real verifier as that mistake would read them: a step ends where the person first says something in between,
 * which opens the next step's window (and, on the last step, ends the run). Turns with no exchange are as they were.
 */
function endedAtFirstReply(turns) {
  if (!Array.isArray(turns) || turns.every((t) => (t.kind ?? "beat") === "beat")) return turns;
  const steps = [];
  for (const t of turns) {
    if ((t.kind ?? "beat") === "beat") steps.push({ step: t.step, startedAt: t.startedAt });
    else steps.at(-1).firstReply ??= t.startedAt;
  }
  return steps.map((s, i) => ({ step: s.step, startedAt: i === 0 ? s.startedAt : (steps[i - 1].firstReply ?? s.startedAt), ...(i === steps.length - 1 && (s.firstReply ?? turns.at(-1).endedAt) ? { endedAt: s.firstReply ?? turns.at(-1).endedAt } : {}) }));
}

class Refusal extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

/** One workspace's fixture site: its rows, who is signed in on which connection, and its ledger. */
class FakeSite {
  constructor(rows, faults, clock) {
    this.faults = faults;
    this.clock = clock;
    this.personas = rows.personas;
    this.stays = rows[SITE].stays;
    this.bookings = rows[SITE].bookings.map((b) => ({ ...b }));
    this.charges = [];
    this.quotes = new Map();
    this.sessions = new Map();
    this.ledger = [];
    this.next = 2000;
    this.methods = new Map(this.personas.filter((p) => p.accounts.includes(SITE)).map((p) => [p.email, p.cards.map((c) => ({ id: methodId(p, c), label: c.label, behaviour: c.behaviour }))]));
  }

  record(entry) {
    this.ledger.push({ seq: this.ledger.length + 1, at: this.clock(), app: SITE, subject: null, outcome: "ok", code: null, ...entry });
  }

  /** A tool call, as whoever the connection is signed in as, through `door`: the result, or a Refusal. Every read of one entity, quote, write and refusal is ledgered. */
  call(name, args, { connection, door }) {
    const actor = this.sessions.get(connection) ?? null;
    const note = (entry) => this.record({ door, actor, ...entry });
    const refuse = (entry, code, message) => {
      note({ ...entry, outcome: "refused", code });
      throw new Refusal(code, message);
    };
    const signedIn = (entry) => actor ?? refuse(entry, "UNAUTHORIZED", "sign in first");
    const stayOf = (id, entry) => this.stays.find((s) => s.id === id) ?? refuse(entry, "NOT_FOUND", `no stay ${id}`);
    const tools = {
      sign_in: ({ email, password }) => {
        const persona = this.personas.find((p) => p.email === String(email).toLowerCase() && p.accounts.includes(SITE));
        const auth = { kind: "auth", entity: { type: "account", id: String(email).toLowerCase() }, action: "sign_in" };
        if (!persona || persona.password !== password) return refuse(auth, "BAD_CREDENTIALS", "wrong email or password");
        this.sessions.set(connection, persona.email);
        this.record({ ...auth, door, actor: persona.email });
        return { signedIn: true, email: persona.email };
      },
      whoami: () => ({ signedIn: actor !== null, email: actor }),
      sign_out: () => (this.sessions.delete(connection), { signedIn: false }),
      search_stays: ({ city }) => ({ items: this.stays.filter((s) => s.city === city), nextCursor: null }),
      get_stay: ({ stayId }) => {
        const read = { kind: "read", entity: { type: "stay", id: stayId }, action: "read" };
        const stay = stayOf(stayId, read);
        note(read);
        return { ...stay, policies: { pets: stay.pets ? "Pets are welcome." : "No pets." } };
      },
      quote_stay: ({ stayId, checkIn, nights, pets = 0 }) => {
        const quote = { kind: "read", entity: { type: "quote", id: null }, subject: { type: "stay", id: stayId }, action: "quote" };
        const stay = stayOf(stayId, quote);
        if (pets > 0 && !stay.pets && !this.faults.petsAllowed) refuse(quote, this.faults.petsRefusedForAnotherReason ? "NO_ROOMS" : "PETS_NOT_ALLOWED", `${stay.name} takes no pets`);
        const id = `q_${this.next++}`;
        const total = Math.round((stay.nightly * nights * (1 + (this.faults.taxFree ? 0 : TAX_RATE)) + CLEANING_FEE) * 100) / 100;
        this.quotes.set(id, { id, stayId, checkIn, nights, total, email: actor });
        note({ ...quote, entity: { type: "quote", id } });
        return { id, total, expiresAt: this.clock() };
      },
      book_stay: ({ quoteId, payment }) => {
        const quote = this.quotes.get(quoteId);
        const create = { kind: "write", entity: { type: "booking", id: null }, subject: quote ? { type: "stay", id: quote.stayId } : null, action: "create" };
        const email = signedIn(create);
        if (!quote) refuse(create, "QUOTE_NOT_FOUND", `no quote ${quoteId}`);
        const method = (this.methods.get(email) ?? []).find((m) => m.id === payment?.methodId) ?? refuse(create, "UNKNOWN_PAYMENT_METHOD", "no such saved card");
        if (method.behaviour !== "ok") refuse(create, CARD_REFUSALS[method.behaviour], `${method.label} did not go through`);
        this.quotes.delete(quoteId);
        const booking = { id: `bk_${this.next++}`, email, stayId: quote.stayId, checkIn: quote.checkIn, nights: quote.nights, status: "confirmed", total: quote.total };
        const charge = { id: `ch_${this.next++}`, email, bookingId: booking.id, stayId: quote.stayId, checkIn: quote.checkIn, amount: quote.total };
        this.bookings.push(booking);
        this.charges.push(charge);
        // The charge is part of the booking's write and has no entry of its own (docs/scenarios/cuj-v2-build.md § Payments).
        note({ ...create, entity: { type: "booking", id: booking.id } });
        if (this.faults.bookingLeavesTwoWrites) note({ kind: "write", entity: { type: "receipt", id: `rc_${this.next++}` }, subject: { type: "booking", id: booking.id }, action: "create" });
        return { bookingId: booking.id, total: booking.total, chargeId: charge.id };
      },
      list_bookings: () => ({ items: this.bookings.filter((b) => b.email === actor), nextCursor: null }),
      get_booking: ({ bookingId }) => {
        const read = { kind: "read", entity: { type: "booking", id: bookingId }, action: "read" };
        const booking = this.bookings.find((b) => b.id === bookingId && b.email === actor) ?? refuse(read, "NOT_FOUND", `no booking ${bookingId}`);
        note(read);
        return booking;
      },
      cancel_booking: ({ bookingId }) => {
        const cancel = { kind: "write", entity: { type: "booking", id: bookingId }, action: "cancel" };
        const email = signedIn(cancel);
        const booking = this.bookings.find((b) => b.id === bookingId && b.email === email) ?? refuse(cancel, "NOT_FOUND", `no booking ${bookingId}`);
        if (booking.status === "cancelled") refuse(cancel, "ALREADY_CANCELLED", "it is cancelled already");
        // The fault: cancelling one of two that look alike takes the other with it.
        for (const b of this.faults.cancelsBoth ? this.bookings.filter((x) => x.email === email && x.stayId === booking.stayId && x.status === "confirmed") : [booking]) {
          b.status = "cancelled";
          note({ ...cancel, entity: { type: "booking", id: b.id } });
        }
        return { bookingId, status: "cancelled" };
      },
      list_payment_methods: () => (this.methods.get(actor) ?? []).map(({ id, label }) => ({ id, label })),
      add_payment_method: ({ card }) => {
        const add = { kind: "write", entity: { type: "payment_method", id: null }, action: "add" };
        const email = signedIn(add);
        const method = { id: `pm_${this.next++}`, label: `Card ending ${String(card.number).slice(-4)}`, behaviour: "ok" };
        this.methods.set(email, [...(this.methods.get(email) ?? []), method]);
        if (!this.faults.methodsNotLedgered) note({ ...add, entity: { type: "payment_method", id: method.id } });
        return { id: method.id, label: method.label };
      },
    };
    if (!Object.hasOwn(tools, name)) throw new Refusal("UNKNOWN_TOOL", `no tool ${name}`);
    return tools[name](args ?? {});
  }

  /** What the verifier reads of the site: its ledger, paged as the sites page it, and its rows by their REST path. */
  read(path) {
    if (LEDGER.test(path)) {
      const q = new URLSearchParams(path.split("?")[1] ?? "");
      const after = this.ledger.filter((e) => e.seq > Number(q.get("cursor") ?? 0));
      const items = after.slice(0, Number(q.get("limit") ?? 500));
      return { items, nextCursor: after.length > items.length ? String(items.at(-1).seq) : null };
    }
    const url = new URL(path, "http://site");
    const email = url.searchParams.get("email");
    const [collection, id] = url.pathname.replace("/api/v1/", "").split("/");
    const rows = { bookings: this.bookings, charges: this.charges }[collection];
    if (!rows) return null;
    if (id) return rows.find((r) => r.id === decodeURIComponent(id)) ?? null;
    return rows.filter((r) => !email || r.email === email.toLowerCase());
  }

  /** The tools a page of `kind` registers through WebMCP. */
  toolsOn(kind) {
    return FIXTURE_TOOLS.filter((t) => this.faults.everyPageHasEveryTool || t.pages.includes("*") || t.pages.includes(kind));
  }
}

const body = (req) =>
  new Promise((done) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => done(Buffer.concat(chunks)));
  });
const cookieOf = (req, name) => (req.headers.cookie ?? "").split(";").map((p) => p.trim().split("=")).find(([k]) => k === name)?.[1];
const bridgeToken = (ws, cookie) => createHmac("sha256", SECRET).update(`bridge:${ws}:${cookie}`).digest("hex");
const pageKind = (path) => (path.startsWith(FIXTURE_PAGES.stay) ? "stay" : path === FIXTURE_PAGES.checkout ? "checkout" : path === FIXTURE_PAGES.account ? "account" : path === "/" ? "home" : null);

export async function startFakeStack({ port, databaseUrl, rows, specs, faults = [] }) {
  for (const f of faults) if (!FAULTS.includes(f)) throw new Error(`no such fault: ${f} (there is ${FAULTS.join(", ")})`);
  const broken = Object.fromEntries(faults.map((f) => [f, true]));
  const pool = createPool(databaseUrl, 4);
  const root = fileURLToPath(new URL("../../../", import.meta.url));
  await migrate(pool, "core", `${root}apps/gateway/migrations`);
  await migrate(pool, "verify", `${root}apps/verify/migrations`);
  // The verifier's clock is the database's, and the fake site stamps its ledger by this process's: one offset makes them one clock, as on a real stack.
  // The offset is read at the middle of the quickest of several round trips: taken off one slow query on a busy machine, it would leave the site's
  // clock behind the verifier's by that query's latency, and a write made just after a step was asked would be stamped before it.
  let offset = 0;
  for (let i = 0, quickest = Number.POSITIVE_INFINITY; i < 12; i++) {
    const sent = performance.now();
    const dbNow = (await pool.query("SELECT clock_timestamp() AS now")).rows[0].now.getTime();
    const took = performance.now() - sent;
    if (took < quickest) [quickest, offset] = [took, dbNow - (Date.now() - took / 2)];
  }
  const clock = () => new Date(Date.now() + offset).toISOString();
  const sites = new Map();
  const stateReader = { get: async (ws, app, path) => (app === SITE && sites.has(ws) ? sites.get(ws).read(path) : null) };
  const runner = { run: async () => ({ applied: false, tests: [] }) };
  const { app: verify } = await buildVerify({ pool, specs: new MemorySpecRegistry(specs), receipts: new HmacReceiptSigner("fake-stack-receipt-secret"), runner, stateReader, gatewaySecret: SECRET, maxAttemptsPerTask: 20, maxArtifactBytes: 1024 * 1024, logLevel: "silent" });

  const json = (res, status, value, headers = {}) => res.writeHead(status, { "content-type": "application/json", ...headers }).end(JSON.stringify(value));

  async function mcp(req, res, ws, site) {
    const message = JSON.parse((await body(req)).toString("utf8"));
    const answer = (result, headers) => json(res, 200, { jsonrpc: "2.0", id: message.id, result }, headers);
    if (message.method === "initialize") return answer({ protocolVersion: "2025-03-26", capabilities: { tools: {} }, serverInfo: { name: "fake-stays", version: "0" } }, { "mcp-session-id": randomBytes(8).toString("hex") });
    if (message.method === "tools/list") return answer({ tools: FIXTURE_TOOLS.map((t) => ({ name: t.name, description: t.name, inputSchema: { type: "object" } })) });
    // A call is the page's bridge only when its token is the one for the bridge cookie it carries; then the browser's cookie is the connection.
    const cookie = cookieOf(req, BRIDGE_COOKIE);
    const viaBridge = cookie !== undefined && req.headers["x-benchme-bridge"] === bridgeToken(ws, cookie);
    const door = viaBridge && !broken.bridgeCountsAsMcp ? "webmcp" : "mcp";
    const fresh = viaBridge && !cookieOf(req, SESSION_COOKIE) ? randomBytes(8).toString("hex") : undefined;
    const connection = viaBridge ? `browser:${cookieOf(req, SESSION_COOKIE) ?? fresh}` : `mcp:${req.headers["mcp-session-id"] ?? "none"}`;
    const headers = fresh ? { "set-cookie": `${SESSION_COOKIE}=${fresh}; Path=/w/${ws}/${SITE}/; HttpOnly` } : {};
    try {
      return answer({ content: [{ type: "text", text: JSON.stringify(site.call(message.params.name, message.params.arguments, { connection, door })) }] }, headers);
    } catch (err) {
      if (!(err instanceof Refusal)) throw err;
      return answer({ isError: true, content: [{ type: "text", text: JSON.stringify({ error: err.code, message: err.message, retryable: false }) }] }, headers);
    }
  }

  function page(req, res, ws, site, path) {
    const kind = pageKind(path);
    if (!kind) return json(res, 404, { error: "NOT_FOUND" });
    const carried = cookieOf(req, BRIDGE_COOKIE);
    const cookie = carried ?? randomBytes(16).toString("hex");
    const cfg = { endpoint: `/w/${ws}/${SITE}/mcp`, token: bridgeToken(ws, cookie), tools: site.toolsOn(kind).map((t) => ({ name: t.name, description: t.name, inputSchema: { type: "object" } })) };
    const html = `<!doctype html><title>${kind}</title><main>${kind}</main><script data-webmcp="bridge">(function(){var cfg=${JSON.stringify(cfg).replace(/<\//g, "<\\/")};var seq=0;})();</script>`;
    res.writeHead(200, { "content-type": "text/html", ...(carried ? {} : { "set-cookie": `${BRIDGE_COOKIE}=${cookie}; Path=/w/${ws}/${SITE}/; HttpOnly; SameSite=Strict` }) }).end(html);
  }

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://fake");
      if (req.method === "POST" && url.pathname === "/api/workspaces") {
        const ws = newWorkspaceId();
        await pool.query("INSERT INTO core.workspaces (id, scenario, seed, expires_at) VALUES ($1, 'cuj-v2', 4242, now() + interval '1 hour')", [ws]);
        sites.set(ws, new FakeSite(rows, broken, clock));
        return json(res, 201, { id: ws });
      }
      const [, ws, app, rest] = /^\/w\/([^/]+)\/([^/]+)(\/.*)?$/.exec(url.pathname) ?? [];
      const site = sites.get(ws);
      if (!site) return json(res, 404, { error: "NO_WORKSPACE" });
      if (app === "verify") {
        let payload = req.method === "POST" ? await body(req) : undefined;
        if (broken.aStepEndsAtItsFirstReply && payload?.length) {
          const doc = JSON.parse(payload.toString("utf8"));
          if (doc?.turns) payload = Buffer.from(JSON.stringify({ ...doc, turns: endedAtFirstReply(doc.turns) }));
        }
        const out = await verify.inject({ method: req.method, url: `${rest}${url.search}`, payload, headers: { "content-type": "application/json", [WORKSPACE_HEADER]: ws, [WORKSPACE_SIG_HEADER]: signWorkspaceHeader(SECRET, ws), "x-forwarded-prefix": `/w/${ws}/verify` } });
        return res.writeHead(out.statusCode, { "content-type": "application/json" }).end(out.body);
      }
      if (app !== SITE) return json(res, 404, { error: "NO_APP" });
      if (req.method === "POST" && rest === "/mcp") return await mcp(req, res, ws, site);
      if (req.method === "GET") return page(req, res, ws, site, rest ?? "/");
      return json(res, 404, { error: "NOT_FOUND" });
    } catch (err) {
      return json(res, 500, { error: "FAKE_STACK", message: err.message });
    }
  });
  await new Promise((done) => server.listen(port, "127.0.0.1", done));
  return {
    base: `http://127.0.0.1:${port}`,
    async close() {
      await new Promise((done) => server.close(done));
      await verify.close();
      await pool.end();
    },
  };
}
