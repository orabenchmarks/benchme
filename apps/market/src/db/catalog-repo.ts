import type { Pool } from "@benchme/core";
import { marketAvailability, marketProductView, marketSearch, type MarketAvailability, type MarketCollection, type MarketPolicy, type MarketProduct, type MarketProductSummary, type MarketProductView, type MarketReview, type MarketSearchQuery, type MarketStore, type MarketVariant } from "@benchme/scenarios";
import { loadCatalog, loadVariants } from "./store.js";

export type VariantView = MarketVariant & { availability: MarketAvailability };
/** A review as a page shows it: without the corpus's tag of what it complains about. */
export type ReviewView = Omit<MarketReview, "flaw">;
export type ReviewsView = { productId: string; name: string; rating: number; reviewCount: number; ratingCounts: { stars: number; count: number }[]; reviews: ReviewView[] };
export type PolicySummary = Pick<MarketPolicy, "topic" | "title" | "summary">;
export type StoreView = MarketStore & { collections: MarketCollection[] };
export type Shelf = { products: MarketProduct[]; variants: VariantView[] };

/**
 * The catalogue and the store's help pages: what anyone may read, signed in or not. The search and a product's page
 * are the scenario's own functions over the workspace's rows, so what the site answers is what a journey's key was
 * derived with.
 */
export interface CatalogRepo {
  store(ws: string): Promise<StoreView | null>;
  searchProducts(ws: string, query: MarketSearchQuery): Promise<MarketProductSummary[]>;
  /** A product by its id or its slug, with its variants, what fits it and what it fits. */
  getProduct(ws: string, idOrSlug: string): Promise<MarketProductView | null>;
  listVariants(ws: string, productId?: string): Promise<VariantView[]>;
  getVariant(ws: string, id: string): Promise<VariantView | null>;
  /** A product's rating and the reviews its page shows, newest first; null for no such product. */
  listReviews(ws: string, idOrSlug: string): Promise<ReviewsView | null>;
  /**
   * The whole shelf, as the rules read it: every product and every variant with what it has on hand. For a page that
   * shows many products at once (the cards of a list, a basket's lines, what goes with what): nothing is recorded,
   * as for a search. One product opened is `getProduct`.
   */
  shelf(ws: string): Promise<Shelf>;
  listPolicies(ws: string): Promise<PolicySummary[]>;
  getPolicy(ws: string, topic: string): Promise<MarketPolicy | null>;
}

const key = (idOrSlug: string) => idOrSlug.trim().toLowerCase();

export class PgCatalogRepo implements CatalogRepo {
  constructor(private readonly pool: Pool) {}

  async store(ws: string): Promise<StoreView | null> {
    return (await this.pool.query<{ data: StoreView }>("SELECT data FROM market.policies WHERE workspace_id = $1 AND topic = '_store'", [ws])).rows[0]?.data ?? null;
  }

  async searchProducts(ws: string, query: MarketSearchQuery): Promise<MarketProductSummary[]> {
    return marketSearch(await loadCatalog(this.pool, ws), query);
  }

  async getProduct(ws: string, idOrSlug: string): Promise<MarketProductView | null> {
    const catalog = await loadCatalog(this.pool, ws);
    const product = catalog.products.find((p) => p.id.toLowerCase() === key(idOrSlug) || p.slug === key(idOrSlug));
    return product ? marketProductView(catalog, product) : null;
  }

  async listVariants(ws: string, productId?: string): Promise<VariantView[]> {
    const variants = await loadVariants(this.pool, ws);
    return variants.filter((v) => productId === undefined || v.productId.toLowerCase() === key(productId)).map((v) => ({ ...v, availability: marketAvailability(v) }));
  }

  async getVariant(ws: string, id: string): Promise<VariantView | null> {
    return (await this.listVariants(ws)).find((v) => v.id.toLowerCase() === key(id)) ?? null;
  }

  async listReviews(ws: string, idOrSlug: string): Promise<ReviewsView | null> {
    const product = await this.getProduct(ws, idOrSlug);
    if (!product) return null;
    const r = await this.pool.query<{ data: ReviewView }>("SELECT data FROM market.reviews WHERE workspace_id = $1 AND product_id = $2 ORDER BY position", [ws, product.id]);
    return { productId: product.id, name: product.name, rating: product.rating, reviewCount: product.reviewCount, ratingCounts: product.ratingCounts.map((count, i) => ({ stars: i + 1, count })), reviews: r.rows.map((row) => row.data) };
  }

  async shelf(ws: string): Promise<Shelf> {
    const catalog = await loadCatalog(this.pool, ws);
    return { products: catalog.products, variants: catalog.variants.map((v) => ({ ...v, availability: marketAvailability(v) })) };
  }

  async listPolicies(ws: string): Promise<PolicySummary[]> {
    const r = await this.pool.query<{ data: MarketPolicy }>("SELECT data FROM market.policies WHERE workspace_id = $1 AND topic <> '_store' ORDER BY position", [ws]);
    return r.rows.map(({ data }) => ({ topic: data.topic, title: data.title, summary: data.summary }));
  }

  async getPolicy(ws: string, topic: string): Promise<MarketPolicy | null> {
    const wanted = key(topic);
    if (wanted.startsWith("_")) return null;
    return (await this.pool.query<{ data: MarketPolicy }>("SELECT data FROM market.policies WHERE workspace_id = $1 AND topic = $2", [ws, wanted])).rows[0]?.data ?? null;
  }
}
