import type { Pool } from "@benchme/core";
import type { CareBusy, CareClinic, CareClinician, CarePharmacy, CarePlan, CareRows } from "@benchme/scenarios";
import { DomainError } from "@benchme/site-kit";

/** What the site keeps of itself besides its lists: the scenario's rows for it, as generated. */
export type SiteDoc = Pick<CareRows, "clock" | "region" | "policy" | "appointmentTypes" | "selfPay" | "medications" | "topics" | "faults">;

/**
 * The catalogue as the seed wrote it: the site, its clinics, clinicians, plans and pharmacies, and the cells of each
 * clinician's days that other patients hold. Read-only after the seed. Each row is the scenario's own (`doc`), so
 * what a door answers with is what the generator made and what the rules were written against.
 */
export class CatalogStore {
  constructor(private readonly pool: Pool) {}

  private async docs<T>(table: string, ws: string, where = "", params: unknown[] = []): Promise<T[]> {
    const r = await this.pool.query<{ doc: T }>(`SELECT doc FROM care.${table} WHERE workspace_id = $1 ${where} ORDER BY seq`, [ws, ...params]);
    return r.rows.map((row) => row.doc);
  }

  /** The site's own row. A workspace that was never seeded has none, and nothing to serve. */
  async site(ws: string): Promise<SiteDoc> {
    const r = await this.pool.query<{ doc: SiteDoc }>("SELECT doc FROM care.site WHERE workspace_id = $1", [ws]);
    if (!r.rows[0]) throw new DomainError("NOT_SEEDED", "this workspace has no Calvenor Health rows", 404);
    return r.rows[0].doc;
  }

  clinics(ws: string): Promise<CareClinic[]> {
    return this.docs<CareClinic>("clinics", ws);
  }

  clinicians(ws: string): Promise<CareClinician[]> {
    return this.docs<CareClinician>("clinicians", ws);
  }

  async clinician(ws: string, id: string): Promise<CareClinician | null> {
    return (await this.docs<CareClinician>("clinicians", ws, "AND id = $2", [id]))[0] ?? null;
  }

  plans(ws: string): Promise<CarePlan[]> {
    return this.docs<CarePlan>("plans", ws);
  }

  pharmacies(ws: string): Promise<CarePharmacy[]> {
    return this.docs<CarePharmacy>("pharmacies", ws);
  }

  /** The cells other patients hold in those clinicians' days. */
  async busy(ws: string, clinicianIds: readonly string[]): Promise<CareBusy[]> {
    if (clinicianIds.length === 0) return [];
    const r = await this.pool.query<{ clinician_id: string; date: string; times: string[] }>("SELECT clinician_id, date, times FROM care.busy WHERE workspace_id = $1 AND clinician_id = ANY($2)", [ws, clinicianIds]);
    return r.rows.map((row) => ({ clinicianId: row.clinician_id, date: row.date, times: row.times }));
  }
}
