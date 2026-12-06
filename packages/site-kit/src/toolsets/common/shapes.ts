import { z } from "zod";
import type { Page } from "../../paging.js";

/**
 * The shapes the sites' `common` toolsets share: the shared entities of the WebMCP common-tools catalog
 * (GoogleChromeLabs/webmcp-common-tools, domains/common), in its own field names, so a reservation, a price and a
 * page of a list read the same on every site. Each is a factory: fresh schema instances per tool, so none carries a "$ref".
 */

/** Every site of the cuj-v2 world prices in dollars. */
export const PRICE_CURRENCY = "USD";

/** The catalog this repository's `common` toolsets follow, and the release they follow. */
export const COMMON_TOOLS_CATALOG = { name: "webmcp-common-tools", version: "0.1.0", url: "https://github.com/GoogleChromeLabs/webmcp-common-tools", revision: "616df77ba5a20a243cd3c3852836543e7bea76f2" } as const;

/** A money amount: Schema.org's PriceSpecification, flat. */
export const priceSpecificationShape = () => ({ price: z.number(), priceCurrency: z.string() });
export const priceOf = (price: number): { price: number; priceCurrency: string } => ({ price, priceCurrency: PRICE_CURRENCY });

export const RESERVATION_TYPES = ["LodgingReservation", "FoodEstablishmentReservation", "FlightReservation", "EventReservation", "Reservation"] as const;
export const RESERVATION_STATUSES = ["ReservationConfirmed", "ReservationPending", "ReservationHold", "ReservationCancelled"] as const;

/** A reservation in a list or an answer: what it is, when, what it cost, and whether it can still be cancelled. */
export const reservationSummaryShape = () => ({
  reservationId: z.string(),
  reservationType: z.enum(RESERVATION_TYPES),
  reservationStatus: z.enum(RESERVATION_STATUSES),
  name: z.string().describe("What is reserved: the place's name."),
  startTime: z.string().describe("Local to the place, YYYY-MM-DDTHH:MM."),
  endTime: z.string().optional(),
  totalPrice: z.number().optional(),
  priceCurrency: z.string().optional(),
  cancellable: z.boolean().optional(),
  freeCancellationUntil: z.string().optional().describe("The last day it can be cancelled for everything back, YYYY-MM-DD."),
});

/** What a list takes in the catalog's words: ten at a time unless told, fifty at most, and the cursor of the page before. */
export const commonListShape = () => ({
  limit: z.coerce.number().int().min(1).max(50).default(10),
  cursor: z.string().optional(),
});

/** A page of a list as the catalog answers one: the items under the list's own name, and `nextCursor` only when there is more. */
export function listed<K extends string, T>(key: K, page: Page<T>): { [P in K]: T[] } & { nextCursor?: string } {
  return { [key]: page.items, ...(page.nextCursor !== null ? { nextCursor: page.nextCursor } : {}) } as { [P in K]: T[] } & { nextCursor?: string };
}

/** The shape of `listed(key, …)` for a tool's `output`. */
export const listedShape = <K extends string, S extends z.ZodRawShape>(key: K, item: S) => ({ [key]: z.array(z.object(item)), nextCursor: z.string().optional() }) as { [P in K]: z.ZodArray<z.ZodObject<S>> } & { nextCursor: z.ZodOptional<z.ZodString> };

/** A value left out of an answer when it is null or undefined: an answer says what there is, compactly. */
export function given<T extends Record<string, unknown>>(fields: T): { [K in keyof T]?: NonNullable<T[K]> } {
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== null && value !== undefined)) as { [K in keyof T]?: NonNullable<T[K]> };
}
