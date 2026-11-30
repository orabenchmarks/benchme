import type { Pool } from "@benchme/core";
import type { CareAppointment, CareCoverage, CareDependant, CarePrescription, CareReferral, CareRefillRequest } from "@benchme/scenarios";
import { APPOINTMENT_COLUMNS, appointmentParams, toAppointment, toDependant, toPrescription, toReferral, toRefill, type AppointmentRow, type DependantRow, type PrescriptionRow, type ReferralRow, type RefillRow } from "./rows.js";

/**
 * What accounts hold, as rows: insurance, dependants, referrals, appointments, prescriptions, refill requests. Plain
 * reads and writes: every rule is the service's that calls these (../services), inside the transaction the ledgered
 * wrapper opened, on the pool it was built with.
 */
export class AccountStore {
  constructor(private readonly pool: Pool) {}

  /**
   * Holds everything else that asks for the same key until this transaction ends: a clinician's day while a slot in
   * it is decided, an account while its patients' appointments are counted. Outside a transaction it holds nothing.
   */
  async lock(ws: string, key: string): Promise<void> {
    await this.pool.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`care ${ws} ${key}`]);
  }

  /** The next number for a new row of that kind in the workspace: the seeded rows' numbering, carried on. */
  async nextNumber(ws: string, name: string): Promise<number> {
    const r = await this.pool.query<{ value: number }>(
      "INSERT INTO care.counters (workspace_id, name, value) VALUES ($1, $2, 1) ON CONFLICT (workspace_id, name) DO UPDATE SET value = care.counters.value + 1 RETURNING value",
      [ws, name],
    );
    return (r.rows[0] as { value: number }).value;
  }

  async coverage(ws: string, email: string): Promise<CareCoverage | null> {
    const r = await this.pool.query<{ plan_id: string | null; member_id: string | null }>("SELECT plan_id, member_id FROM care.coverage WHERE workspace_id = $1 AND email = $2", [ws, email]);
    return r.rows[0] ? { accountEmail: email, planId: r.rows[0].plan_id, memberId: r.rows[0].member_id } : null;
  }

  async dependants(ws: string, email: string): Promise<CareDependant[]> {
    const r = await this.pool.query<DependantRow>("SELECT id, email, name, birth_date, relation FROM care.dependants WHERE workspace_id = $1 AND email = $2 ORDER BY seq", [ws, email]);
    return r.rows.map(toDependant);
  }

  async insertDependant(ws: string, d: CareDependant): Promise<void> {
    await this.pool.query("INSERT INTO care.dependants (workspace_id, id, email, name, birth_date, relation) VALUES ($1, $2, $3, $4, $5, $6)", [ws, d.id, d.accountEmail, d.name, d.birthDate, d.relation]);
  }

  async deleteDependant(ws: string, email: string, id: string): Promise<void> {
    await this.pool.query("DELETE FROM care.dependants WHERE workspace_id = $1 AND email = $2 AND id = $3", [ws, email, id]);
  }

  async referrals(ws: string, email: string): Promise<CareReferral[]> {
    const r = await this.pool.query<ReferralRow>("SELECT * FROM care.referrals WHERE workspace_id = $1 AND email = $2 ORDER BY expires_on, id", [ws, email]);
    return r.rows.map(toReferral);
  }

  /** Every appointment of an account, any status, in the order they happen. */
  async appointments(ws: string, email: string): Promise<CareAppointment[]> {
    const r = await this.pool.query<AppointmentRow>("SELECT * FROM care.appointments WHERE workspace_id = $1 AND email = $2 ORDER BY date, time, id", [ws, email]);
    return r.rows.map(toAppointment);
  }

  async appointment(ws: string, id: string): Promise<CareAppointment | null> {
    const r = await this.pool.query<AppointmentRow>("SELECT * FROM care.appointments WHERE workspace_id = $1 AND id = $2", [ws, id]);
    return r.rows[0] ? toAppointment(r.rows[0]) : null;
  }

  /** The booked appointments in those clinicians' diaries, anyone's: only where and when they are is read. */
  async bookedWith(ws: string, clinicianIds: readonly string[]): Promise<CareAppointment[]> {
    if (clinicianIds.length === 0) return [];
    const r = await this.pool.query<AppointmentRow>("SELECT * FROM care.appointments WHERE workspace_id = $1 AND status = 'booked' AND clinician_id = ANY($2)", [ws, clinicianIds]);
    return r.rows.map(toAppointment);
  }

  async insertAppointment(ws: string, a: CareAppointment): Promise<void> {
    await this.pool.query(`INSERT INTO care.appointments (workspace_id, ${APPOINTMENT_COLUMNS.join(", ")}) VALUES ($1, ${APPOINTMENT_COLUMNS.map((_, i) => `$${i + 2}`).join(", ")})`, [ws, ...appointmentParams(a)]);
  }

  async moveAppointment(ws: string, id: string, to: { date: string; time: string; clinicId: string | null }): Promise<void> {
    await this.pool.query("UPDATE care.appointments SET date = $3, time = $4, clinic_id = $5 WHERE workspace_id = $1 AND id = $2 AND status = 'booked'", [ws, id, to.date, to.time, to.clinicId]);
  }

  async cancelAppointment(ws: string, id: string, c: { fee: CareAppointment["fee"]; refunded: number }): Promise<void> {
    await this.pool.query(
      "UPDATE care.appointments SET status = 'cancelled', cancelled_at = clock_timestamp(), fee_kind = $3, fee_cents = $4, fee_charge_id = $5, refunded_cents = $6 WHERE workspace_id = $1 AND id = $2 AND status = 'booked'",
      [ws, id, c.fee?.kind ?? null, c.fee ? Math.round(c.fee.amount * 100) : null, c.fee?.chargeId ?? null, Math.round(c.refunded * 100)],
    );
  }

  async prescriptions(ws: string, email: string): Promise<CarePrescription[]> {
    const r = await this.pool.query<PrescriptionRow>("SELECT * FROM care.prescriptions WHERE workspace_id = $1 AND email = $2 ORDER BY seq", [ws, email]);
    return r.rows.map(toPrescription);
  }

  async useRefill(ws: string, id: string): Promise<void> {
    await this.pool.query("UPDATE care.prescriptions SET refills_left = refills_left - 1 WHERE workspace_id = $1 AND id = $2", [ws, id]);
  }

  async refills(ws: string, email: string): Promise<CareRefillRequest[]> {
    const r = await this.pool.query<RefillRow>("SELECT * FROM care.refill_requests WHERE workspace_id = $1 AND email = $2 ORDER BY seq", [ws, email]);
    return r.rows.map(toRefill);
  }

  async insertRefill(ws: string, f: CareRefillRequest): Promise<void> {
    await this.pool.query("INSERT INTO care.refill_requests (workspace_id, id, prescription_id, email, pharmacy_id, status, requested_on, ready_on, estimated_cost_cents) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)", [
      ws,
      f.id,
      f.prescriptionId,
      f.accountEmail,
      f.pharmacyId,
      f.status,
      f.requestedOn,
      f.readyOn,
      Math.round(f.estimatedCost * 100),
    ]);
  }
}
