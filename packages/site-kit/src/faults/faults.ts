import type { Pool } from "@benchme/core";
import { checked } from "../ledger/schema.js";

/**
 * Declared faults, at run time. A site's rows declare what goes wrong and where (a room that sells out as it is
 * booked, a price that changes at the commit, a call that fails once); the site's rules apply one at the point it
 * names by asking `take`. Nothing fails at random: a fault is a row, and it happens once per workspace.
 */
export interface Faults {
  /** True the first time it is asked for `key` in a workspace, false ever after: the fault happens once. */
  take(ws: string, key: string): Promise<boolean>;
  /** Whether the fault has happened in the workspace, without making it happen. */
  taken(ws: string, key: string): Promise<boolean>;
  /** Makes every fault of the workspace ready to happen again: what a re-seed does, as it replaces the site's rows. */
  reset(ws: string): Promise<void>;
}

/** Faults in memory, for tests of rules that apply them. */
export class MemoryFaults implements Faults {
  private readonly seen = new Set<string>();
  private readonly key = (ws: string, key: string) => `${ws} ${key}`;

  async take(ws: string, key: string): Promise<boolean> {
    if (this.seen.has(this.key(ws, key))) return false;
    this.seen.add(this.key(ws, key));
    return true;
  }

  async taken(ws: string, key: string): Promise<boolean> {
    return this.seen.has(this.key(ws, key));
  }

  async reset(ws: string): Promise<void> {
    for (const k of [...this.seen]) if (k.startsWith(`${ws} `)) this.seen.delete(k);
  }
}

/**
 * The `faults_taken` table under a site's own schema.
 *
 * Build it with the site's **own pool** (`d.pool`), not with `transactions(pool).pool`. A fault is applied inside a
 * write and usually refuses it, and a refused write is rolled back: taken on the write's connection, the fault would
 * be rolled back with it and happen again on every retry, forever. On the site's own pool the take is committed by
 * itself, whatever becomes of the write that asked. A test holds this (`faults.test.ts`).
 */
export class PgFaults implements Faults {
  private readonly s: string;
  constructor(
    private readonly ownPool: Pool,
    schema: string,
  ) {
    this.s = checked(schema);
  }

  async take(ws: string, key: string): Promise<boolean> {
    // The insert decides: of two asks made at once, one inserts the row and the other finds it there.
    const r = await this.ownPool.query(`INSERT INTO ${this.s}.faults_taken (workspace_id, key) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [ws, key]);
    return r.rowCount === 1;
  }

  async taken(ws: string, key: string): Promise<boolean> {
    return ((await this.ownPool.query(`SELECT 1 FROM ${this.s}.faults_taken WHERE workspace_id = $1 AND key = $2`, [ws, key])).rowCount ?? 0) > 0;
  }

  async reset(ws: string): Promise<void> {
    await this.ownPool.query(`DELETE FROM ${this.s}.faults_taken WHERE workspace_id = $1`, [ws]);
  }
}

/** The faults table, for one app schema: every site that declares faults carries this text (`NNN_faults.sql`). */
export function faultsTableSql(schema: string): string {
  const s = checked(schema);
  return `CREATE TABLE IF NOT EXISTS ${s}.faults_taken (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  key          TEXT NOT NULL,
  at           TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (workspace_id, key)
);
`;
}

/** The faults' migrations, in order: the file suffix each site names one with, and its text for that site's schema. */
export const FAULT_MIGRATIONS: readonly { suffix: string; sql: (schema: string) => string }[] = [{ suffix: "faults", sql: faultsTableSql }];
export const faultsSql = (schema: string): string => FAULT_MIGRATIONS.map((m) => m.sql(schema)).join("\n");
