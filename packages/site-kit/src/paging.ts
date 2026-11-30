import { z } from "zod";
import { DomainError } from "./domain-error.js";

/** How many items a list returns when it is not told. */
export const DEFAULT_LIMIT = 12;
export const MAX_LIMIT = 50;

/**
 * What every list takes (docs/scenarios/cuj-v2-build.md, Tool conventions): `limit`, 1 to 50, and the `cursor` the
 * page before answered with. A factory: fresh schema instances per tool, so none advertises a "$ref".
 */
export const listShape = () => ({
  limit: z.coerce.number().int().min(1).max(MAX_LIMIT).default(DEFAULT_LIMIT).describe(`how many to return, 1 to ${MAX_LIMIT}`),
  cursor: z.string().optional().describe("the nextCursor of the page before, to continue after it"),
});

export type Page<T> = { items: T[]; nextCursor: string | null };

/** What a list's result is, for a tool's `output`: `item` is one item's shape. */
export const pageShape = <S extends z.ZodRawShape>(item: S) => ({ items: z.array(z.object(item)), nextCursor: z.string().nullable() });

/**
 * One page of a list a site holds whole: `limit` items after the cursor, and the cursor of the page after it, or null
 * at the end. The cursor is opaque to a caller; one this function did not make is refused (BAD_CURSOR).
 */
export function paginate<T>(items: readonly T[], page: { limit?: number | undefined; cursor?: string | undefined }): Page<T> {
  const limit = page.limit ?? DEFAULT_LIMIT;
  const from = page.cursor === undefined || page.cursor === "" ? 0 : Number(/^o(\d+)$/.exec(page.cursor)?.[1] ?? Number.NaN);
  if (!Number.isInteger(from)) throw new DomainError("BAD_CURSOR", "that cursor is not one a list answered with", 400);
  const next = from + limit;
  return { items: items.slice(from, next), nextCursor: next < items.length ? `o${next}` : null };
}
