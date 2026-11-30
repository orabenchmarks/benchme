import { ToolRegistry, listingOnly, registerKitTools } from "@benchme/site-kit";
import { registerAccountTools } from "./account-tools.js";
import { registerBasketTools } from "./basket-tools.js";
import { registerCatalogTools } from "./catalog-tools.js";
import type { ToolContext } from "./context.js";
import { registerOrderTools } from "./order-tools.js";

export type { ToolContext } from "./context.js";

/**
 * Halden Audio's own tools, in the order they are listed: looking, buying, after buying, and the account. Each is a
 * thing a person would name, acts as whoever is signed in, and takes no argument as proof of who that is. The
 * store's policies are on its help pages (get_policy) and enforced by its rules; no description here restates one.
 */
export const marketTools = (): ToolRegistry<ToolContext> => registerAccountTools(registerOrderTools(registerBasketTools(registerCatalogTools(new ToolRegistry<ToolContext>({ vertical: "commerce" })))));

/** The whole registry as it is served, the kit's tools included, built with nothing behind it: what tools/tool-catalog.mjs writes the catalog from. */
export const toolCatalog = (): ToolRegistry<ToolContext> => registerKitTools(marketTools(), listingOnly());
