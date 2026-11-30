import { DomainError, type CallerScope, type ToolHints } from "@benchme/site-kit";
import type { AccountRepo } from "../db/account-repo.js";
import type { AfterSalesRepo } from "../db/after-sales-repo.js";
import type { BasketRepo } from "../db/basket-repo.js";
import type { CatalogRepo } from "../db/catalog-repo.js";
import type { CheckoutRepo } from "../db/checkout-repo.js";
import type { OrdersRepo } from "../db/orders-repo.js";

/** What a tool's handler is handed: the workspace, the store's rules (each ledgered), and who is asking. */
export type ToolContext = {
  workspaceId: string;
  catalog: CatalogRepo;
  basket: BasketRepo;
  checkout: CheckoutRepo;
  orders: OrdersRepo;
  afterSales: AfterSalesRepo;
  account: AccountRepo;
  callers: CallerScope;
};

export const READS: ToolHints = { readOnly: true, destructive: false, idempotent: true };
/** A quote reads the store's rows and makes a quote: nothing the store sells changes, and asking twice makes two. */
export const QUOTES: ToolHints = { readOnly: true, destructive: false, idempotent: false };
export const ADDS: ToolHints = { readOnly: false, destructive: false, idempotent: false };
export const SETS: ToolHints = { readOnly: false, destructive: false, idempotent: true };
export const UNDOES: ToolHints = { readOnly: false, destructive: true, idempotent: false };
export const REMOVES: ToolHints = { readOnly: false, destructive: true, idempotent: true };

/** The page kinds of the store's site (phase B renders them): where each tool is registered through WebMCP. */
export const PAGES = {
  browse: ["home", "collection", "search", "product"],
  shop: ["home", "collection", "search", "product", "basket"],
  basket: ["basket", "checkout"],
  checkout: ["checkout"],
  order: ["order", "account"],
  afterSales: ["order", "returns", "account"],
  account: ["account", "checkout"],
} as const;

export function found<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) throw new DomainError("NOT_FOUND", `${what} not found`, 404);
  return value;
}
