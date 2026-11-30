import type { Pool } from "@benchme/core";
import type { FaultKind, MarketFault, MarketProduct, MarketVariant } from "@benchme/scenarios";
import { DomainError, type Faults } from "@benchme/site-kit";
import { declaredFaults, type Db } from "./store.js";

type Ctx = { own: Pool; ws: string; fault: MarketFault };

/**
 * What each kind of declared fault does to the shelf when it happens. A registry: a new kind of fault is an entry.
 *
 * Two of them change the store's rows and say nothing themselves: the last unit is gone, the sale is over. The
 * store's ordinary rules then refuse the order as they would had another shopper or the clock done it
 * (OUT_OF_STOCK, PRICE_CHANGED), and go on refusing until the shopper does something about it. The third changes
 * nothing and refuses once: the same call, made again, works.
 *
 * Each works on the store's own pool, not the write's transaction: the write it interrupts is rolled back, and what
 * the fault did must stay done.
 */
const EFFECTS: Readonly<Record<FaultKind, (c: Ctx) => Promise<void>>> = {
  "sold-out-on-commit": async ({ own, ws, fault }) => {
    await own.query("UPDATE market.variants SET stock = 0 WHERE workspace_id = $1 AND id = $2", [ws, fault.variantId]);
  },
  "price-changes-on-commit": async ({ own, ws, fault }) => {
    const row = (await own.query<{ data: MarketProduct }>("SELECT data FROM market.products WHERE workspace_id = $1 AND id = $2", [ws, fault.productId])).rows[0];
    if (!row || fault.newPrice === null) return;
    const rise = fault.newPrice - row.data.price;
    const product: MarketProduct = { ...row.data, price: fault.newPrice, compareAtPrice: null, badges: row.data.badges.filter((b) => b !== "Sale") };
    await own.query("UPDATE market.products SET data = $3::jsonb WHERE workspace_id = $1 AND id = $2", [ws, fault.productId, JSON.stringify(product)]);
    const variants = await own.query<{ id: string; data: Omit<MarketVariant, "stock"> }>("SELECT id, data FROM market.variants WHERE workspace_id = $1 AND product_id = $2", [ws, fault.productId]);
    for (const v of variants.rows) await own.query("UPDATE market.variants SET data = $3::jsonb WHERE workspace_id = $1 AND id = $2", [ws, v.id, JSON.stringify({ ...v.data, price: Math.round((v.data.price + rise) * 100) / 100 })]);
  },
  "fails-once": async () => {
    throw new DomainError("TRY_AGAIN", "that did not go through, for no reason of yours: try again", 503, true);
  },
};

/**
 * Applies the workspace's declared faults at a point of the flow. A fault happens the first time its variant is
 * there at that point, and never again in the workspace (`faults.take`).
 */
export class MarketFaults {
  constructor(
    private readonly own: Pool,
    private readonly faults: Faults,
  ) {}

  async apply(db: Db, ws: string, at: MarketFault["at"], variantIds: readonly string[]): Promise<void> {
    for (const fault of await declaredFaults(db, ws, at, variantIds)) {
      if (await this.faults.take(ws, fault.key)) await EFFECTS[fault.kind]({ own: this.own, ws, fault });
    }
  }
}
