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

/**
 * The page kinds of the store's site (ui/site.ts `KIND`) each tool is registered on through WebMCP. A page registers
 * a tool for each thing a person can do on a page of its kind (a form that does it, or the record or the list the
 * page shows as its own), and no other: a link to the page that does it is not the doing of it.
 */
export const PAGES = {
  /** A product's own page shows the product and its reviews. */
  product: ["product"],
  /** "Add to basket" is a form of a product's page, and of the basket's own suggestions. */
  add: ["product", "basket"],
  /** The basket's lines and its promo code are changed on the basket. */
  basket: ["basket"],
  /** The checkout's steps show the ways to ship, make the quote and place the order. */
  checkout: ["checkout"],
  /** An order's page and its forms (cancel, change and its confirmation, return, warranty claim) are pages of one kind. */
  order: ["order"],
  /** Returns are listed on the returns pages, and an order's page lists its own. */
  returns: ["order", "returns"],
  /** The account's pages: the orders list, and a saved address changed or removed. */
  account: ["account"],
  /** What the account's pages and the checkout's steps both do: add an address, show the gift cards and the store credit, check a gift card. */
  accountAndCheckout: ["account", "checkout"],
  /** The saved addresses are shown to choose from on the account, at the checkout and on the change of an order. */
  addresses: ["account", "checkout", "order"],
} as const;

export function found<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) throw new DomainError("NOT_FOUND", `${what} not found`, 404);
  return value;
}
