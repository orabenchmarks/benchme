import { withTx, type Pool } from "@benchme/core";
import { stayNights, type Persona, type StaysRows } from "@benchme/scenarios";
import { PgPaymentsRepo, PgProfilesRepo, seedPersonaAccounts, type ChargeMethod } from "@benchme/site-kit";

type Client = { query: (sql: string, params: unknown[]) => Promise<unknown> };

async function bulk(client: Client, table: string, columns: string[], rows: unknown[][]): Promise<void> {
  if (rows.length === 0) return;
  const perRow = columns.length;
  const chunk = Math.floor(60_000 / perRow);
  for (let i = 0; i < rows.length; i += chunk) {
    const slice = rows.slice(i, i + chunk);
    const placeholders = slice.map((_, r) => `(${columns.map((__, c) => `$${r * perRow + c + 1}`).join(",")})`).join(",");
    await client.query(`INSERT INTO ${table} (${columns.join(",")}) VALUES ${placeholders}`, slice.flat());
  }
}

/** Everything of a workspace the site holds but its ledger, child tables first: what a re-seed replaces. */
const TABLES = ["booking_charges", "booking_nights", "bookings", "refunds", "charges", "payment_methods", "quotes", "faults_taken", "rate_uplifts", "nights", "reviews", "catalog", "properties", "counters", "profiles", "sessions", "verification_codes", "users"];

/** The card a seeded booking was paid with, as a charge names it: the persona's own card, by the saved method's id. */
function methodOf(personas: readonly Persona[], email: string, methodId: string): ChargeMethod {
  const persona = personas.find((p) => p.email.toLowerCase() === email);
  const card = persona?.cards.find((c) => methodId.endsWith(`c${c.id.replace("card-", "")}`));
  if (!card) throw new Error(`a seeded booking of ${email} was paid with ${methodId}, which is no card of theirs`);
  return { id: methodId, brand: card.brand, last4: card.number.slice(-4), label: card.label };
}

/**
 * Materialises a scenario's stays rows under one workspace: the catalog, the personas who have an account here
 * (verified, with their saved cards and profiles) and their history, each booking with the charge that paid for it,
 * so a cancellation has something to refund. A re-seed replaces everything but the ledger.
 */
export async function seedStays(pool: Pool, ws: string, rows: StaysRows | undefined, personas: readonly Persona[]): Promise<{ properties: number; bookings: number; accounts: number }> {
  const s: StaysRows = rows ?? { properties: [], cityTaxes: [], events: [], nights: [], reviews: [], promos: [], bookings: [], faults: [], personaRoles: {}, history: [] };
  await withTx(pool, async (c) => {
    for (const t of TABLES) await c.query(`DELETE FROM stays.${t} WHERE workspace_id = $1`, [ws]);
    await bulk(c, "stays.properties", ["workspace_id", "id", "position", "doc"], s.properties.map((p, i) => [ws, p.id, i, JSON.stringify(p)]));
    await bulk(c, "stays.catalog", ["workspace_id", "key", "doc"], Object.entries({ cityTaxes: s.cityTaxes, events: s.events, promos: s.promos, faults: s.faults }).map(([key, doc]) => [ws, key, JSON.stringify(doc)]));
    await bulk(c, "stays.reviews", ["workspace_id", "id", "stay_id", "position", "doc"], s.reviews.map((r, i) => [ws, r.id, r.stayId, i, JSON.stringify(r)]));
    await bulk(c, "stays.nights", ["workspace_id", "stay_id", "room_id", "night", "rooms_left"], s.nights.map((n) => [ws, n.stayId, n.roomId, n.date, n.left]));
    await bulk(
      c,
      "stays.bookings",
      ["workspace_id", "id", "email", "guest_name", "stay_id", "room_id", "rate_plan", "check_in", "check_out", "adults", "children", "pets", "extras", "promo_code", "member", "status", "price", "total_cents", "paid_with", "created_at"],
      s.bookings.map((b) => [ws, b.id, b.email, b.guestName, b.stayId, b.roomId, b.ratePlan, b.checkIn, b.checkOut, b.adults, b.children, b.pets, b.extras, b.promoCode, b.member, b.status, JSON.stringify(b.price), Math.round(b.total * 100), methodOf(personas, b.email, b.paidWith).label, b.createdAt]),
    );
    await bulk(c, "stays.booking_nights", ["workspace_id", "booking_id", "stay_id", "room_id", "night"], s.bookings.filter((b) => b.status === "confirmed").flatMap((b) => stayNights(b.checkIn, b.checkOut).map((night) => [ws, b.id, b.stayId, b.roomId, night])));
    await bulk(c, "stays.booking_charges", ["workspace_id", "booking_id", "charge_id"], s.bookings.map((b) => [ws, b.id, seedChargeId(b.id)]));
  });
  const payments = new PgPaymentsRepo(pool, "stays");
  const seeded = await seedPersonaAccounts({ pool, schema: "stays", site: "stays", ws, personas, payments, profiles: new PgProfilesRepo(pool, "stays"), household: true });
  for (const b of s.bookings) {
    await payments.addCharge(ws, { id: seedChargeId(b.id), email: b.email, cents: Math.round(b.total * 100), memo: `Booking ${b.id}`, method: methodOf(personas, b.email, b.paidWith) });
  }
  return { properties: s.properties.length, bookings: s.bookings.length, accounts: seeded.accounts };
}

/** The id of the charge that paid for a seeded booking: derived, so a key can name it before any workspace exists. */
export const seedChargeId = (bookingId: string): string => `ch_${bookingId.toLowerCase().replace(/[^a-z0-9]/g, "")}`;
