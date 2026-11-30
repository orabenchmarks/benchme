import { describe, expect, it } from "vitest";
import { z } from "zod";
import { DEFAULT_LIMIT, MAX_LIMIT, listShape, paginate } from "./paging.js";
import { toolInputJsonSchema } from "./tool-schema.js";

const ITEMS = Array.from({ length: 30 }, (_, i) => i + 1);

describe("a list's paging", () => {
  it("takes a limit of 1 to 50, 12 when it is not told, and the cursor of the page before", () => {
    const shape = z.object(listShape());
    expect([DEFAULT_LIMIT, MAX_LIMIT]).toEqual([12, 50]);
    expect(shape.parse({})).toEqual({ limit: 12 });
    expect(shape.parse({ limit: "50", cursor: "o12" })).toEqual({ limit: 50, cursor: "o12" });
    for (const limit of [0, 51, 1.5]) expect([limit, shape.safeParse({ limit }).success]).toEqual([limit, false]);
    // Two lists of one tool share no schema instance: nothing a client cannot follow.
    expect(JSON.stringify(toolInputJsonSchema({ input: { ...listShape() } }))).not.toContain("$ref");
  });

  it("gives a page and the cursor of the next, and null at the end; walking the cursors gives every item once", () => {
    expect(paginate(ITEMS, {})).toEqual({ items: ITEMS.slice(0, 12), nextCursor: "o12" });
    expect(paginate(ITEMS, { limit: 20, cursor: "o12" })).toEqual({ items: ITEMS.slice(12), nextCursor: null });
    expect(paginate(ITEMS, { limit: 30 })).toEqual({ items: ITEMS, nextCursor: null });
    expect(paginate([], {})).toEqual({ items: [], nextCursor: null });
    const seen: number[] = [];
    let cursor: string | undefined;
    do {
      const page = paginate(ITEMS, { limit: 7, cursor });
      seen.push(...page.items);
      cursor = page.nextCursor ?? undefined;
    } while (cursor);
    expect(seen).toEqual(ITEMS);
  });

  it("refuses a cursor no list answered with", () => {
    for (const cursor of ["12", "page-2", "o-1", "o1.5"]) expect(() => paginate(ITEMS, { cursor })).toThrowError(expect.objectContaining({ code: "BAD_CURSOR", status: 400 }));
  });
});
