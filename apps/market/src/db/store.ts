import type { Pool, PoolClient } from "@benchme/core";
import { marketFromCents, type MarketAddress, type MarketCatalog, type MarketFault, type MarketOrder, type MarketProblem, type MarketProduct, type MarketPromo, type MarketVariant } from "@benchme/scenarios";
import { DomainError } from "@benchme/site-kit";

/** Whatever runs a query: the pool, or a client inside a transaction. */
export type Db = Pick<Pool, "query"> | Pick<PoolClient, "query">;

/** A rule's refusal, thrown as the site answers one. */
export function refuse(problem: MarketProblem): never {
  throw new DomainError(problem.code, problem.message, problem.status);
}
export const notFound = (code: string, message: string): never => refuse({ code, message, status: 404 });

export const normalize = (email: string): string => email.trim().toLowerCase();

type VariantRow = { stock: number; data: Omit<MarketVariant, "stock"> };
const toVariant = (r: VariantRow): MarketVariant => ({ ...r.data, stock: r.stock });

export async function loadProducts(db: Db, ws: string): Promise<MarketProduct[]> {
  return (await db.query<{ data: MarketProduct }>("SELECT data FROM market.products WHERE workspace_id = $1 ORDER BY position", [ws])).rows.map((r) => r.data);
}
export async function loadVariants(db: Db, ws: string): Promise<MarketVariant[]> {
  return (await db.query<VariantRow>("SELECT stock, data FROM market.variants WHERE workspace_id = $1 ORDER BY position", [ws])).rows.map(toVariant);
}
/** The whole catalogue of a workspace, as the rules read it: about seventy products and their variants. */
export async function loadCatalog(db: Db, ws: string): Promise<MarketCatalog & { products: MarketProduct[]; variants: MarketVariant[] }> {
  // One query at a time: inside a write they share the transaction's connection, which runs one at a time.
  const products = await loadProducts(db, ws);
  return { products, variants: await loadVariants(db, ws) };
}

/** The variants named, locked for the length of the transaction, in id order so two writers never wait on each other. */
export async function lockVariants(c: Db, ws: string, ids: readonly string[]): Promise<Map<string, MarketVariant>> {
  const r = await c.query<VariantRow>("SELECT stock, data FROM market.variants WHERE workspace_id = $1 AND id = ANY($2::text[]) ORDER BY id FOR UPDATE", [ws, [...new Set(ids)].sort()]);
  return new Map(r.rows.map((row) => [row.data.id, toVariant(row)]));
}

export async function loadPromo(db: Db, ws: string, code: string | null): Promise<MarketPromo | undefined> {
  if (!code) return undefined;
  return (await db.query<{ data: MarketPromo }>("SELECT data FROM market.promos WHERE workspace_id = $1 AND code = $2", [ws, code.trim().toUpperCase()])).rows[0]?.data;
}

export type Basket = { items: { variantId: string; qty: number }[]; promoCode: string | null };
export async function loadBasket(db: Db, ws: string, email: string): Promise<Basket> {
  const items = await db.query<{ variant_id: string; qty: number }>("SELECT variant_id, qty FROM market.basket_items WHERE workspace_id = $1 AND email = $2 ORDER BY seq", [ws, email]);
  const basket = await db.query<{ promo_code: string | null }>("SELECT promo_code FROM market.baskets WHERE workspace_id = $1 AND email = $2", [ws, email]);
  return { items: items.rows.map((r) => ({ variantId: r.variant_id, qty: r.qty })), promoCode: basket.rows[0]?.promo_code ?? null };
}

type AddressRow = { data: Omit<MarketAddress, "isDefault">; is_default: boolean };
const toAddress = (r: AddressRow): MarketAddress => ({ ...r.data, isDefault: r.is_default });
/** An account's saved addresses, the default first, then in the order they were saved. */
export async function loadAddresses(db: Db, ws: string, email: string): Promise<MarketAddress[]> {
  return (await db.query<AddressRow>("SELECT data, is_default FROM market.addresses WHERE workspace_id = $1 AND email = $2 ORDER BY is_default DESC, seq", [ws, email])).rows.map(toAddress);
}
/** One of the account's own addresses: another account's reads as none. */
export async function loadAddress(db: Db, ws: string, email: string, id: string): Promise<MarketAddress | null> {
  const r = await db.query<AddressRow>("SELECT data, is_default FROM market.addresses WHERE workspace_id = $1 AND email = $2 AND id = $3", [ws, email, id]);
  return r.rows[0] ? toAddress(r.rows[0]) : null;
}

/** An account's orders, newest first. */
export async function loadOrders(db: Db, ws: string, email: string): Promise<MarketOrder[]> {
  return (await db.query<{ data: MarketOrder }>("SELECT data FROM market.orders WHERE workspace_id = $1 AND email = $2 ORDER BY placed_on DESC, seq DESC", [ws, email])).rows.map((r) => r.data);
}
/** One of the account's own orders, locked when it is about to be changed. */
export async function loadOrder(db: Db, ws: string, email: string, id: string, lock = false): Promise<MarketOrder | null> {
  const r = await db.query<{ data: MarketOrder }>(`SELECT data FROM market.orders WHERE workspace_id = $1 AND email = $2 AND id = $3${lock ? " FOR UPDATE" : ""}`, [ws, email, id.trim().toUpperCase()]);
  return r.rows[0]?.data ?? null;
}
export async function saveOrder(db: Db, ws: string, order: MarketOrder): Promise<void> {
  await db.query("UPDATE market.orders SET status = $3, data = $4::jsonb WHERE workspace_id = $1 AND id = $2", [ws, order.id, order.status, JSON.stringify(order)]);
}

/** How many of an account's orders count as orders placed: all but the cancelled. */
export const placedOrders = (orders: readonly MarketOrder[]): number => orders.filter((o) => o.status !== "cancelled").length;
/** The units of a product an account holds in orders that were not cancelled, less what it sent back: what a per-customer limit counts. */
export const ownedUnits = (orders: readonly MarketOrder[], productId: string): number =>
  orders.filter((o) => o.status !== "cancelled").reduce((sum, o) => sum + o.lines.filter((l) => l.productId === productId).reduce((n, l) => n + l.qty - l.returnedQty, 0), 0);

export async function storeCredit(db: Db, ws: string, email: string, lock = false): Promise<number> {
  const r = await db.query<{ balance_cents: number }>(`SELECT balance_cents FROM market.store_credit WHERE workspace_id = $1 AND email = $2${lock ? " FOR UPDATE" : ""}`, [ws, email]);
  return marketFromCents(r.rows[0]?.balance_cents ?? 0);
}
/** Adds to (or, with a negative amount, takes from) an account's store credit. The table's CHECK refuses a balance under zero. */
export async function addStoreCredit(db: Db, ws: string, email: string, cents: number): Promise<void> {
  if (cents === 0) return;
  // Taking is an update of the row that is there: an insert of a negative balance is refused before any conflict is seen.
  if (cents < 0) {
    await db.query("UPDATE market.store_credit SET balance_cents = balance_cents + $3 WHERE workspace_id = $1 AND email = $2", [ws, email, cents]);
    return;
  }
  await db.query(
    `INSERT INTO market.store_credit (workspace_id, email, balance_cents) VALUES ($1, $2, $3)
     ON CONFLICT (workspace_id, email) DO UPDATE SET balance_cents = market.store_credit.balance_cents + EXCLUDED.balance_cents`,
    [ws, email, cents],
  );
}

/** The next number of a series (orders, returns, claims) in a workspace. Taken inside the write, so a refused write gives it back. */
export async function nextNumber(c: Db, ws: string, name: string): Promise<number> {
  const r = await c.query<{ value: number }>(
    `INSERT INTO market.counters (workspace_id, name, value) VALUES ($1, $2, 1)
     ON CONFLICT (workspace_id, name) DO UPDATE SET value = market.counters.value + 1 RETURNING value`,
    [ws, name],
  );
  return r.rows[0]?.value ?? 0;
}

/** The workspace's declared faults that are about any of these variants, at one point of the flow. */
export async function declaredFaults(db: Db, ws: string, at: MarketFault["at"], variantIds: readonly string[]): Promise<MarketFault[]> {
  const r = await db.query<{ data: MarketFault }>("SELECT data FROM market.declared_faults WHERE workspace_id = $1 AND variant_id = ANY($2::text[]) ORDER BY key", [ws, [...variantIds]]);
  return r.rows.map((row) => row.data).filter((f) => f.at === at);
}

/** What most of the store's rules start from: the catalogue, the account's basket and its orders. Read in turn, on one connection. */
export async function loadShopper(db: Db, ws: string, email: string) {
  const catalog = await loadCatalog(db, ws);
  const basket = await loadBasket(db, ws, email);
  return { catalog, basket, orders: await loadOrders(db, ws, email) };
}
