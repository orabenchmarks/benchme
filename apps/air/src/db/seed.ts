import { withTx, type Pool } from "@benchme/core";
import type { AirSiteRows, Persona } from "@benchme/scenarios";
import { cardLabel, personaMethodId, type PaymentsRepo } from "@benchme/site-kit";

/** What a re-seed clears, in an order the foreign keys allow: everything a workspace has done on the site, and its accounts. */
const CLEARED = ["trips", "members", "travel_credits", "counters", "worlds", "quotes", "refunds", "charges", "payment_methods", "profiles", "sessions", "verification_codes", "users"];

/**
 * Seeds a workspace's own rows from the airline's: the personas' trips, their memberships and their travel credit.
 * The schedule and the fares are not copied (./worlds.ts). Atomic, and a re-seed replaces: whatever the workspace
 * booked, changed or signed up for is gone.
 */
export async function seedAir(pool: Pool, ws: string, scenario: string, seed: number, rows: AirSiteRows | undefined): Promise<void> {
  await withTx(pool, async (c) => {
    for (const table of CLEARED) await c.query(`DELETE FROM air.${table} WHERE workspace_id = $1`, [ws]);
    if (!rows) return;
    await c.query("INSERT INTO air.worlds (workspace_id, scenario, seed) VALUES ($1, $2, $3)", [ws, scenario, seed]);
    for (const trip of rows.trips) await c.query("INSERT INTO air.trips (workspace_id, id, email, status, doc) VALUES ($1, $2, $3, $4, $5::jsonb)", [ws, trip.id, trip.email, trip.status, JSON.stringify(trip)]);
    for (const m of rows.members) await c.query("INSERT INTO air.members (workspace_id, email, member_number, tier, since) VALUES ($1, $2, $3, $4, $5)", [ws, m.email, m.memberNumber, m.tier, m.since]);
    for (const credit of rows.credits) {
      await c.query("INSERT INTO air.travel_credits (workspace_id, id, email, amount_cents, remaining_cents, reason, trip_id, issued_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)", [
        ws,
        credit.id,
        credit.email,
        Math.round(credit.amount * 100),
        Math.round(credit.remaining * 100),
        credit.reason,
        credit.tripId,
        credit.issuedAt,
      ]);
    }
  });
}

/**
 * The charges the personas' trips were paid with, each on the persona's own saved card: what a cancellation refunds
 * to. Run after the personas' accounts and cards are seeded.
 */
export async function seedCharges(payments: PaymentsRepo, ws: string, rows: AirSiteRows, personas: readonly Persona[]): Promise<number> {
  const byId = new Map(personas.map((p) => [p.id, p]));
  for (const charge of rows.charges) {
    const card = byId.get(charge.personaId)?.cards.find((c) => c.id === charge.cardId);
    if (!card) throw new Error(`charge ${charge.id} is on a card its persona does not carry: ${charge.personaId} ${charge.cardId}`);
    const last4 = card.number.slice(-4);
    await payments.addCharge(ws, { id: charge.id, email: charge.email, cents: Math.round(charge.amount * 100), memo: charge.memo, method: { id: personaMethodId(charge.personaId, charge.cardId), brand: card.brand, last4, label: cardLabel(card.brand, last4) } });
  }
  return rows.charges.length;
}
