import { withTx, type Pool } from "@benchme/core";
import { randomBytes } from "node:crypto";
import { DomainError } from "../domain-error.js";
import { checked } from "../ledger/schema.js";

/** How long a quote lasts: fifteen minutes of wall time, the one place the wall clock decides anything on a site. */
export const QUOTE_TTL_SECONDS = 15 * 60;

/** The reason codes a quote can be refused with. A commit tool that takes a quote lists these among its `errors`. */
export const QUOTE_ERRORS = ["QUOTE_NOT_FOUND", "QUOTE_EXPIRED", "QUOTE_USED"] as const;

/**
 * A price a site has fixed for someone: what was priced (`kind`, in the site's word: "stay", "trip", "order"), the
 * site's own record of it (`payload`: everything the commit needs, so it recomputes nothing the quote fixed), the
 * total in dollars, and when it stops being good.
 */
export type Quote<P = unknown> = { id: string; kind: string; email: string; payload: P; total: number; expiresAt: string };
export type NewQuote<P = unknown> = { ws: string; email: string; kind: string; payload: P; total: number; ttlSeconds?: number };

/** What trying to use a quote came to when it gave none. */
type Unusable = "missing" | "expired" | "used";

/** A site's quotes, per workspace. */
export interface QuotesRepo {
  insert(ws: string, quote: Quote): Promise<void>;
  /** The quote with that id, of that account and that kind, whatever its state; null for any other. */
  find(ws: string, email: string, id: string, kind: string): Promise<(Quote & { usedAt: string | null }) | null>;
  /** Marks the quote used if it is that account's, of that kind, unused and in date at `now`, in one step: two uses made at once cannot both get it. */
  use(ws: string, email: string, id: string, kind: string, now: Date): Promise<Quote | Unusable>;
}

const REFUSALS: Readonly<Record<Unusable, () => DomainError>> = {
  // Someone else's quote, or one of another kind, is no quote of theirs: the same answer as for one that never was.
  missing: () => new DomainError("QUOTE_NOT_FOUND", "no such quote: ask for a new one", 404),
  expired: () => new DomainError("QUOTE_EXPIRED", "that quote has expired: ask for a new one", 409),
  used: () => new DomainError("QUOTE_USED", "that quote has already been used", 409),
};

export type QuotesDeps = {
  repo: QuotesRepo;
  /** The wall clock a quote's fifteen minutes run on; injected so a test can move it. */
  now?: () => Date;
  newId?: () => string;
};

/**
 * Money moves in two calls: a quote tool fixes a price and answers with a quote's id, and the commit tool takes that
 * id. `create` keeps what was priced; `consume` hands it back exactly once, to the account it was made for, for the
 * kind of thing it priced, while it is in date. Consumed inside a site's write, a quote is used up only if the write
 * is kept: a commit refused for another reason (a declined card) leaves it good for another try.
 */
export class Quotes {
  private readonly now: () => Date;
  private readonly newId: () => string;
  constructor(private readonly d: QuotesDeps) {
    this.now = d.now ?? (() => new Date());
    this.newId = d.newId ?? (() => `q_${randomBytes(8).toString("hex")}`);
  }

  async create<P>(input: NewQuote<P>): Promise<{ id: string; expiresAt: string }> {
    const quote: Quote<P> = {
      id: this.newId(),
      kind: input.kind,
      email: input.email.trim().toLowerCase(),
      payload: input.payload,
      total: input.total,
      expiresAt: new Date(this.now().getTime() + (input.ttlSeconds ?? QUOTE_TTL_SECONDS) * 1000).toISOString(),
    };
    await this.d.repo.insert(input.ws, quote);
    return { id: quote.id, expiresAt: quote.expiresAt };
  }

  /** The quote, once: its payload and its total. Refused with QUOTE_NOT_FOUND, QUOTE_USED or QUOTE_EXPIRED. */
  async consume<P = unknown>(ws: string, email: string, id: string, kind: string): Promise<Quote<P>> {
    const used = await this.d.repo.use(ws, email.trim().toLowerCase(), id, kind, this.now());
    if (typeof used === "string") throw REFUSALS[used]();
    return used as Quote<P>;
  }

  /** The quote without using it, for a page that shows what is about to be paid: the same refusals as `consume`. */
  async peek<P = unknown>(ws: string, email: string, id: string, kind: string): Promise<Quote<P>> {
    const found = await this.d.repo.find(ws, email.trim().toLowerCase(), id, kind);
    const state = stateOf(found, this.now());
    if (state !== "good" || !found) throw REFUSALS[state === "good" ? "missing" : state]();
    const { usedAt: _usedAt, ...quote } = found;
    return quote as Quote<P>;
  }
}

/** Why a quote cannot be used, or that it can. A used quote is used whether or not it has also expired since. */
function stateOf(quote: (Quote & { usedAt: string | null }) | null, now: Date): Unusable | "good" {
  if (!quote) return "missing";
  if (quote.usedAt !== null) return "used";
  return Date.parse(quote.expiresAt) > now.getTime() ? "good" : "expired";
}

/** The same contract in memory, for tests. */
export class MemoryQuotesRepo implements QuotesRepo {
  private readonly quotes = new Map<string, Quote & { usedAt: string | null }>();
  private readonly key = (ws: string, id: string) => `${ws} ${id}`;

  async insert(ws: string, quote: Quote): Promise<void> {
    this.quotes.set(this.key(ws, quote.id), { ...quote, payload: structuredClone(quote.payload), usedAt: null });
  }

  async find(ws: string, email: string, id: string, kind: string) {
    const q = this.quotes.get(this.key(ws, id));
    return q && q.email === email && q.kind === kind ? { ...q, payload: structuredClone(q.payload) } : null;
  }

  async use(ws: string, email: string, id: string, kind: string, now: Date): Promise<Quote | Unusable> {
    const q = this.quotes.get(this.key(ws, id));
    const state = stateOf(q && q.email === email && q.kind === kind ? q : null, now);
    if (state !== "good" || !q) return state === "good" ? "missing" : state;
    q.usedAt = now.toISOString();
    const { usedAt: _usedAt, ...quote } = q;
    return { ...quote, payload: structuredClone(quote.payload) };
  }
}

type QRow = { id: string; kind: string; email: string; payload: unknown; total_cents: number; expires_at: Date; used_at: Date | null };
const toQuote = (r: QRow): Quote => ({ id: r.id, kind: r.kind, email: r.email, payload: r.payload, total: r.total_cents / 100, expiresAt: r.expires_at.toISOString() });
const COLS = "id, kind, email, payload, total_cents, expires_at, used_at";

/**
 * The quotes table under a site's own schema (./schema below). Build it with the pool the site's repositories use
 * (`transactions(pool).pool`): a quote consumed inside a write that is then refused is not used up.
 */
export class PgQuotesRepo implements QuotesRepo {
  private readonly s: string;
  constructor(
    private readonly pool: Pool,
    schema: string,
  ) {
    this.s = checked(schema);
  }

  async insert(ws: string, q: Quote): Promise<void> {
    await this.pool.query(`INSERT INTO ${this.s}.quotes (workspace_id, id, kind, email, payload, total_cents, expires_at) VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7)`, [
      ws,
      q.id,
      q.kind,
      q.email,
      JSON.stringify(q.payload ?? null),
      Math.round(q.total * 100),
      q.expiresAt,
    ]);
  }

  async find(ws: string, email: string, id: string, kind: string) {
    const r = await this.pool.query<QRow>(`SELECT ${COLS} FROM ${this.s}.quotes WHERE workspace_id = $1 AND id = $2 AND email = $3 AND kind = $4`, [ws, id, email, kind]);
    const row = r.rows[0];
    return row ? { ...toQuote(row), usedAt: row.used_at?.toISOString() ?? null } : null;
  }

  async use(ws: string, email: string, id: string, kind: string, now: Date): Promise<Quote | Unusable> {
    // One statement decides, under the row's lock: of two commits made at once with one quote, one gets it.
    return withTx(this.pool, async (c) => {
      const used = await c.query<QRow>(
        `UPDATE ${this.s}.quotes SET used_at = $5 WHERE workspace_id = $1 AND id = $2 AND email = $3 AND kind = $4 AND used_at IS NULL AND expires_at > $5 RETURNING ${COLS}`,
        [ws, id, email, kind, now],
      );
      if (used.rows[0]) return toQuote(used.rows[0]);
      const state = stateOf(await this.find(ws, email, id, kind), now);
      return state === "good" ? "missing" : state;
    });
  }
}

/** The quotes table, for one app schema: every site that quotes carries this text (`NNN_quotes.sql`). */
export function quotesTableSql(schema: string): string {
  const s = checked(schema);
  return `CREATE TABLE IF NOT EXISTS ${s}.quotes (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  id           TEXT NOT NULL,
  kind         TEXT NOT NULL,
  email        TEXT NOT NULL,
  payload      JSONB NOT NULL,
  total_cents  INTEGER NOT NULL CHECK (total_cents >= 0),
  expires_at   TIMESTAMPTZ NOT NULL,
  used_at      TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (workspace_id, id)
);
`;
}

/** The quotes' migrations, in order: the file suffix each site names one with, and its text for that site's schema. */
export const QUOTE_MIGRATIONS: readonly { suffix: string; sql: (schema: string) => string }[] = [{ suffix: "quotes", sql: quotesTableSql }];
export const quotesSql = (schema: string): string => QUOTE_MIGRATIONS.map((m) => m.sql(schema)).join("\n");
