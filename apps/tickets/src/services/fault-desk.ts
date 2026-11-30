import type { Pool } from "@benchme/core";
import type { FaultKind, TicketsBand, TicketsFault, TicketsFaultPoint } from "@benchme/scenarios";
import { DomainError, type CallerScope, type Faults } from "@benchme/site-kit";
import type { CatalogStore } from "../db/catalog-store.js";

/** How a showing differs once a fault on it has happened. */
export type FaultEffect = { band?: TicketsBand; soldOut?: boolean };

type Strike = { ws: string; fault: TicketsFault; heldSeats: readonly string[]; sellSeats: (seats: readonly string[]) => Promise<void> };

/** What one kind of declared fault does: the refusal the call that meets it gets, and what it leaves behind. */
export interface FaultStrategy {
  /** Whatever must outlast the refused call is done here, on the site's own connection; the refusal is returned for the caller to throw. */
  strike(s: Strike): Promise<DomainError>;
  after(fault: TicketsFault): FaultEffect;
}

/**
 * The fault kinds, by what each does. A registry: a kind added to the scenarios' FAULT_KINDS does not compile until
 * it says here what happens, and nothing else in the site names a kind.
 */
export const FAULT_STRATEGIES: Readonly<Record<FaultKind, FaultStrategy>> = {
  // Nothing to do with what was asked: the very same call works when made again.
  "fails-once": {
    strike: async () => new DomainError("TRY_AGAIN", "the box office did not answer in time: nothing was changed, try again", 503, true),
    after: () => ({}),
  },
  "price-changes-on-commit": {
    strike: async () => new DomainError("PRICE_CHANGED", "the price of this showing has changed since the seats were held: hold them again to see the new price", 409),
    after: (fault) => (fault.band ? { band: fault.band } : {}),
  },
  "sold-out-on-commit": {
    strike: async ({ fault, heldSeats, sellSeats }) => {
      if (fault.scope === "showing") return new DomainError("SOLD_OUT", "this showing has just sold out: nothing was charged", 409);
      await sellSeats(heldSeats);
      return new DomainError("SEATS_TAKEN", "those seats have just been sold to someone else: nothing was charged, hold other seats", 409);
    },
    after: (fault) => (fault.scope === "showing" ? { soldOut: true } : {}),
  },
};

/** The reason codes a declared fault can refuse a call with: a tool that may meet one lists these among its `errors`. */
export const FAULT_ERRORS = ["TRY_AGAIN", "PRICE_CHANGED", "SOLD_OUT", "SEATS_TAKEN"] as const;

/**
 * Applies the faults the scenario declared, at the call each names. A fault happens once per workspace (the kit's
 * `faults.take`), and what it leaves behind is kept although the call it refused is rolled back: the take, and the
 * seats it sold, are written on the site's own pool, never the transaction's.
 */
export class FaultDesk {
  constructor(private readonly d: { catalog: CatalogStore; faults: Faults; ownPool: Pool; callers: Pick<CallerScope, "current"> }) {}

  /** Refuses the call if a fault is declared for this showing at this point and has not happened yet. */
  async meet(ws: string, at: TicketsFaultPoint, showingId: string, heldSeats: readonly string[] = []): Promise<void> {
    // The verifier reads state after the fact: its looking is nobody's errand, and must not use up a fault a journey is written against.
    if (this.d.callers.current()?.observer) return;
    for (const fault of await this.d.catalog.declaredFaults(ws, [showingId])) {
      if (fault.at !== at || !(await this.d.faults.take(ws, fault.key))) continue;
      throw await FAULT_STRATEGIES[fault.kind].strike({ ws, fault, heldSeats, sellSeats: (seats) => this.sell(ws, fault, seats) });
    }
  }

  /** What the faults that have happened changed about these showings, by showing. */
  async effects(ws: string, showingIds: readonly string[]): Promise<Map<string, FaultEffect>> {
    const out = new Map<string, FaultEffect>();
    for (const fault of await this.d.catalog.declaredFaults(ws, showingIds)) {
      if (await this.d.faults.taken(ws, fault.key)) out.set(fault.showingId, { ...out.get(fault.showingId), ...FAULT_STRATEGIES[fault.kind].after(fault) });
    }
    return out;
  }

  private async sell(ws: string, fault: TicketsFault, seats: readonly string[]): Promise<void> {
    for (const seat of seats) {
      await this.d.ownPool.query("INSERT INTO tickets.fault_sales (workspace_id, showing_id, seat, fault_key) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING", [ws, fault.showingId, seat, fault.key]);
    }
  }
}
