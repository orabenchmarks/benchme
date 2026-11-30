import type { Pool } from "@benchme/core";
import { staysInventory, type StaysCatalog, type StaysFault, type StaysHeld, type StaysInventory, type StaysNight, type StaysReview, type StaysUplift } from "@benchme/scenarios";

/** What the site sells from in one workspace: the catalog the rules read, its reviews and its declared faults. */
export type Catalog = StaysCatalog & { reviews: readonly StaysReview[]; faults: readonly StaysFault[] };

const EMPTY: Catalog = { properties: [], cityTaxes: [], events: [], promos: [], reviews: [], faults: [] };
/** How many workspaces' catalogs are kept in memory: the least recently read one goes first. */
const KEPT = 24;

/**
 * Reads a workspace's catalog. It never changes after the seed that wrote it (what changes is in `nights`,
 * `rate_uplifts` and the bookings), so it is read once and kept. An empty catalog is never kept: a read that came
 * before the seed must not hide what the seed then wrote.
 */
export class CatalogRepo {
  private readonly kept = new Map<string, Catalog>();
  constructor(private readonly pool: Pool) {}

  async load(ws: string): Promise<Catalog> {
    const held = this.kept.get(ws);
    if (held) {
      this.kept.delete(ws);
      this.kept.set(ws, held);
      return held;
    }
    const [properties, parts, reviews] = await Promise.all([
      this.pool.query<{ doc: Catalog["properties"][number] }>("SELECT doc FROM stays.properties WHERE workspace_id = $1 ORDER BY position", [ws]),
      this.pool.query<{ key: string; doc: unknown }>("SELECT key, doc FROM stays.catalog WHERE workspace_id = $1", [ws]),
      this.pool.query<{ doc: StaysReview }>("SELECT doc FROM stays.reviews WHERE workspace_id = $1 ORDER BY position", [ws]),
    ]);
    if (properties.rows.length === 0) return EMPTY;
    const part = <T>(key: string): T[] => (parts.rows.find((r) => r.key === key)?.doc as T[] | undefined) ?? [];
    const catalog: Catalog = { properties: properties.rows.map((r) => r.doc), cityTaxes: part("cityTaxes"), events: part("events"), promos: part("promos"), faults: part("faults"), reviews: reviews.rows.map((r) => r.doc) };
    this.kept.set(ws, catalog);
    if (this.kept.size > KEPT) this.kept.delete(this.kept.keys().next().value as string);
    return catalog;
  }

  /** Forgets a workspace's catalog: a seed calls it, having replaced the rows. */
  forget(ws: string): void {
    this.kept.delete(ws);
  }
}

type Queryable = Pick<Pool, "query">;

/**
 * Rooms free by night between two dates, as the rules read them: the nights the rows say are short, less the nights
 * confirmed bookings hold. `except` leaves one booking's own nights out, for a change that moves it.
 */
export async function inventoryBetween(db: Queryable, catalog: Pick<Catalog, "properties">, ws: string, from: string, to: string, except?: string): Promise<StaysInventory> {
  const [short, held] = await Promise.all([
    db.query<{ stay_id: string; room_id: string; night: string; rooms_left: number }>(
      "SELECT stay_id, room_id, to_char(night, 'YYYY-MM-DD') AS night, rooms_left FROM stays.nights WHERE workspace_id = $1 AND night >= $2 AND night < $3",
      [ws, from, to],
    ),
    db.query<{ stay_id: string; room_id: string; night: string }>(
      "SELECT stay_id, room_id, to_char(night, 'YYYY-MM-DD') AS night FROM stays.booking_nights WHERE workspace_id = $1 AND night >= $2 AND night < $3 AND booking_id IS DISTINCT FROM $4",
      [ws, from, to, except ?? null],
    ),
  ]);
  const nights: StaysNight[] = short.rows.map((r) => ({ stayId: r.stay_id, roomId: r.room_id, date: r.night, left: r.rooms_left }));
  // Each held night as a one-night stay: the rules count them the way they count any confirmed booking.
  const taken: StaysHeld[] = held.rows.map((r) => ({ stayId: r.stay_id, roomId: r.room_id, checkIn: r.night, checkOut: nextDay(r.night), status: "confirmed" }));
  return staysInventory(catalog.properties, nights, taken);
}

const nextDay = (date: string): string => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

/** The rates that have risen in a workspace (a declared price change that has happened), as the rules read them. */
export async function upliftsOf(db: Queryable, ws: string): Promise<StaysUplift> {
  const r = await db.query<{ stay_id: string; room_id: string; pct: number }>("SELECT stay_id, room_id, pct FROM stays.rate_uplifts WHERE workspace_id = $1", [ws]);
  const byRoom = new Map(r.rows.map((x) => [`${x.stay_id} ${x.room_id}`, x.pct]));
  return (stayId, roomId) => byRoom.get(`${stayId} ${roomId}`) ?? 0;
}
