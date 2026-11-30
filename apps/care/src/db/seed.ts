import { withTx, type Pool } from "@benchme/core";
import type { CareRows, Persona } from "@benchme/scenarios";
import { personaMethodId, type PaymentsRepo } from "@benchme/site-kit";
import type { SiteDoc } from "./catalog-store.js";
import { APPOINTMENT_COLUMNS, PRESCRIPTION_COLUMNS, appointmentParams, prescriptionParams } from "./rows.js";

type Query = { query: (sql: string, params: unknown[]) => Promise<unknown> };

async function bulk(client: Query, table: string, columns: readonly string[], rows: unknown[][]): Promise<void> {
  if (rows.length === 0) return;
  const perRow = columns.length;
  const chunk = Math.floor(60_000 / perRow);
  for (let i = 0; i < rows.length; i += chunk) {
    const slice = rows.slice(i, i + chunk);
    const placeholders = slice.map((_, r) => `(${columns.map((__, c) => `$${r * perRow + c + 1}`).join(",")})`).join(",");
    await client.query(`INSERT INTO ${table} (${columns.join(",")}) VALUES ${placeholders}`, slice.flat());
  }
}

/** Every table of the workspace's that a seed fills or that holds what happened since: cleared before a re-seed. Children before parents. */
const TABLES = [
  "refill_requests", "prescriptions", "appointments", "referrals", "dependants", "coverage", "counters", "busy", "pharmacies", "plans", "clinicians", "clinics", "site",
  "refunds", "charges", "payment_methods", "quotes", "profiles", "sessions", "verification_codes", "users",
];

const cents = (amount: number): number => Math.round(amount * 100);
/** The number a seeded row's id ends in ("apt_0207" is 207): where the workspace's own numbering carries on from. */
const lastNumber = (ids: readonly string[]): number => Math.max(0, ...ids.map((id) => Number(/(\d+)$/.exec(id)?.[1] ?? 0)));

/**
 * Materialises a scenario's Calvenor Health rows under one workspace, atomically. A re-seed replaces: the workspace
 * is as the seed makes it, whatever was booked in it before. The personas' accounts and saved cards come after
 * (`seedPersonaAccounts`), and then the money that had already moved (`seedCharges`), which is charged to those cards.
 */
export async function seedCare(pool: Pool, ws: string, r: CareRows): Promise<void> {
  const site: SiteDoc = { clock: r.clock, region: r.region, policy: r.policy, appointmentTypes: r.appointmentTypes, selfPay: r.selfPay, medications: r.medications, topics: r.topics, faults: r.faults };
  await withTx(pool, async (c) => {
    for (const t of TABLES) await c.query(`DELETE FROM care.${t} WHERE workspace_id = $1`, [ws]);
    await c.query("INSERT INTO care.site (workspace_id, doc) VALUES ($1, $2::jsonb)", [ws, JSON.stringify(site)]);
    await bulk(c, "care.clinics", ["workspace_id", "id", "seq", "city", "doc"], r.clinics.map((x, i) => [ws, x.id, i, x.city, JSON.stringify(x)]));
    await bulk(c, "care.clinicians", ["workspace_id", "id", "seq", "city", "specialty", "doc"], r.clinicians.map((x, i) => [ws, x.id, i, x.city, x.specialty, JSON.stringify(x)]));
    await bulk(c, "care.plans", ["workspace_id", "id", "seq", "doc"], r.plans.map((x, i) => [ws, x.id, i, JSON.stringify(x)]));
    await bulk(c, "care.pharmacies", ["workspace_id", "id", "seq", "city", "doc"], r.pharmacies.map((x, i) => [ws, x.id, i, x.city, JSON.stringify(x)]));
    await bulk(c, "care.busy", ["workspace_id", "clinician_id", "date", "times"], r.busy.map((b) => [ws, b.clinicianId, b.date, b.times]));
    await bulk(c, "care.coverage", ["workspace_id", "email", "plan_id", "member_id"], r.coverage.map((x) => [ws, x.accountEmail, x.planId, x.memberId]));
    await bulk(c, "care.dependants", ["workspace_id", "id", "email", "name", "birth_date", "relation"], r.dependants.map((d) => [ws, d.id, d.accountEmail, d.name, d.birthDate, d.relation]));
    await bulk(c, "care.referrals", ["workspace_id", "id", "email", "patient_id", "specialty", "issued_on", "expires_on", "referred_by"], r.referrals.map((x) => [ws, x.id, x.accountEmail, x.patientId, x.specialty, x.issuedOn, x.expiresOn, x.referredBy]));
    await bulk(c, "care.appointments", ["workspace_id", ...APPOINTMENT_COLUMNS], r.appointments.map((a) => [ws, ...appointmentParams(a)]));
    await bulk(c, "care.prescriptions", ["workspace_id", ...PRESCRIPTION_COLUMNS], r.prescriptions.map((p) => [ws, ...prescriptionParams(p)]));
    await bulk(
      c,
      "care.refill_requests",
      ["workspace_id", "id", "prescription_id", "email", "pharmacy_id", "status", "requested_on", "ready_on", "estimated_cost_cents"],
      r.refillRequests.map((f) => [ws, f.id, f.prescriptionId, f.accountEmail, f.pharmacyId, f.status, f.requestedOn, f.readyOn, cents(f.estimatedCost)]),
    );
    await bulk(c, "care.counters", ["workspace_id", "name", "value"], [[ws, "appointment", lastNumber(r.appointments.map((a) => a.id))], [ws, "refill", lastNumber(r.refillRequests.map((f) => f.id))], [ws, "dependant", 0]]);
  });
}

/**
 * The charges that were made before the workspace opened (a video visit paid for when it was booked, a missed
 * appointment's fee), each on the persona's own saved card, under the id the appointment already names. Run after
 * the personas' cards are saved.
 */
export async function seedCharges(payments: PaymentsRepo, ws: string, r: CareRows, personas: readonly Persona[]): Promise<number> {
  for (const charge of r.charges) {
    const persona = personas.find((p) => p.email === charge.accountEmail);
    const card = persona?.cards.find((c) => c.id === charge.cardId);
    if (!persona || !card) throw new Error(`care: the seeded charge ${charge.id} is on a card nobody carries`);
    await payments.addCharge(ws, { id: charge.id, email: charge.accountEmail.toLowerCase(), cents: cents(charge.amount), memo: charge.memo, method: { id: personaMethodId(persona.id, card.id), brand: card.brand, last4: card.number.slice(-4), label: card.label } });
  }
  return r.charges.length;
}
