import type { Pool } from "@benchme/core";
import type { AirSiteRows, ScenarioRegistry } from "@benchme/scenarios";
import { DomainError } from "@benchme/site-kit";

/** The airline as a workspace was seeded with it: the rows, and the seed they came from. */
export type World = { rows: AirSiteRows; seed: number };

/** Which airline a workspace has. */
export interface Worlds {
  /** The workspace's rows, or a refusal for a workspace that was never seeded with an airline. */
  of(ws: string): Promise<World>;
  /** Records what a workspace is seeded with. */
  set(ws: string, scenario: string, seed: number): Promise<void>;
}

/** How many generated scenarios are kept: a deployment serves a handful of seeds, and each is a few megabytes. */
const KEPT = 6;

/**
 * The schedule, fares, policies and declared faults are a pure function of a scenario and a seed, and the same for
 * every workspace seeded with them. So they are not copied into Postgres per workspace: the table keeps which
 * scenario and seed a workspace has, and the rows are generated once per (scenario, seed) and kept in memory. Any
 * replica answers for any workspace, since the table and the generator are all it needs.
 */
export class PgWorlds implements Worlds {
  private readonly generated = new Map<string, AirSiteRows | null>();

  constructor(
    private readonly pool: Pool,
    private readonly scenarios: ScenarioRegistry,
  ) {}

  async of(ws: string): Promise<World> {
    // Asked of the table every time, never remembered: a workspace seeded again elsewhere is another airline at once.
    const known = (await this.pool.query<{ scenario: string; seed: number }>("SELECT scenario, seed FROM air.worlds WHERE workspace_id = $1", [ws])).rows[0];
    const rows = known ? this.rowsOf(known.scenario, known.seed) : null;
    if (!known || !rows) throw new DomainError("NOT_FOUND", "this workspace has no Tallowmere Air: it was not seeded with one", 404);
    return { rows, seed: known.seed };
  }

  async set(ws: string, scenario: string, seed: number): Promise<void> {
    await this.pool.query("INSERT INTO air.worlds (workspace_id, scenario, seed) VALUES ($1, $2, $3) ON CONFLICT (workspace_id) DO UPDATE SET scenario = EXCLUDED.scenario, seed = EXCLUDED.seed", [ws, scenario, seed]);
  }

  /** The airline's rows for a scenario and a seed, generated once; null for a scenario that has no airline. */
  private rowsOf(scenario: string, seed: number): AirSiteRows | null {
    const key = `${scenario} ${seed}`;
    if (!this.generated.has(key)) {
      // The oldest goes when there are too many: a Map keeps the order its keys were added in.
      if (this.generated.size >= KEPT) this.generated.delete(this.generated.keys().next().value as string);
      this.generated.set(key, this.scenarios.get(scenario).generate(seed).air ?? null);
    }
    return this.generated.get(key) ?? null;
  }
}
