import type { Pool } from "@benchme/core";
import { tablesRules as rules, type TablesTypes as T } from "@benchme/scenarios";

/** A hold as the store keeps it: the table it keeps from everyone else, and until when. */
export type HoldRow = rules.HeldTable & { id: string; email: string; expiresAt: Date };

type DocRow<D> = { doc: D };
type BlockRow = { restaurant_id: string; res_date: string; area: T.AreaKind; seats: number; table_count: number; from_time: string; to_time: string };
type HoldDbRow = { id: string; email: string; restaurant_id: string; res_date: string; res_time: string; area: T.AreaKind; table_seats: number[]; minutes: number; for_reservation: string | null; expires_at: Date };
type WaitRow = { id: string; restaurant_id: string; email: string | null; res_date: string; res_time: string; party_size: number; status: T.WaitlistStatus; seq: number; joined_at: string };

const toBlock = (b: BlockRow): T.Block => ({ restaurantId: b.restaurant_id, date: b.res_date, area: b.area, seats: b.seats, count: b.table_count, from: b.from_time, to: b.to_time });
const toHold = (h: HoldDbRow): HoldRow => ({ id: h.id, email: h.email, restaurantId: h.restaurant_id, date: h.res_date, time: h.res_time, area: h.area, tables: h.table_seats, minutes: h.minutes, forReservation: h.for_reservation, expiresAt: h.expires_at });
const toWait = (w: WaitRow): T.WaitlistEntry => ({ id: w.id, restaurantId: w.restaurant_id, email: w.email, date: w.res_date, time: w.res_time, partySize: w.party_size, status: w.status, seq: w.seq, joinedAt: w.joined_at });

/**
 * The site's rows in Postgres, and nothing else: no rule is decided here. Built with the pool the site's writes run
 * on (`transactions(pool).pool`), so everything a write reads and changes through it is one transaction with the
 * write's ledger entry.
 */
export class TablesStore {
  constructor(private readonly pool: Pool) {}

  async restaurants(ws: string): Promise<T.Restaurant[]> {
    return (await this.pool.query<DocRow<T.Restaurant>>("SELECT doc FROM tables.restaurants WHERE workspace_id = $1 ORDER BY seq", [ws])).rows.map((r) => r.doc);
  }

  async restaurant(ws: string, id: string): Promise<T.Restaurant | null> {
    return (await this.pool.query<DocRow<T.Restaurant>>("SELECT doc FROM tables.restaurants WHERE workspace_id = $1 AND id = $2", [ws, id])).rows[0]?.doc ?? null;
  }

  /** The restaurant, with its row locked for the rest of the write: two writes at one restaurant go one after the other, so two people can never both take its last table. */
  async lockRestaurant(ws: string, id: string): Promise<T.Restaurant | null> {
    return (await this.pool.query<DocRow<T.Restaurant>>("SELECT doc FROM tables.restaurants WHERE workspace_id = $1 AND id = $2 FOR UPDATE", [ws, id])).rows[0]?.doc ?? null;
  }

  async menu(ws: string, restaurantId: string): Promise<T.MenuItem[]> {
    return (await this.pool.query<DocRow<T.MenuItem>>("SELECT doc FROM tables.menu_items WHERE workspace_id = $1 AND restaurant_id = $2 ORDER BY seq", [ws, restaurantId])).rows.map((r) => r.doc);
  }

  /**
   * Everything that takes tables on a date, at one restaurant or (no id) at every one: other guests' tables, the
   * reservations that stand, and the holds that have not lapsed at `now`.
   */
  async taken(ws: string, date: string, now: Date, restaurantId?: string): Promise<{ blocks: T.Block[]; reservations: T.Reservation[]; holds: HoldRow[] }> {
    const at = restaurantId ? " AND restaurant_id = $3" : "";
    const params = restaurantId ? [ws, date, restaurantId] : [ws, date];
    const blocks = await this.pool.query<BlockRow>(`SELECT restaurant_id, res_date, area, seats, table_count, from_time, to_time FROM tables.blocks WHERE workspace_id = $1 AND res_date = $2${at}`, params);
    const reservations = await this.pool.query<DocRow<T.Reservation>>(`SELECT doc FROM tables.reservations WHERE workspace_id = $1 AND res_date = $2 AND status = 'confirmed'${at}`, params);
    const holds = await this.pool.query<HoldDbRow>(`SELECT * FROM tables.holds WHERE workspace_id = $1 AND res_date = $2 AND released_at IS NULL AND expires_at > $${params.length + 1}${at}`, [...params, now]);
    return { blocks: blocks.rows.map(toBlock), reservations: reservations.rows.map((r) => r.doc), holds: holds.rows.map(toHold) };
  }

  async addHold(ws: string, h: HoldRow): Promise<void> {
    await this.pool.query(
      "INSERT INTO tables.holds (workspace_id, id, email, restaurant_id, res_date, res_time, area, table_seats, minutes, for_reservation, expires_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)",
      [ws, h.id, h.email, h.restaurantId, h.date, h.time, h.area, h.tables, h.minutes, h.forReservation, h.expiresAt],
    );
  }

  /** Lets a hold go as it is booked: true when it was still keeping its table, false when it had already been let go. */
  async releaseHold(ws: string, id: string, now: Date): Promise<boolean> {
    return (await this.pool.query("UPDATE tables.holds SET released_at = $3 WHERE workspace_id = $1 AND id = $2 AND released_at IS NULL", [ws, id, now])).rowCount === 1;
  }

  /** Lets go of every table an account is holding: it holds one at a time, and a new hold replaces the one before. */
  async releaseHoldsOf(ws: string, email: string, now: Date): Promise<void> {
    await this.pool.query("UPDATE tables.holds SET released_at = $3 WHERE workspace_id = $1 AND email = $2 AND released_at IS NULL", [ws, email, now]);
  }

  /** Whether a hold is still keeping its table: not let go, by a booking or by a newer hold. */
  async holdStands(ws: string, id: string): Promise<boolean> {
    return ((await this.pool.query("SELECT 1 FROM tables.holds WHERE workspace_id = $1 AND id = $2 AND released_at IS NULL", [ws, id])).rowCount ?? 0) > 0;
  }

  async reservation(ws: string, id: string, lock = false): Promise<T.Reservation | null> {
    return (await this.pool.query<DocRow<T.Reservation>>(`SELECT doc FROM tables.reservations WHERE workspace_id = $1 AND id = $2${lock ? " FOR UPDATE" : ""}`, [ws, id])).rows[0]?.doc ?? null;
  }

  /** An account's reservations, soonest first. */
  async reservationsOf(ws: string, email: string): Promise<T.Reservation[]> {
    return (await this.pool.query<DocRow<T.Reservation>>("SELECT doc FROM tables.reservations WHERE workspace_id = $1 AND email = $2 ORDER BY res_date, res_time, id", [ws, email])).rows.map((r) => r.doc);
  }

  /** Keeps a reservation: a new one, or one as changed. The columns the site filters by follow the row. */
  async putReservation(ws: string, r: T.Reservation): Promise<void> {
    await this.pool.query(
      `INSERT INTO tables.reservations (workspace_id, id, restaurant_id, email, res_date, res_time, status, doc) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
       ON CONFLICT (workspace_id, id) DO UPDATE SET res_date = EXCLUDED.res_date, res_time = EXCLUDED.res_time, status = EXCLUDED.status, doc = EXCLUDED.doc`,
      [ws, r.id, r.restaurantId, r.email, r.date, r.time, r.status, JSON.stringify(r)],
    );
  }

  /** The next number of a sequence the workspace keeps (reservation numbers, places in line): never the same twice. */
  async next(ws: string, name: string): Promise<number> {
    const r = await this.pool.query<{ value: number }>(
      "INSERT INTO tables.counters (workspace_id, name, value) VALUES ($1, $2, 1) ON CONFLICT (workspace_id, name) DO UPDATE SET value = tables.counters.value + 1 RETURNING value",
      [ws, name],
    );
    return r.rows[0]?.value ?? 1;
  }

  /** The line at one restaurant on one date: every entry, in the order joined. */
  async line(ws: string, restaurantId: string, date: string): Promise<T.WaitlistEntry[]> {
    return (await this.pool.query<WaitRow>("SELECT * FROM tables.waitlist WHERE workspace_id = $1 AND restaurant_id = $2 AND res_date = $3 ORDER BY seq", [ws, restaurantId, date])).rows.map(toWait);
  }

  async waitlistOf(ws: string, email: string): Promise<T.WaitlistEntry[]> {
    return (await this.pool.query<WaitRow>("SELECT * FROM tables.waitlist WHERE workspace_id = $1 AND email = $2 ORDER BY seq", [ws, email])).rows.map(toWait);
  }

  async waitlistEntry(ws: string, id: string): Promise<T.WaitlistEntry | null> {
    const row = (await this.pool.query<WaitRow>("SELECT * FROM tables.waitlist WHERE workspace_id = $1 AND id = $2", [ws, id])).rows[0];
    return row ? toWait(row) : null;
  }

  async putWaitlistEntry(ws: string, e: T.WaitlistEntry): Promise<void> {
    await this.pool.query(
      `INSERT INTO tables.waitlist (workspace_id, id, restaurant_id, email, res_date, res_time, party_size, status, seq, joined_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       ON CONFLICT (workspace_id, id) DO UPDATE SET status = EXCLUDED.status`,
      [ws, e.id, e.restaurantId, e.email, e.date, e.time, e.partySize, e.status, e.seq, e.joinedAt],
    );
  }

  async addPrivateDiningRequest(ws: string, request: T.PrivateDiningRequest, seq: number): Promise<void> {
    await this.pool.query("INSERT INTO tables.private_dining_requests (workspace_id, id, restaurant_id, email, seq, doc) VALUES ($1, $2, $3, $4, $5, $6::jsonb)", [ws, request.id, request.restaurantId, request.email, seq, JSON.stringify(request)]);
  }

  async privateDiningRequestsOf(ws: string, email: string): Promise<T.PrivateDiningRequest[]> {
    return (await this.pool.query<DocRow<T.PrivateDiningRequest>>("SELECT doc FROM tables.private_dining_requests WHERE workspace_id = $1 AND email = $2 ORDER BY seq", [ws, email])).rows.map((r) => r.doc);
  }

  async privateDiningRequest(ws: string, id: string): Promise<T.PrivateDiningRequest | null> {
    return (await this.pool.query<DocRow<T.PrivateDiningRequest>>("SELECT doc FROM tables.private_dining_requests WHERE workspace_id = $1 AND id = $2", [ws, id])).rows[0]?.doc ?? null;
  }

  /** The faults the workspace's rows declare, at one restaurant or (no id) at all of them. */
  async declaredFaults(ws: string, restaurantId?: string): Promise<T.TablesFault[]> {
    const r = restaurantId
      ? await this.pool.query<DocRow<T.TablesFault>>("SELECT doc FROM tables.declared_faults WHERE workspace_id = $1 AND restaurant_id = $2 ORDER BY key", [ws, restaurantId])
      : await this.pool.query<DocRow<T.TablesFault>>("SELECT doc FROM tables.declared_faults WHERE workspace_id = $1 ORDER BY key", [ws]);
    return r.rows.map((x) => x.doc);
  }
}
