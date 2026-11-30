import type { MarketCategory, MarketSpecs } from "../types.js";

/**
 * A product as the catalogue is written: what never changes with the seed. The seed then decides what is in stock,
 * what is on sale and what is on clearance (../stock.ts), and which reviews it has (../reviews.ts).
 */
export interface CatalogItem {
  id: string;
  name: string;
  category: MarketCategory;
  kind: string;
  family: string;
  /** The regular price, in dollars. */
  price: number;
  summary: string;
  description: string;
  specs: MarketSpecs;
  /** Spec lines beyond the ones the specs give (`detailsOf`). */
  notes: string[];
  /** The photograph's slug: img/<image>.jpg, in the app's manifest. */
  image: string;
  colours: string[];
  /** Sizes the product comes in, each with what it adds to the price. */
  sizes: { label: string; extra: number }[];
  tags: string[];
  badges: string[];
  warrantyMonths: number;
  hygiene: boolean;
  oversized: boolean;
  limitPerCustomer: number | null;
  fits: string[];
  includes: { productId: string; qty: number }[];
  releasedOn: string;
  /** An older model the store may clear out as final sale. */
  clearance: boolean;
  /** How much it sells, 1 to 10: how many ratings it has. */
  popularity: number;
  /** What some buyers complain of, in a reviewer's words; null for a product nobody faults. */
  flaw: { tag: string; title: string; body: string } | null;
}

type Extras = Partial<Pick<CatalogItem, "notes" | "sizes" | "tags" | "badges" | "warrantyMonths" | "hygiene" | "oversized" | "limitPerCustomer" | "fits" | "includes" | "clearance" | "popularity" | "flaw" | "family">> & { specs?: Partial<MarketSpecs> };

const NO_SPECS: MarketSpecs = { wireless: false, noiseCancelling: false, batteryHours: null, weightGrams: null, waterRating: null, codecs: [], connector: "none", multipoint: false };

export const slugOf = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** One catalogue entry. The positional part is what every product has; the rest defaults to an ordinary product. */
export function item(
  category: MarketCategory,
  id: string,
  name: string,
  kind: string,
  price: number,
  image: string,
  colours: string[],
  releasedOn: string,
  summary: string,
  description: string,
  extras: Extras = {},
): CatalogItem {
  const specs: MarketSpecs = { ...NO_SPECS, ...extras.specs };
  // A wireless product carries the baseline codecs unless it names its own.
  if (specs.wireless && specs.codecs.length === 0) specs.codecs = ["SBC", "AAC"];
  return {
    id,
    name,
    category,
    kind,
    family: extras.family ?? slugOf(id.split("-").slice(2).join("-")),
    price,
    summary,
    description,
    specs,
    notes: extras.notes ?? [],
    image,
    colours,
    sizes: extras.sizes ?? [],
    tags: extras.tags ?? [],
    badges: extras.badges ?? [],
    warrantyMonths: extras.warrantyMonths ?? 12,
    hygiene: extras.hygiene ?? false,
    oversized: extras.oversized ?? false,
    limitPerCustomer: extras.limitPerCustomer ?? null,
    fits: extras.fits ?? [],
    includes: extras.includes ?? [],
    releasedOn,
    clearance: extras.clearance ?? false,
    popularity: extras.popularity ?? 4,
    flaw: extras.flaw ?? null,
  };
}

const weight = (grams: number): string => (grams >= 1000 ? `${(grams / 1000).toFixed(1).replace(/\.0$/, "")} kg` : `${grams} g`);
/** How it is powered or plugged in, in words. A USB-C socket charges a product with a battery; on one without, it is the plug. */
const connection = (s: MarketSpecs): string | null => {
  if (s.connector === "usb-c") return s.batteryHours !== null ? "Charges over USB-C" : "Connection: USB-C plug";
  return s.connector === "3.5mm" ? "Connection: 3.5 mm plug" : s.connector === "mains" ? "Mains powered" : null;
};

/**
 * The spec lines a product page lists, from the product's specs: the one place the words come from, so a page and a
 * search filter cannot disagree. "Active noise cancelling" is on exactly the products that have it.
 */
export function detailsOf(entry: Pick<CatalogItem, "specs" | "notes">): string[] {
  const s = entry.specs;
  const lines: (string | null)[] = [
    s.noiseCancelling ? "Active noise cancelling" : null,
    s.batteryHours !== null ? `Battery: up to ${s.batteryHours} hours` : null,
    s.weightGrams !== null ? `Weight: ${weight(s.weightGrams)}` : null,
    s.waterRating !== null ? `Water resistance: ${s.waterRating}` : null,
    s.wireless ? `Bluetooth 5.3${s.multipoint ? ", multipoint" : ""}; ${s.codecs.join(", ")}` : null,
    connection(s),
  ];
  return [...lines.filter((l): l is string => l !== null), ...entry.notes];
}
