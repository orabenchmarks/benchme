import { item, type CatalogItem } from "./build.js";

const of = (...productIds: string[]) => productIds.map((productId) => ({ productId, qty: 1 }));

/**
 * Bundles: a product and what goes with it, in one box, for less than the parts' regular prices add up to. When a
 * part is on sale the parts can come to less than the bundle: the bundle's price does not follow a part's sale. A bundle comes in the
 * colours of its main item; the accessories in it are the standard ones. A bundle with earbuds in it is a hygiene
 * product, as they are.
 */
export const BUNDLES: CatalogItem[] = [
  item("bundles", "HA-BU-COMMUTER", "Commuter Bundle", "bundle", 135, "drift-commute", ["Black", "Chalk White"], "2025-06-16",
    "Drift Wireless Headphones with the Soft Carry Case they fit in.",
    "Drift and its soft case in one box, for less than their regular prices add up to.",
    { specs: { wireless: true, batteryHours: 60, weightGrams: 210, connector: "usb-c" }, tags: ["bundle", "commute", "wireless"], includes: of("HA-HP-DRIFT", "HA-AC-CASE"), popularity: 5 }),
  item("bundles", "HA-BU-QUIET-FLIGHT", "Quiet Flight Bundle", "bundle", 355, "breakwater-black", ["Black", "Stone"], "2026-01-26",
    "Breakwater Wireless Headphones with the Hard Travel Case and an Airline Adapter.",
    "Everything for a long-haul flight: the flagship headphones, the hard case that protects them, and the adapter for the seat socket.",
    { specs: { wireless: true, noiseCancelling: true, batteryHours: 40, weightGrams: 268, connector: "usb-c", multipoint: true, codecs: ["SBC", "AAC", "LC3"] }, tags: ["bundle", "travel", "anc", "wireless"], includes: of("HA-HP-BREAKWATER", "HA-AC-HARD-CASE", "HA-AC-AIRLINE"), warrantyMonths: 24, popularity: 4 }),
  item("bundles", "HA-BU-STUDIO", "Studio Bundle", "bundle", 215, "keel-studio", ["Black"], "2025-09-01",
    "Keel Studio Headphones with the Studio Hard Case and a spare Twist-Lock Cable.",
    "A working kit for a home studio: the monitors, a case that survives a van, and a second cable for when the first is trodden on.",
    { specs: { connector: "3.5mm", weightGrams: 295 }, tags: ["bundle", "studio", "wired"], includes: of("HA-HP-KEEL", "HA-AC-STUDIO-CASE", "HA-AC-CABLE-LOCK"), popularity: 3 }),
  item("bundles", "HA-BU-DESK", "Desk Bundle", "bundle", 145, "cove-white", ["White", "Black"], "2025-05-05",
    "Cove Desktop Speakers with the Desktop Isolation Pads.",
    "Cove and the foam pads that keep its bass out of the desk, in one box for less than their regular prices add up to.",
    { specs: { wireless: true, weightGrams: 1100, connector: "mains" }, tags: ["bundle", "desktop"], includes: of("HA-SP-COVE", "HA-AC-DESK-PADS"), popularity: 3 }),
  item("bundles", "HA-BU-WORKOUT", "Workout Bundle", "bundle", 135, "squall-sport", ["Black", "Volt"], "2026-04-27",
    "Squall Free Earbuds with a Skiff Clip Speaker for the stretch afterwards.",
    "The sport earbuds and the clip-on speaker, both happy with sweat and rain.",
    { specs: { wireless: true, batteryHours: 9, waterRating: "IPX5", connector: "usb-c" }, tags: ["bundle", "sport", "wireless"], hygiene: true, includes: of("HA-EB-SQUALL-FREE", "HA-SP-SKIFF"), popularity: 3 }),
];
