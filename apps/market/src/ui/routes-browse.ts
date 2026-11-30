import { MARKET_MAX_QTY, type MarketCategory, type MarketProductSummary } from "@benchme/scenarios";
import { PAGE_SIZE, pageOf, type PageCtx } from "@benchme/site-ui";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { helpIndexPage, helpTopicPage, notFoundPage, ownPage } from "./pages/help.js";
import { homePage } from "./pages/home.js";
import { listingPage, listingQuery, meetsRating, toSearchQuery } from "./pages/listing.js";
import { REVIEWS_PER_PAGE, defaultVariant, productPage } from "./pages/product.js";
import { KIND, one, queryOf, whole, type Ui } from "./site.js";

/** How many products the home page's rows hold. */
const HOME_ROW = 8;

/** A product's page, as the address asks for it; `said` is what the last thing asked of it came to. Null when there is no such product. */
export async function productView(ui: Ui, req: FastifyRequest, ctx: PageCtx, slug: string, said: { variant?: string | undefined; qty?: number | undefined; error?: string | undefined; code?: string | undefined; welcomeBack?: boolean } = {}): Promise<{ title: string; description: string; main: string } | null> {
  const { catalog } = ui.d;
  const ws = req.workspaceId;
  const product = await catalog.getProduct(ws, slug);
  if (!product) return null;
  const [reviews, shelf, store] = [await catalog.listReviews(ws, product.id), await catalog.shelf(ws), await catalog.store(ws)];
  const asked = (said.variant ?? one(queryOf(req).variant))?.toLowerCase();
  const chosen = product.variants.find((v) => v.id.toLowerCase() === asked) ?? defaultVariant(product);
  const qty = Math.min(MARKET_MAX_QTY, Math.max(1, said.qty ?? whole(queryOf(req).qty) ?? 1));
  const all = reviews ?? { productId: product.id, name: product.name, rating: product.rating, reviewCount: product.reviewCount, ratingCounts: [], reviews: [] };
  const main = productPage(ctx, { product, chosen, qty, reviews: all, slice: pageOf(all.reviews, one(queryOf(req).reviews), REVIEWS_PER_PAGE), shelf, error: said.error, errorCode: said.code, welcomeBack: said.welcomeBack }, store?.collections.find((c) => c.slug === product.category)?.hero);
  return { title: product.name, description: product.summary, main };
}

/** The pages anyone can read: home, a collection, the search, a product, the help centre; and the store's 404. */
export function registerBrowsePages(app: FastifyInstance, ui: Ui): void {
  const { catalog } = ui.d;
  const missing = async (req: FastifyRequest, reply: FastifyReply, ctx: PageCtx, what?: string) => ui.send(req, reply, { ctx, title: "Not found", kind: KIND.help, main: notFoundPage(ctx, what), status: 404 });

  app.get("/", async (req, reply) => {
    const ctx = await ui.ctx(req);
    const ws = req.workspaceId;
    const [store, shelf, all] = [await catalog.store(ws), await catalog.shelf(ws), await catalog.searchProducts(ws, {})];
    if (!store) return missing(req, reply, ctx, "The shop");
    const loved = (p: MarketProductSummary) => p.badges.includes("Bestseller");
    // A row shows each photograph once where it can: several products share one, and a row of the same picture reads as a mistake.
    const seen = new Set<string>();
    const row = (candidates: readonly MarketProductSummary[], size: number): MarketProductSummary[] => {
      const fresh = candidates.filter((p) => !seen.has(p.image) && seen.add(p.image));
      return [...fresh, ...candidates.filter((p) => !fresh.includes(p))].slice(0, size);
    };
    const bestsellers = row([...all.filter(loved), ...[...all].filter((p) => !loved(p) && p.category !== "accessories" && p.category !== "bundles" && !p.finalSale).sort((a, b) => b.reviewCount - a.reviewCount)], HOME_ROW);
    const onSale = row(all.filter((p) => p.onSale && !p.finalSale && !bestsellers.includes(p)), 4);
    const quotes = [];
    for (const product of bestsellers.slice(0, 3)) {
      const found = await catalog.listReviews(ws, product.id);
      const review = found?.reviews.find((r) => r.rating === 5 && r.verified) ?? found?.reviews[0];
      if (review) quotes.push({ product, review });
    }
    const flagship = shelf.products.find((p) => p.tags.includes("flagship") && p.category === "headphones") ?? shelf.products[0] ?? null;
    return ui.send(req, reply, { ctx, title: "Headphones, earbuds and speakers, tuned by ear", kind: KIND.home, main: homePage(ctx, { store, shelf, all, bestsellers, onSale, flagship, quotes, subscribed: one(queryOf(req).subscribed) === "1" }) });
  });

  app.get<{ Params: { slug: string } }>("/collections/:slug", async (req, reply) => {
    const ctx = await ui.ctx(req);
    const ws = req.workspaceId;
    const store = await catalog.store(ws);
    const slug = req.params.slug.toLowerCase();
    const collection = store?.collections.find((c) => c.slug === slug) ?? null;
    if (!collection && slug !== "all") return missing(req, reply, ctx, "That collection");
    const q = listingQuery(queryOf(req), collection?.slug as MarketCategory | undefined);
    const [shelf, base, found] = [await catalog.shelf(ws), await catalog.searchProducts(ws, { category: collection?.slug }), await catalog.searchProducts(ws, toSearchQuery(q))];
    const main = listingPage(ctx, { path: `/collections/${slug}`, collection, mode: "collection", q, slice: pageOf(found.filter(meetsRating(q)), one(queryOf(req).page), PAGE_SIZE), base, shelf, fitsName: q.fits ? shelf.products.find((p) => p.id === q.fits)?.name : undefined });
    return ui.send(req, reply, { ctx, title: collection?.name ?? (q.onSale ? "On sale" : "Everything we make"), description: collection?.blurb ?? "", kind: KIND.collection, main });
  });

  app.get("/search", async (req, reply) => {
    const ctx = await ui.ctx(req);
    const ws = req.workspaceId;
    const q = listingQuery(queryOf(req));
    const [shelf, base, found] = [await catalog.shelf(ws), await catalog.searchProducts(ws, { query: q.query }), await catalog.searchProducts(ws, toSearchQuery(q))];
    const main = listingPage(ctx, { path: "/search", collection: null, mode: "search", q, slice: pageOf(found.filter(meetsRating(q)), one(queryOf(req).page), PAGE_SIZE), base, shelf, fitsName: q.fits ? shelf.products.find((p) => p.id === q.fits)?.name : undefined });
    return ui.send(req, reply, { ctx, title: q.query ? `Results for “${q.query}”` : "Search", kind: KIND.search, main });
  });

  app.get<{ Params: { slug: string } }>("/products/:slug", async (req, reply) => {
    const ctx = await ui.ctx(req);
    const view = await productView(ui, req, ctx, req.params.slug, { welcomeBack: one(queryOf(req).back) === "1" && ctx.user !== null });
    if (!view) return missing(req, reply, ctx, "That product");
    return ui.send(req, reply, { ctx, ...view, kind: KIND.product, bodyClass: "has-buybar" });
  });

  app.get("/help", async (req, reply) => {
    const ctx = await ui.ctx(req);
    const [policies, store] = [await catalog.listPolicies(req.workspaceId), await catalog.store(req.workspaceId)];
    if (!store) return missing(req, reply, ctx, "The shop");
    return ui.send(req, reply, { ctx, title: "Help centre", kind: KIND.help, main: helpIndexPage(ctx, policies, store) });
  });

  app.get<{ Params: { topic: string } }>("/help/:topic", async (req, reply) => {
    const ctx = await ui.ctx(req);
    const ws = req.workspaceId;
    const own = ownPage(req.params.topic);
    const [policies, store] = [await catalog.listPolicies(ws), await catalog.store(ws)];
    // A policy is a row of the store, read as the tools read it (and so in the ledger); the store's own pages are not rows.
    const page = own && store ? { topic: own.topic, title: own.title, summary: own.summary, body: own.body(store) } : own ? null : await catalog.getPolicy(ws, req.params.topic);
    if (!page) return missing(req, reply, ctx, "That help page");
    return ui.send(req, reply, { ctx, title: page.title, description: page.summary, kind: KIND.help, main: helpTopicPage(ctx, page, policies) });
  });

  // Anything else that is not the API's: the store's own 404, in its own skin.
  app.setNotFoundHandler(async (req, reply) => {
    if (req.url.split("?")[0]?.startsWith("/api/") || !req.workspaceId) return reply.code(404).send({ error: "NOT_FOUND" });
    return missing(req, reply, await ui.ctx(req));
  });
}
