import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** apps/air/public: one level up from this module, in src and in dist alike. */
export const PUBLIC_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..", "public");

/** A photograph as a page uses one: its path under public/, and the words for it. */
export interface Photo {
  rel: string;
  alt: string;
}

/**
 * The site's photographs (public/img, provenance in its manifest.json): the six cities, which are the same CC0
 * pictures the other sites of the world show for them, and a few of the sky, a wing and an airport fetched by
 * tools/fetch-images.mjs (tools/images.json). No picture shows a person who could be told apart, and none a livery
 * that can be read. Seat maps, route lines and icons are drawn, not photographed.
 */
const rel = (file: string) => `img/${file}.jpg`;

const CITY: Readonly<Record<string, string>> = {
  Velmora: "A lakeside city of pale buildings mirrored in still water",
  Ostrand: "Brick warehouses on either side of a harbour canal",
  Quillhaven: "A harbour town under green hills, with boats at anchor",
  Brenmoor: "Terracotta roofs and a church tower in evening light",
  Tessalind: "A village among terraced vineyards above a lake",
  Karrow: "A mountain town in snow under a sharp peak",
};

/** What a city is, in the airline's words: a tile's line, and why one would fly there. */
export const CITY_LINE: Readonly<Record<string, string>> = {
  Velmora: "Our hub on the lake",
  Ostrand: "Harbour, brick and salt air",
  Quillhaven: "Boats, hills and long lunches",
  Brenmoor: "Rooftops, moors and slow evenings",
  Tessalind: "Vineyards down to the water",
  Karrow: "Snow from November to April",
};

export const cityPhoto = (city: string): Photo => ({ rel: rel(`city-${city.toLowerCase()}`), alt: CITY[city] ?? city });

export const HERO: Photo = { rel: rel("city-quillhaven"), alt: CITY.Quillhaven as string };
export const WING_BLUE: Photo = { rel: rel("wing-01"), alt: "An aircraft wing over a floor of cloud in deep blue light" };
export const WING_SUNSET: Photo = { rel: rel("wing-02"), alt: "A wing tip against an orange sky at sunset" };
export const TAKEOFF: Photo = { rel: rel("takeoff-01"), alt: "An aircraft climbing away against an amber sky" };
export const TERMINAL: Photo = { rel: rel("terminal-01"), alt: "A terminal window looking out at an aircraft on the apron" };
export const GATE: Photo = { rel: rel("gate-01"), alt: "An aircraft at its gate under an evening sky" };
export const SKY: Photo = { rel: rel("sky-01"), alt: "An aircraft overhead in a pale blue sky" };
export const LOUNGE: Photo = { rel: rel("hero-01"), alt: "A timber-lined lounge with sofas, looking out over water" };
export const COAST: Photo = { rel: rel("pool-01"), alt: "Green islands in a blue sea, from above" };
