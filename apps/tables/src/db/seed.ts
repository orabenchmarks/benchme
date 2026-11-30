import { withTx, type Pool, type PoolClient } from "@benchme/core";
import type { Persona, TablesRows } from "@benchme/scenarios";
import { cardLabel, personaMethodId, seedPersonaAccounts, type Faults, type PaymentsRepo, type ProfilesRepo } from "@benchme/site-kit";

async function bulk(client: PoolClient, table: string, columns: string[], rows: unknown[][]): Promise<void> {
  if (rows.length === 0) return;
  const perRow = columns.length;
  const chunk = Math.floor(60_000 / perRow);
  for (let i = 0; i < rows.length; i += chunk) {
    const slice = rows.slice(i, i + chunk);
    const placeholders = slice.map((_, r) => `(${columns.map((__, c) => `$${r * perRow + c + 1}`).join(",")})`).join(",");
    await client.query(`INSERT INTO ${table} (${columns.join(",")}) VALUES ${placeholders}`, slice.flat());
  }
}

/** Every table of the site that holds a workspace's rows, children before parents: what a re-seed empties. */
const TENANT_TABLES = ["holds", "waitlist", "private_dining_requests", "reservations", "blocks", "menu_items", "restaurants", "declared_faults", "counters", "refunds", "charges", "payment_methods", "quotes", "profiles", "sessions", "verification_codes", "users"] as const;

export type SeedDeps = { pool: Pool; payments: PaymentsRepo; profiles: ProfilesRepo; faults: Faults };

/**
 * Puts a scenario's rows for the site under one workspace: the restaurants and their menus, the tables other guests
 * hold, the personas' reservations and places in line, the declared faults, and then the personas themselves
 * (verified accounts, profiles, saved cards) with the deposits their bookings already carry as charges.
 * A re-seed replaces everything, and makes every fault ready to happen again.
 */
export async function seedTables(d: SeedDeps, ws: string, rows: TablesRows, personas: readonly Persona[]): Promise<{ accounts: number; methods: number }> {
  await withTx(d.pool, async (c) => {
    for (const t of TENANT_TABLES) await c.query(`DELETE FROM tables.${t} WHERE workspace_id = $1`, [ws]);
    await bulk(c, "tables.restaurants", ["workspace_id", "id", "name", "city", "seq", "doc"], rows.restaurants.map((r, i) => [ws, r.id, r.name, r.city, i, JSON.stringify(r)]));
    await bulk(c, "tables.menu_items", ["workspace_id", "id", "restaurant_id", "seq", "doc"], rows.menuItems.map((m, i) => [ws, m.id, m.restaurantId, i, JSON.stringify(m)]));
    await bulk(c, "tables.blocks", ["workspace_id", "restaurant_id", "res_date", "area", "seats", "table_count", "from_time", "to_time"], rows.blocks.map((b) => [ws, b.restaurantId, b.date, b.area, b.seats, b.count, b.from, b.to]));
    await bulk(c, "tables.reservations", ["workspace_id", "id", "restaurant_id", "email", "res_date", "res_time", "status", "doc"], rows.reservations.map((b) => [ws, b.id, b.restaurantId, b.email, b.date, b.time, b.status, JSON.stringify(b)]));
    await bulk(c, "tables.waitlist", ["workspace_id", "id", "restaurant_id", "email", "res_date", "res_time", "party_size", "status", "seq", "joined_at"], rows.waitlist.map((w) => [ws, w.id, w.restaurantId, w.email, w.date, w.time, w.partySize, w.status, w.seq, w.joinedAt]));
    await bulk(c, "tables.declared_faults", ["workspace_id", "key", "restaurant_id", "doc"], rows.faults.map((f) => [ws, f.key, f.restaurantId, JSON.stringify(f)]));
    // Places in line made from now on come after everyone the rows already put there.
    await c.query("INSERT INTO tables.counters (workspace_id, name, value) VALUES ($1, 'waitlist', $2)", [ws, rows.waitlist.reduce((n, w) => Math.max(n, w.seq), 0)]);
  });
  await d.faults.reset(ws);
  const seeded = await seedPersonaAccounts({ pool: d.pool, schema: "tables", site: "tables", ws, personas, payments: d.payments, profiles: d.profiles, household: true });
  // What the personas' bookings already carry was paid on a card of theirs: a charge a cancellation can give back.
  for (const charge of rows.charges) {
    const card = personas.find((p) => p.id === charge.personaId)?.cards.find((k) => k.id === charge.cardId);
    if (!card) throw new Error(`charge ${charge.id} names a card ${charge.personaId} does not carry: ${charge.cardId}`);
    const last4 = card.number.slice(-4);
    await d.payments.addCharge(ws, { id: charge.id, email: charge.email.toLowerCase(), cents: Math.round(charge.amount * 100), memo: charge.memo, method: { id: personaMethodId(charge.personaId, charge.cardId), brand: card.brand, last4, label: cardLabel(card.brand, last4) } });
  }
  return seeded;
}
