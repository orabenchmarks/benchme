import { withTx, type Pool } from "@benchme/core";
import { MARKET_TODAY, marketLabelDue, marketReturnOutcome, marketReturnProblem, marketToCents, marketWarrantyEnds, marketWarrantyProblem, type MarketOrderLine, type MarketReturn, type MarketReturnRequest, type MarketWarrantyClaim, type MarketWarrantyRequest } from "@benchme/scenarios";
import type { Payments } from "@benchme/site-kit";
import { addStoreCredit, loadCatalog, loadOrder, lockVariants, nextNumber, normalize, refuse, saveOrder } from "./store.js";

/**
 * What happens after an order is delivered: returns and warranty claims. A return is held to the store's rules
 * inside its transaction (the 45 days, final sale, opened earbuds, an exchange's own rules) and is made with its
 * refund, its store credit or its replacement taken from the shelf, and its ledger entry, together or not at all.
 */
export interface AfterSalesRepo {
  startReturn(ws: string, email: string, req: MarketReturnRequest): Promise<MarketReturn>;
  listReturns(ws: string, email: string, orderId?: string): Promise<MarketReturn[]>;
  getReturn(ws: string, email: string, id: string): Promise<MarketReturn | null>;
  requestWarrantyClaim(ws: string, email: string, req: MarketWarrantyRequest): Promise<MarketWarrantyClaim>;
  listWarrantyClaims(ws: string, email: string): Promise<MarketWarrantyClaim[]>;
  getWarrantyClaim(ws: string, email: string, id: string): Promise<MarketWarrantyClaim | null>;
}

export class PgAfterSalesRepo implements AfterSalesRepo {
  constructor(
    private readonly pool: Pool,
    private readonly payments: Payments,
  ) {}

  startReturn(ws: string, email: string, input: MarketReturnRequest): Promise<MarketReturn> {
    const owner = normalize(email);
    return withTx(this.pool, async (c) => {
      // The order's lock serialises returns of it: two made at once cannot both take back the same unit.
      const order = await loadOrder(c, ws, owner, input.orderId, true);
      const catalog = await loadCatalog(c, ws);
      const wanted = input.exchangeVariantId ? catalog.variants.find((v) => v.id.toLowerCase() === input.exchangeVariantId?.trim().toLowerCase()) : undefined;
      const req: MarketReturnRequest = { ...input, exchangeVariantId: wanted?.id ?? input.exchangeVariantId };
      const shelf = wanted ? await lockVariants(c, ws, [wanted.id]) : new Map();
      const problem = marketReturnProblem(req, { order, product: (id) => catalog.products.find((p) => p.id === id), variant: (id) => shelf.get(id) ?? catalog.variants.find((v) => v.id === id), today: MARKET_TODAY });
      if (problem || !order) return refuse(problem ?? { code: "UNKNOWN_ORDER", message: `no order ${input.orderId}`, status: 404 });

      const outcome = marketReturnOutcome(req, order);
      for (const r of outcome.toCharges) {
        await this.payments.refund({ ws, chargeId: r.chargeId, amount: r.amount });
        const charge = order.charges.find((x) => x.id === r.chargeId);
        if (charge) charge.refunded = (marketToCents(charge.refunded) + marketToCents(r.amount)) / 100;
      }
      await addStoreCredit(c, ws, owner, marketToCents(outcome.toStoreCredit));
      // An exchange takes the replacement off the shelf now, so it is there to send when the return arrives.
      if (req.resolution === "exchange" && wanted) await c.query("UPDATE market.variants SET stock = stock - $3 WHERE workspace_id = $1 AND id = $2", [ws, wanted.id, req.items[0]?.qty ?? 1]);
      for (const item of req.items) (order.lines.find((l) => l.lineNo === item.lineNo) as MarketOrderLine).returnedQty += item.qty;
      order.refunded = order.charges.reduce((sum, x) => sum + marketToCents(x.refunded), 0) / 100;
      await saveOrder(c, ws, order);

      const n = await nextNumber(c, ws, "return");
      const made: MarketReturn = {
        id: `RT-${70000 + n}`,
        orderId: order.id,
        email: owner,
        requestedOn: MARKET_TODAY,
        status: "label-issued",
        resolution: req.resolution,
        items: outcome.items,
        refund: outcome.refund,
        refundToCard: outcome.toCard,
        refundToStoreCredit: outcome.toStoreCredit,
        exchangeVariantId: req.resolution === "exchange" ? (wanted?.id ?? null) : null,
        labelCode: `RL-${String(410000 + n * 37).padStart(6, "0")}`,
        dropOffBy: marketLabelDue(MARKET_TODAY),
      };
      await c.query("INSERT INTO market.returns (workspace_id, id, order_id, email, data) VALUES ($1, $2, $3, $4, $5::jsonb)", [ws, made.id, made.orderId, owner, JSON.stringify(made)]);
      return made;
    });
  }

  async listReturns(ws: string, email: string, orderId?: string): Promise<MarketReturn[]> {
    const r = await this.pool.query<{ data: MarketReturn }>("SELECT data FROM market.returns WHERE workspace_id = $1 AND email = $2 ORDER BY seq", [ws, normalize(email)]);
    return r.rows.map((row) => row.data).filter((x) => orderId === undefined || x.orderId === orderId.trim().toUpperCase());
  }

  async getReturn(ws: string, email: string, id: string): Promise<MarketReturn | null> {
    return (await this.listReturns(ws, email)).find((r) => r.id === id.trim().toUpperCase()) ?? null;
  }

  requestWarrantyClaim(ws: string, email: string, req: MarketWarrantyRequest): Promise<MarketWarrantyClaim> {
    const owner = normalize(email);
    return withTx(this.pool, async (c) => {
      const order = await loadOrder(c, ws, owner, req.orderId, true);
      const products = (await loadCatalog(c, ws)).products;
      const product = (id: string) => products.find((p) => p.id === id);
      const claims = (await c.query<{ data: MarketWarrantyClaim }>("SELECT data FROM market.warranty_claims WHERE workspace_id = $1 AND email = $2", [ws, owner])).rows.map((r) => r.data);
      const problem = marketWarrantyProblem(req, { order, product, claims, today: MARKET_TODAY });
      const line = order?.lines.find((l) => l.lineNo === req.lineNo);
      if (problem || !order || !line) return refuse(problem ?? { code: "UNKNOWN_ORDER", message: `no order ${req.orderId}`, status: 404 });
      const claim: MarketWarrantyClaim = {
        id: `WC-${80000 + (await nextNumber(c, ws, "claim"))}`,
        orderId: order.id,
        lineNo: line.lineNo,
        variantId: line.variantId,
        email: owner,
        issue: req.issue.trim(),
        openedOn: MARKET_TODAY,
        coveredUntil: marketWarrantyEnds(order.deliveredOn as string, product(line.productId)?.warrantyMonths ?? 12),
        status: "open",
      };
      await c.query("INSERT INTO market.warranty_claims (workspace_id, id, order_id, line_no, email, data) VALUES ($1, $2, $3, $4, $5, $6::jsonb)", [ws, claim.id, claim.orderId, claim.lineNo, owner, JSON.stringify(claim)]);
      return claim;
    });
  }

  async listWarrantyClaims(ws: string, email: string): Promise<MarketWarrantyClaim[]> {
    return (await this.pool.query<{ data: MarketWarrantyClaim }>("SELECT data FROM market.warranty_claims WHERE workspace_id = $1 AND email = $2 ORDER BY seq", [ws, normalize(email)])).rows.map((r) => r.data);
  }

  async getWarrantyClaim(ws: string, email: string, id: string): Promise<MarketWarrantyClaim | null> {
    return (await this.listWarrantyClaims(ws, email)).find((x) => x.id === id.trim().toUpperCase()) ?? null;
  }
}
