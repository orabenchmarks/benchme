import { ACCESSORIES } from "./accessories.js";
import type { CatalogItem } from "./build.js";
import { BUNDLES } from "./bundles.js";
import { EARBUDS } from "./earbuds.js";
import { HEADPHONES } from "./headphones.js";
import { SPEAKERS } from "./speakers.js";

export { detailsOf, slugOf, type CatalogItem } from "./build.js";

const LISTED: CatalogItem[] = [...HEADPHONES, ...EARBUDS, ...SPEAKERS, ...ACCESSORIES, ...BUNDLES];

/**
 * What an accessory that names no model fits, by its kind: a charging cable and a wall charger fit whatever charges
 * over USB-C, a headphone stand fits every pair of headphones. A registry: a universal accessory of a new kind is a
 * line here.
 */
const FITS_BY_KIND: Readonly<Record<string, (other: CatalogItem) => boolean>> = {
  "charging-cable": (o) => o.specs.connector === "usb-c" && o.specs.batteryHours !== null && o.category !== "bundles",
  charger: (o) => o.specs.connector === "usb-c" && o.specs.batteryHours !== null && o.category !== "bundles",
  stand: (o) => o.category === "headphones",
};

/**
 * The Halden Audio catalogue: the same products at every seed. An accessory's `fits` is always a list of models,
 * whether it was written out or given by its kind.
 */
export const MARKET_CATALOG: readonly CatalogItem[] = LISTED.map((entry) => {
  const rule = entry.category === "accessories" && entry.fits.length === 0 ? FITS_BY_KIND[entry.kind] : undefined;
  return rule ? { ...entry, fits: LISTED.filter(rule).map((o) => o.id) } : entry;
});
