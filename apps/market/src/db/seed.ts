import { withTx, type Pool } from "@benchme/core";
import type { MarketRows, Persona } from "@benchme/scenarios";
import { marketToCents } from "@benchme/scenarios";
import type { PaymentsRepo } from "@benchme/site-kit";

type Client = { query: (sql: string, params: unknown[]) => Promise<unknown> };

async function bulk(client: Client, table: string, columns: string[], rows: unknown[][]) {
  if (rows.length === 0) return;
  const perRow = columns.length;
  const chunk = Math.floor(60_000 / perRow);
  for (let i = 0; i < rows.length; i += chunk) {
    const slice = rows.slice(i, i + chunk);
    const placeholders = slice.map((_, r) => `(${columns.map((__, c) => `$${r * perRow + c + 1}`).join(",")})`).join(",");
    await client.query(`INSERT INTO ${table} (${columns.join(",")}) VALUES ${placeholders}`, slice.flat());
  }
}

/** Every table a seed replaces: the store's own, and the kit's that hold what happened in the workspace. */
const TABLES = ["warranty_claims", "returns", "orders", "basket_items", "baskets", "store_credit", "gift_cards", "addresses", "declared_faults", "policies", "promos", "reviews", "variants", "products", "counters", "refunds", "charges", "payment_methods", "quotes", "faults_taken", "profiles", "sessions", "verification_codes", "users"];
const json = (value: unknown) => JSON.stringify(value);

/**
 * Materialises the store's rows under one workspace, atomically. A re-seed replaces everything, the personas'
 * accounts and saved cards included (`seedPersonaAccounts` puts those back), and every fault is ready to happen again.
 */
export async function seedMarket(pool: Pool, ws: string, m: MarketRows): Promise<void> {
  await withTx(pool, async (c) => {
    for (const t of TABLES) await c.query(`DELETE FROM market.${t} WHERE workspace_id = $1`, [ws]);
    await bulk(c, "market.products", ["workspace_id", "id", "position", "data"], m.products.map((p, i) => [ws, p.id, i, json(p)]));
    await bulk(c, "market.variants", ["workspace_id", "id", "product_id", "position", "stock", "data"], m.variants.map(({ stock, ...v }, i) => [ws, v.id, v.productId, i, stock, json(v)]));
    // A review's tag of what it complains about is the corpus's, and is left out of what the site keeps.
    await bulk(c, "market.reviews", ["workspace_id", "id", "product_id", "position", "data"], m.reviews.map(({ flaw: _flaw, ...r }, i) => [ws, r.id, r.productId, i, json(r)]));
    await bulk(c, "market.promos", ["workspace_id", "code", "data"], m.promos.map((p) => [ws, p.code, json(p)]));
    await bulk(c, "market.policies", ["workspace_id", "topic", "position", "data"], [[ws, "_store", -1, json({ ...m.store, collections: m.collections })], ...m.policies.map((p, i) => [ws, p.topic, i, json(p)])]);
    await bulk(c, "market.declared_faults", ["workspace_id", "key", "variant_id", "data"], m.faults.map((f) => [ws, f.key, f.variantId, json(f)]));
    await bulk(c, "market.addresses", ["workspace_id", "id", "email", "is_default", "data"], m.addresses.map(({ isDefault, ...a }) => [ws, a.id, a.email, isDefault, json(a)]));
    await bulk(c, "market.gift_cards", ["workspace_id", "code", "owner_email", "initial_cents", "balance_cents"], m.giftCards.map((g) => [ws, g.code, g.ownerEmail, marketToCents(g.initialBalance), marketToCents(g.balance)]));
    await bulk(c, "market.store_credit", ["workspace_id", "email", "balance_cents"], m.storeCredits.map((s) => [ws, s.email, marketToCents(s.balance)]));
    await bulk(c, "market.basket_items", ["workspace_id", "email", "variant_id", "qty"], m.baskets.map((b) => [ws, b.email, b.variantId, b.qty]));
    await bulk(c, "market.orders", ["workspace_id", "id", "email", "status", "placed_on", "data"], m.orders.map((o) => [ws, o.id, o.email, o.status, o.placedOn, json(o)]));
    await bulk(c, "market.returns", ["workspace_id", "id", "order_id", "email", "data"], m.returns.map((r) => [ws, r.id, r.orderId, r.email, json(r)]));
  });
}

/**
 * The charges the seeded orders were paid with, on the cards the personas' accounts hold, so an order from before
 * the journeys can be refunded to its card like any other. Run after the personas' accounts are seeded.
 */
export async function seedOrderCharges(payments: PaymentsRepo, ws: string, m: MarketRows, personas: readonly Persona[]): Promise<number> {
  let made = 0;
  for (const order of m.orders) {
    for (const charge of order.charges) {
      const method = (await payments.listMethods(ws, order.email)).find((x) => x.id === order.paymentMethodId);
      const persona = personas.find((p) => p.email.toLowerCase() === order.email);
      if (!method || !persona) throw new Error(`order ${order.id} was paid with ${order.paymentMethodId}, which ${order.email} does not hold`);
      await payments.addCharge(ws, { id: charge.id, email: order.email, cents: marketToCents(charge.amount), memo: `order ${order.id}`, method: { id: method.id, brand: method.brand, last4: method.last4, label: method.label } });
      made++;
    }
  }
  return made;
}
