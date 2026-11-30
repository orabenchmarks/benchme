import { withTx, type Pool } from "@benchme/core";
import { cardLabel, ticketsUnitPrice, type Persona, type TicketsOrder, type TicketsRows, type TicketsShowing } from "@benchme/scenarios";
import { personaMethodId, type Faults, type PaymentsRepo } from "@benchme/site-kit";
import { cents } from "./sales-store.js";

type Query = { query: (sql: string, params: unknown[]) => Promise<unknown> };

async function bulk(client: Query, table: string, columns: string[], rows: unknown[][], casts: Record<string, string> = {}): Promise<void> {
  if (rows.length === 0) return;
  const perRow = columns.length;
  const chunk = Math.floor(30_000 / perRow);
  for (let i = 0; i < rows.length; i += chunk) {
    const slice = rows.slice(i, i + chunk);
    const placeholders = slice.map((_, r) => `(${columns.map((col, c) => `$${r * perRow + c + 1}${casts[col] ?? ""}`).join(",")})`).join(",");
    await client.query(`INSERT INTO ${table} (${columns.join(",")}) VALUES ${placeholders}`, slice.flat());
  }
}

/** Everything a workspace's activity or an earlier seed left: a re-seed replaces it all. Showings take their holds and orders with them. */
const TABLES = ["fault_sales", "declared_faults", "showings", "events", "venues", "extras", "help_topics", "memberships", "counters", "refunds", "charges", "payment_methods", "profiles", "sessions", "verification_codes", "users"];

const json = (value: unknown) => JSON.stringify(value);
const seededChargeId = (order: TicketsOrder) => `ch_seed_${order.id.replace(/[^A-Za-z0-9]/g, "").toLowerCase()}`;

/** The cheapest adult ticket on general sale at a showing, band counted: what a list sorted by price sorts by. */
function adultFrom(rows: TicketsRows, showing: TicketsShowing): number {
  const screen = rows.venues.find((v) => v.id === showing.venueId)?.screens.find((s) => s.id === showing.screenId);
  const tiers = (screen?.tiers ?? []).filter((t) => !t.onRequest).map((t) => t.code);
  return Math.min(...tiers.map((tier) => ticketsUnitPrice(showing, tier, "adult")));
}

export type SeedInput = { pool: Pool; ws: string; rows: TicketsRows; personas: readonly Persona[]; payments: PaymentsRepo; faults: Faults };

/**
 * Materialises a scenario's Orrowen rows under one workspace. The site's own rows go in one transaction; a re-seed
 * replaces them, and makes every declared fault ready to happen again. The personas' accounts and saved cards are
 * the composition root's to add after this (`seedPersonaAccounts`); the charges their seeded orders were paid with
 * are added here, each on the card the order names, so a refund of a seeded order has a charge to go back to.
 */
export async function seedTickets(d: SeedInput): Promise<void> {
  const { ws, rows } = d;
  await d.faults.reset(ws);
  await withTx(d.pool, async (c) => {
    for (const t of TABLES) await c.query(`DELETE FROM tickets.${t} WHERE workspace_id = $1`, [ws]);
    await bulk(c, "tickets.venues", ["workspace_id", "id", "seq", "kind", "city", "doc"], rows.venues.map((v, i) => [ws, v.id, i, v.kind, v.city, json(v)]), { doc: "::jsonb" });
    await bulk(c, "tickets.events", ["workspace_id", "id", "seq", "kind", "doc"], rows.events.map((e, i) => [ws, e.id, i, e.kind, json(e)]), { doc: "::jsonb" });
    await bulk(
      c,
      "tickets.showings",
      ["workspace_id", "id", "event_id", "venue_id", "city", "show_date", "start_time", "format", "access", "status", "adult_from_cents", "doc"],
      rows.showings.map((s) => [ws, s.id, s.eventId, s.venueId, s.city, s.date, s.time, s.format, s.access, s.status, cents(adultFrom(rows, s)), json(s)]),
      { doc: "::jsonb" },
    );
    await bulk(c, "tickets.extras", ["workspace_id", "code", "seq", "doc"], rows.extras.map((e, i) => [ws, e.code, i, json(e)]), { doc: "::jsonb" });
    await bulk(c, "tickets.help_topics", ["workspace_id", "slug", "seq", "doc"], rows.help.map((h, i) => [ws, h.slug, i, json(h)]), { doc: "::jsonb" });
    await bulk(c, "tickets.memberships", ["workspace_id", "email", "joined_on"], rows.memberships.map((m) => [ws, m.email.toLowerCase(), m.joinedOn]));
    await bulk(c, "tickets.declared_faults", ["workspace_id", "key", "showing_id", "doc"], rows.faults.map((f) => [ws, f.key, f.showingId, json(f)]), { doc: "::jsonb" });

    const o = rows.orders;
    await bulk(
      c,
      "tickets.orders",
      ["workspace_id", "id", "email", "showing_id", "status", "fare", "member", "tickets_total_cents", "flex_total_cents", "booking_fee_cents", "extras_total_cents", "total_cents", "paid_cents", "refund_cents", "refund_reason", "refunded_on", "placed_at"],
      o.map((x) => [ws, x.id, x.email.toLowerCase(), x.showingId, x.status, x.fare, x.member, cents(x.ticketsTotal), cents(x.flexTotal), cents(x.bookingFee), cents(x.extrasTotal), cents(x.total), cents(x.paid), x.refund ? cents(x.refund.amount) : null, x.refund?.reason ?? null, x.refund?.on ?? null, x.placedAt]),
    );
    await bulk(
      c,
      "tickets.order_tickets",
      ["workspace_id", "order_id", "showing_id", "line", "seat", "area", "tier", "ticket_type", "price_cents", "live"],
      o.flatMap((x) => x.tickets.map((t, line) => [ws, x.id, x.showingId, line, t.seat, t.area, t.tier, t.type, cents(t.price), x.status === "confirmed"])),
    );
    await bulk(c, "tickets.order_extras", ["workspace_id", "order_id", "code", "name", "quantity", "unit_cents", "total_cents"], o.flatMap((x) => x.extras.map((e) => [ws, x.id, e.code, e.name, e.quantity, cents(e.unitPrice), cents(e.total)])));
    await bulk(c, "tickets.order_payments", ["workspace_id", "order_id", "charge_id", "kind", "amount_cents"], o.map((x) => [ws, x.id, seededChargeId(x), "purchase", cents(x.paid)]));
    await bulk(
      c,
      "tickets.exchanges",
      ["workspace_id", "order_id", "from_showing_id", "to_showing_id", "fee_cents", "difference_cents", "free", "made_on"],
      o.flatMap((x) => x.exchanges.map((e) => [ws, x.id, e.fromShowingId, e.toShowingId, cents(e.fee), cents(e.difference), e.free, e.on])),
    );
  });

  const byId = new Map(d.personas.map((p) => [p.id, p]));
  for (const order of rows.orders) {
    const card = byId.get(order.personaId)?.cards.find((x) => x.id === order.paidWith);
    if (!card) throw new Error(`order ${order.id} was paid with a card ${order.personaId} does not carry: ${order.paidWith}`);
    const last4 = card.number.slice(-4);
    await d.payments.addCharge(ws, { id: seededChargeId(order), email: order.email.toLowerCase(), cents: cents(order.paid), memo: `Orrowen order ${order.id}`, method: { id: personaMethodId(order.personaId, card.id), brand: card.brand, last4, label: cardLabel(card.brand, card.number) } });
    if (order.refund) await d.payments.addRefund(ws, { id: seededChargeId(order).replace(/^ch_/, "rf_"), chargeId: seededChargeId(order), cents: cents(order.refund.amount) });
  }
}
