import type { FaultKind } from "../../cuj-v2/faults.js";
import { shuffle, substream } from "../../prng.js";
import type { MarketFaultPoint } from "./types.js";

/**
 * The store's declared faults, before the catalogue gives them a variant: two of each kind, at every seed. Each is
 * about one product nothing else in the rows leans on (no planted situation, no persona's history), so a `recover`
 * journey written against one meets it, and no other journey does.
 *
 * - `sold-out-on-commit`: the product's last unit in one colour sells as the order is placed; its other colours stay;
 * - `price-changes-on-commit`: the product's sale ends as the order is placed, and it costs its regular price again;
 * - `fails-once`: the call fails the first time for no reason of the shopper's, and works when made again.
 */
export interface MarketFaultPick {
  kind: FaultKind;
  at: MarketFaultPoint;
  productId: string;
  /** A draw in [0, 1) that picks the product's colour. */
  draw: number;
  note: string;
}

type Pool = { kind: FaultKind; at: MarketFaultPoint; take: number; products: readonly string[]; note: (name: string) => string };

/** The products each kind of fault is drawn from. Fixed lists: none is a clearance model, a planted neighbour or oversized by accident. */
const POOLS: readonly Pool[] = [
  { kind: "sold-out-on-commit", at: "place_order", take: 2, products: ["HA-HP-FELL-AIR", "HA-EB-SQUALL-FREE", "HA-SP-BUOY-MAX", "HA-HP-HALYARD", "HA-SP-SKIFF", "HA-EB-GALE"], note: (n) => `the last ${n} in this colour sells as the order is placed; the other colours are still in stock` },
  { kind: "price-changes-on-commit", at: "place_order", take: 2, products: ["HA-HP-SWELL", "HA-EB-REEF", "HA-SP-LANTERN", "HA-SP-COVE-PRO", "HA-HP-TARN-AIR"], note: (n) => `the sale on ${n} ends as the order is placed: it costs its regular price again, and the quote no longer holds` },
  { kind: "fails-once", at: "list_shipping_options", take: 1, products: ["HA-SP-TIDEWATER", "HA-SP-FATHOM", "HA-SP-JETTY"], note: (n) => `the carrier's rates for a basket with ${n} do not come back the first time they are asked for` },
  { kind: "fails-once", at: "place_order", take: 1, products: ["HA-HP-CAIRN", "HA-EB-LULL-NIGHT", "HA-HP-KEEL-OPEN"], note: (n) => `the first attempt to place an order with ${n} fails before anything is charged; the same call then works` },
];

/** Every product a fault may be about, at any seed: what a persona's history never holds. */
export const MARKET_FAULT_POOL: ReadonlySet<string> = new Set(POOLS.flatMap((p) => p.products));

export function marketFaultPicks(seed: number, nameOf: (productId: string) => string): MarketFaultPick[] {
  const rng = substream(seed, "market:faults");
  return POOLS.flatMap((pool) =>
    shuffle(rng, pool.products)
      .slice(0, pool.take)
      .map((productId) => ({ kind: pool.kind, at: pool.at, productId, draw: rng(), note: pool.note(nameOf(productId)) })),
  );
}

/** The products whose sale a fault ends: they are put on sale whatever the seed's own draw says. */
export const saleEndingProducts = (picks: readonly MarketFaultPick[]): string[] => picks.filter((p) => p.kind === "price-changes-on-commit").map((p) => p.productId);
