import type { Pool } from "@benchme/core";
import type { TicketsAccessFeature, TicketsEvent, TicketsExtra, TicketsFault, TicketsFormat, TicketsHelpTopic, TicketsShowing, TicketsVenue } from "@benchme/scenarios";

/** What a list of showings is narrowed by: every filter given must hold. */
export type ShowingFilter = {
  eventId?: string | undefined;
  city?: string | undefined;
  venueId?: string | undefined;
  /** First and last date, both included. */
  dateFrom?: string | undefined;
  dateTo?: string | undefined;
  format?: TicketsFormat | undefined;
  access?: TicketsAccessFeature | undefined;
  /** Showings that start after this moment of the scenario's clock ("YYYY-MM-DD HH:MM"); cancelled ones are kept, since a listing shows them marked. */
  after: string;
};

/** A showing as a list sorts and groups it, without its seats: light enough to read thousands of. */
export type ShowingBrief = { id: string; eventId: string; venueId: string; city: string; date: string; time: string; status: TicketsShowing["status"]; adultFrom: number };

type Doc<T> = { doc: T };
type BriefRow = { id: string; event_id: string; venue_id: string; city: string; show_date: string; start_time: string; status: TicketsShowing["status"]; adult_from_cents: number };

/**
 * What Orrowen has on, as seeded: venues, events, showings, extras and help topics. Nothing here changes after a
 * workspace is seeded, and nothing here decides anything: it answers with the generator's own rows.
 */
export class CatalogStore {
  constructor(private readonly pool: Pool) {}

  private async docs<T>(table: string, ws: string, where = "", params: unknown[] = []): Promise<T[]> {
    const r = await this.pool.query<Doc<T>>(`SELECT doc FROM tickets.${table} WHERE workspace_id = $1 ${where} ORDER BY seq`, [ws, ...params]);
    return r.rows.map((x) => x.doc);
  }

  venues = (ws: string): Promise<TicketsVenue[]> => this.docs<TicketsVenue>("venues", ws);
  events = (ws: string): Promise<TicketsEvent[]> => this.docs<TicketsEvent>("events", ws);
  extras = (ws: string): Promise<TicketsExtra[]> => this.docs<TicketsExtra>("extras", ws);
  helpTopics = (ws: string): Promise<TicketsHelpTopic[]> => this.docs<TicketsHelpTopic>("help_topics", ws);

  async venue(ws: string, id: string): Promise<TicketsVenue | null> {
    return (await this.docs<TicketsVenue>("venues", ws, "AND id = $2", [id]))[0] ?? null;
  }

  async event(ws: string, id: string): Promise<TicketsEvent | null> {
    return (await this.docs<TicketsEvent>("events", ws, "AND id = $2", [id]))[0] ?? null;
  }

  async helpTopic(ws: string, slug: string): Promise<TicketsHelpTopic | null> {
    return (await this.docs<TicketsHelpTopic>("help_topics", ws, "AND slug = $2", [slug]))[0] ?? null;
  }

  /** The showings a filter keeps, in order of date, time and id, each without its seats. */
  async briefs(ws: string, f: ShowingFilter): Promise<ShowingBrief[]> {
    const params: unknown[] = [ws, f.after];
    let where = "workspace_id = $1 AND (show_date || ' ' || start_time) > $2";
    const add = (sql: string, value: unknown) => {
      if (value === undefined) return;
      params.push(value);
      where += ` AND ${sql.replace("?", `$${params.length}`)}`;
    };
    add("event_id = ?", f.eventId);
    add("lower(city) = lower(?)", f.city);
    add("venue_id = ?", f.venueId);
    add("show_date >= ?", f.dateFrom);
    add("show_date <= ?", f.dateTo);
    add("format = ?", f.format);
    add("? = ANY(access)", f.access);
    const r = await this.pool.query<BriefRow>(`SELECT id, event_id, venue_id, city, show_date, start_time, status, adult_from_cents FROM tickets.showings WHERE ${where} ORDER BY show_date, start_time, id`, params);
    return r.rows.map((x) => ({ id: x.id, eventId: x.event_id, venueId: x.venue_id, city: x.city, date: x.show_date, time: x.start_time, status: x.status, adultFrom: x.adult_from_cents / 100 }));
  }

  /** Showings whole, by id, in the order asked for; an id the workspace has no showing for is left out. */
  async showings(ws: string, ids: readonly string[]): Promise<TicketsShowing[]> {
    if (ids.length === 0) return [];
    const r = await this.pool.query<Doc<TicketsShowing>>("SELECT doc FROM tickets.showings WHERE workspace_id = $1 AND id = ANY($2)", [ws, ids]);
    const byId = new Map(r.rows.map((x) => [x.doc.id, x.doc]));
    return ids.flatMap((id) => byId.get(id) ?? []);
  }

  async showing(ws: string, id: string): Promise<TicketsShowing | null> {
    return (await this.showings(ws, [id]))[0] ?? null;
  }

  /**
   * Locks showings for the rest of the transaction, in id order: two writes that touch the same showing (a hold and
   * a purchase, two holds) go one after the other, so both cannot find the same seat free.
   */
  async lockShowings(ws: string, ids: readonly string[]): Promise<void> {
    for (const id of [...new Set(ids)].sort()) await this.pool.query("SELECT 1 FROM tickets.showings WHERE workspace_id = $1 AND id = $2 FOR UPDATE", [ws, id]);
  }

  /** The faults the scenario declared on these showings. */
  async declaredFaults(ws: string, showingIds: readonly string[]): Promise<TicketsFault[]> {
    if (showingIds.length === 0) return [];
    const r = await this.pool.query<Doc<TicketsFault>>("SELECT doc FROM tickets.declared_faults WHERE workspace_id = $1 AND showing_id = ANY($2) ORDER BY key", [ws, showingIds]);
    return r.rows.map((x) => x.doc);
  }

  /** The day the account joined the Reel Club, or null when it is no member. */
  async memberSince(ws: string, email: string): Promise<string | null> {
    const r = await this.pool.query<{ joined_on: string }>("SELECT joined_on FROM tickets.memberships WHERE workspace_id = $1 AND email = $2", [ws, email]);
    return r.rows[0]?.joined_on ?? null;
  }
}
