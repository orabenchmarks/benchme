import { DomainError, type CallerScope, type ToolHints } from "@benchme/site-kit";
import type { TablesRepo } from "../db/tables-repo.js";

/** What a tool's handler is given: the workspace, the site's rules (ledgered), and who is asking. */
export type ToolContext = { workspaceId: string; tables: TablesRepo; callers: CallerScope };

/**
 * The page kinds of the site, as its tools name them for WebMCP (docs/scenarios/cuj-v2-build.md, Tool
 * conventions): a page registers the site-wide tools and the ones for what is on it.
 *
 * - `home`: the search and what is on tonight
 * - `results`: a list of restaurants
 * - `restaurant`: one restaurant, its menu, its day
 * - `review`: a held table before it is booked or a change before it is made
 * - `payment`: the step that takes a deposit or a prepayment
 * - `reservation`: one reservation of the visitor's
 * - `account`: the visitor's reservations, places in line and requests
 */
export const PAGE_KINDS = ["home", "results", "restaurant", "review", "payment", "reservation", "account"] as const;
export type PageKind = (typeof PAGE_KINDS)[number];
export const on = (...kinds: PageKind[]): readonly string[] => kinds;
export const EVERYWHERE = ["*"] as const;

export const READS: ToolHints = { readOnly: true, destructive: false, idempotent: true };

export function notFound(what: string): never {
  throw new DomainError("NOT_FOUND", `no ${what}`, 404);
}

