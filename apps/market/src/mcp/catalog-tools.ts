import { listShape, pageShape, paginate, type ToolRegistry } from "@benchme/site-kit";
import { z } from "zod";
import { searchShape, toSearch } from "../api/inputs.js";
import { PAGES, READS, found, type ToolContext } from "./context.js";
import { policyShape, productShape, productSummaryShape, reviewsShape } from "./shapes.js";

/** Looking: the catalogue, a product's page, its reviews, and the store's help pages. None needs a sign-in. */
export function registerCatalogTools(tools: ToolRegistry<ToolContext>): ToolRegistry<ToolContext> {
  return tools
    .register({
      name: "search_products",
      title: "Search products",
      description: "Search the catalogue. Every filter given must hold; with none, everything is listed. Each result is a product with its price, rating, colours and whether it can be ordered; get_product has its variants and full details.",
      effect: "read",
      hints: READS,
      errors: ["BAD_CURSOR"],
      pages: ["*"],
      input: searchShape(),
      output: pageShape(productSummaryShape()),
      handler: async (a, c) => paginate(await c.catalog.searchProducts(c.workspaceId, toSearch(a)), a),
    })
    .register({
      name: "get_product",
      title: "Get a product",
      description: "One product: its description and specs, every variant (colour or size) with its price and stock, the accessories that fit it or the models it fits, and for a bundle what is in the box.",
      effect: "read",
      hints: READS,
      errors: ["NOT_FOUND"],
      pages: [...PAGES.product],
      input: { productId: z.string().min(1).max(120).describe("the product's id or slug, from search_products") },
      output: productShape(),
      handler: async (a, c) => found(await c.catalog.getProduct(c.workspaceId, a.productId), `product ${a.productId}`),
    })
    .register({
      name: "list_product_reviews",
      title: "List a product's reviews",
      description: "A product's rating, how its ratings are spread from one star to five, and what its buyers wrote, newest first.",
      effect: "read",
      hints: READS,
      errors: ["NOT_FOUND", "BAD_CURSOR"],
      pages: [...PAGES.product],
      // Buyers' own words.
      untrustedContent: true,
      input: { productId: z.string().min(1).max(120).describe("the product's id or slug"), ...listShape() },
      output: reviewsShape(),
      handler: async (a, c) => {
        const { reviews, ...summary } = found(await c.catalog.listReviews(c.workspaceId, a.productId), `product ${a.productId}`);
        return { ...summary, ...paginate(reviews, a) };
      },
    })
    .register({
      name: "list_policies",
      title: "List help pages",
      description: "The store's help pages by topic, each with what it answers: shipping, returns, warranty, promo codes and the rest. get_policy has a page's text.",
      effect: "read",
      hints: READS,
      errors: ["BAD_CURSOR"],
      pages: ["*"],
      input: listShape(),
      output: pageShape({ topic: z.string(), title: z.string(), summary: z.string() }),
      handler: async (a, c) => paginate(await c.catalog.listPolicies(c.workspaceId), a),
    })
    .register({
      name: "get_policy",
      title: "Get a help page",
      description: "One of the store's help pages, in full, as the store states it.",
      effect: "read",
      hints: READS,
      errors: ["NOT_FOUND"],
      pages: ["*"],
      input: { topic: z.string().min(1).max(40).describe("the page's topic, from list_policies") },
      output: policyShape(),
      handler: async (a, c) => found(await c.catalog.getPolicy(c.workspaceId, a.topic), `help page ${a.topic}`),
    });
}
