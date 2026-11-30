import type { Pool } from "@benchme/core";
import type { air } from "@benchme/scenarios";
import { DomainError } from "@benchme/site-kit";

/**
 * What changes while a workspace is used: its trips, the travel credit its accounts hold, and the counter trips are
 * numbered from. The schedule and the fares are not here: they are the generator's (./worlds.ts).
 */
export interface AirStore {
  /** Makes the caller the only writer of the workspace until its transaction ends: seats are counted, then sold, by one writer at a time. */
  lock(ws: string): Promise<void>;
  /** Every confirmed trip of the workspace: what its flights have sold beyond the rows. */
  confirmedTrips(ws: string): Promise<air.Trip[]>;
  tripsOf(ws: string, email: string): Promise<air.Trip[]>;
  getTrip(ws: string, id: string): Promise<air.Trip | null>;
  insertTrip(ws: string, trip: air.Trip): Promise<void>;
  updateTrip(ws: string, trip: air.Trip): Promise<void>;
  /** The next number a booking reference is made from. */
  nextTripNumber(ws: string): Promise<number>;
  member(ws: string, email: string): Promise<air.LoyaltyMember | null>;
  creditsOf(ws: string, email: string): Promise<air.TravelCredit[]>;
  addCredit(ws: string, credit: { email: string; amount: number; reason: string; tripId: string | null; issuedAt: string }): Promise<air.TravelCredit>;
  /** Spends `amount` dollars of the account's credit, oldest first, or refuses when it holds less. */
  spendCredit(ws: string, email: string, amount: number): Promise<void>;
}

type TripRow = { doc: air.Trip };
type CreditRow = { id: string; email: string; amount_cents: number; remaining_cents: number; reason: string; trip_id: string | null; issued_at: string };
const toCredit = (r: CreditRow): air.TravelCredit => ({ id: r.id, email: r.email, amount: r.amount_cents / 100, remaining: r.remaining_cents / 100, reason: r.reason, tripId: r.trip_id, issuedAt: r.issued_at });

/** Trips are numbered from here at run time: far above any number the seeded history uses, so no two references meet. */
const FIRST_TRIP_NUMBER = 100_000;

/** The store in Postgres, under the `air` schema. Built with the pool the site's writes run on (`transactions(pool).pool`). */
export class PgAirStore implements AirStore {
  constructor(private readonly pool: Pool) {}

  async lock(ws: string): Promise<void> {
    await this.pool.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`air:${ws}`]);
  }

  async confirmedTrips(ws: string): Promise<air.Trip[]> {
    return (await this.pool.query<TripRow>("SELECT doc FROM air.trips WHERE workspace_id = $1 AND status = 'confirmed' ORDER BY seq", [ws])).rows.map((r) => r.doc);
  }

  async tripsOf(ws: string, email: string): Promise<air.Trip[]> {
    return (await this.pool.query<TripRow>("SELECT doc FROM air.trips WHERE workspace_id = $1 AND email = $2 ORDER BY seq", [ws, email])).rows.map((r) => r.doc);
  }

  async getTrip(ws: string, id: string): Promise<air.Trip | null> {
    return (await this.pool.query<TripRow>("SELECT doc FROM air.trips WHERE workspace_id = $1 AND id = $2", [ws, id.trim().toUpperCase()])).rows[0]?.doc ?? null;
  }

  async insertTrip(ws: string, trip: air.Trip): Promise<void> {
    await this.pool.query("INSERT INTO air.trips (workspace_id, id, email, status, doc) VALUES ($1, $2, $3, $4, $5::jsonb)", [ws, trip.id, trip.email, trip.status, JSON.stringify(trip)]);
  }

  async updateTrip(ws: string, trip: air.Trip): Promise<void> {
    await this.pool.query("UPDATE air.trips SET status = $3, doc = $4::jsonb WHERE workspace_id = $1 AND id = $2", [ws, trip.id, trip.status, JSON.stringify(trip)]);
  }

  async nextTripNumber(ws: string): Promise<number> {
    const r = await this.pool.query<{ value: number }>(
      "INSERT INTO air.counters (workspace_id, name, value) VALUES ($1, 'trip', $2) ON CONFLICT (workspace_id, name) DO UPDATE SET value = air.counters.value + 1 RETURNING value",
      [ws, FIRST_TRIP_NUMBER],
    );
    return r.rows[0]!.value;
  }

  async member(ws: string, email: string): Promise<air.LoyaltyMember | null> {
    const r = await this.pool.query<{ email: string; member_number: string; tier: air.TierId; since: number }>("SELECT email, member_number, tier, since FROM air.members WHERE workspace_id = $1 AND email = $2", [ws, email]);
    const row = r.rows[0];
    return row ? { email: row.email, memberNumber: row.member_number, tier: row.tier, since: row.since } : null;
  }

  async creditsOf(ws: string, email: string): Promise<air.TravelCredit[]> {
    return (await this.pool.query<CreditRow>("SELECT * FROM air.travel_credits WHERE workspace_id = $1 AND email = $2 ORDER BY seq", [ws, email])).rows.map(toCredit);
  }

  async addCredit(ws: string, credit: { email: string; amount: number; reason: string; tripId: string | null; issuedAt: string }): Promise<air.TravelCredit> {
    const n = Number((await this.pool.query<{ n: string }>("SELECT count(*) AS n FROM air.travel_credits WHERE workspace_id = $1", [ws])).rows[0]!.n);
    const cents = Math.round(credit.amount * 100);
    const r = await this.pool.query<CreditRow>(
      "INSERT INTO air.travel_credits (workspace_id, id, email, amount_cents, remaining_cents, reason, trip_id, issued_at) VALUES ($1, $2, $3, $4, $4, $5, $6, $7) RETURNING *",
      [ws, `TC-${String(n + 1).padStart(4, "0")}`, credit.email, cents, credit.reason, credit.tripId, credit.issuedAt],
    );
    return toCredit(r.rows[0]!);
  }

  async spendCredit(ws: string, email: string, amount: number): Promise<void> {
    let left = Math.round(amount * 100);
    const held = await this.pool.query<{ id: string; remaining_cents: number }>("SELECT id, remaining_cents FROM air.travel_credits WHERE workspace_id = $1 AND email = $2 AND remaining_cents > 0 ORDER BY seq FOR UPDATE", [ws, email]);
    for (const credit of held.rows) {
      if (left === 0) break;
      const part = Math.min(left, credit.remaining_cents);
      await this.pool.query("UPDATE air.travel_credits SET remaining_cents = remaining_cents - $3 WHERE workspace_id = $1 AND id = $2", [ws, credit.id, part]);
      left -= part;
    }
    // The quote counted on credit that has been spent since: nothing is taken, and the quote has to be made again.
    if (left > 0) throw new DomainError("CREDIT_CHANGED", "the account's travel credit is less than this quote counted on: ask for a new quote", 409);
  }
}
