import type { Persona } from "../../cuj-v2/personas.js";
import type { World } from "../../cuj-v2/world.js";
import { siteGenerator } from "../registry.js";
import { MARKET_CATALOG } from "./catalog/index.js";
import { marketHistory } from "./history.js";
import { MARKET_STORE, marketPolicies } from "./policies.js";
import { marketPromos } from "./promos.js";
import { marketReviews } from "./reviews.js";
import { marketAddresses, marketCast } from "./roles.js";
import { imagePath, marketCatalogRows } from "./stock.js";
import type { MarketCollection, MarketRows } from "./types.js";

const COLLECTIONS: MarketCollection[] = [
  { slug: "headphones", name: "Headphones", blurb: "Over-ear and on-ear headphones, wireless and wired. Every over-ear pair has cushions you can replace in under a minute.", hero: imagePath("drift-commute") },
  { slug: "earbuds", name: "Earbuds", blurb: "True wireless and sport earbuds for commutes, workouts and long-haul flights, with the specs that matter listed on every page.", hero: imagePath("squall-sport") },
  { slug: "speakers", name: "Speakers", blurb: "Shower-proof minis, a speaker for the kitchen, and desktop and bookshelf pairs for the rooms you actually listen in.", hero: imagePath("hero-speakers") },
  { slug: "accessories", name: "Accessories", blurb: "Cases, cables, cushions and tips that keep your Halden gear going for years. Each is made for particular models.", hero: imagePath("ear-cushions") },
  { slug: "bundles", name: "Bundles", blurb: "A product and what goes with it, in one box, for less than the regular prices of the parts add up to.", hero: imagePath("breakwater-black") },
];

/**
 * Halden Audio's rows at one seed: the catalogue with the seed's stock, sales and clearance, its reviews, promo
 * codes and help pages, and what each persona with an account has done there, by their role. Every part draws from
 * streams of its own (`market:…`), so no other site's rows move these, and these move no other site's.
 */
export function marketRows(seed: number, world: World, personas: readonly Persona[]): MarketRows {
  const catalog = marketCatalogRows(seed);
  const promos = marketPromos(seed);
  const cast = marketCast(seed, personas);
  const addresses = marketAddresses(seed, cast, world);
  const history = marketHistory(seed, cast, catalog, addresses, promos);
  return {
    store: MARKET_STORE,
    collections: COLLECTIONS,
    products: catalog.products,
    variants: catalog.variants,
    reviews: marketReviews(seed),
    promos,
    policies: marketPolicies(catalog.products, promos, world.today),
    addresses,
    giftCards: history.giftCards,
    storeCredits: history.storeCredits,
    baskets: history.baskets,
    orders: history.orders,
    returns: history.returns,
    faults: catalog.faults,
    personaRoles: cast.roles,
  };
}

/** How many products the store sells, at every seed. */
export const MARKET_PRODUCT_COUNT = MARKET_CATALOG.length;

export const marketSite = siteGenerator("market", (seed, { world, personas }) => marketRows(seed, world, personas));
