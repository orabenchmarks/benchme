import type { StaysKind } from "../types.js";

/**
 * What the stays site says about the world's cities and their neighbourhoods: the words on its pages, and the
 * numbers that differ by place (how dear a city is, its visitor tax). Keyed by the world's own names; a place the
 * site has no words for yet gets plain ones (`placeOf`), so the generator never fails on a world that grew.
 */
export interface StaysCityProfile {
  /** One line under the city's name on the home page. */
  line: string;
  /** A paragraph for the top of its results. */
  about: string;
  /** How dear the city is: every base rate is multiplied by it. */
  priceLevel: number;
  /** Visitor tax, dollars per adult per night. */
  tax: number;
  events: readonly [string, string];
}

export interface StaysNeighbourhoodProfile {
  about: string;
  /** What a guest would say of a stay here; a property takes two or three of them. */
  settings: readonly string[];
  /** How far from the centre its properties are, in km. */
  centreKm: readonly [number, number];
}

export const STAYS_CITIES: Readonly<Record<string, StaysCityProfile>> = {
  Velmora: { line: "The capital on the river", about: "Grand river frontage, theatres on Lantern Row and the old warehouses of the Quay, all within a walk of each other.", priceLevel: 1.25, tax: 4, events: ["Lantern Night", "Velmora Book Fair"] },
  Ostrand: { line: "A working port with a view", about: "Brick warehouses, the covered Saltmarket and ferries coming and going below the Heights.", priceLevel: 1, tax: 2.5, events: ["Harbour Festival", "Saltmarket Regatta"] },
  Quillhaven: { line: "Boats, bookshops, sea air", about: "A small harbour town of painted fronts and second-hand bookshops, with marshland walks from the door.", priceLevel: 0.95, tax: 2, events: ["Quillhaven Literary Weekend", "Gullsreach Kite Days"] },
  Brenmoor: { line: "Stone streets under the moor", about: "A hill town of slate roofs and old ironworks, where the moor begins at the last street lamp.", priceLevel: 0.85, tax: 1.5, events: ["Heathgate Folk Weekend", "Moorland Marathon"] },
  Tessalind: { line: "Lakeside, among the vines", about: "Linden avenues, a market square by the water and terraced vineyards a tram ride up the hill.", priceLevel: 1.1, tax: 3, events: ["Tessalind Wine Fair", "Linden Blossom Week"] },
  Karrow: { line: "A mountain town in the valley", about: "Timber balconies, the old stone bridge and peaks at the end of every street.", priceLevel: 1.05, tax: 0, events: ["Stonebridge Jazz Days", "Karrow Spring Market"] },
};

export const STAYS_NEIGHBOURHOODS: Readonly<Record<string, StaysNeighbourhoodProfile>> = {
  "Old Quay": { about: "the old riverside quarter", settings: ["by the water", "in the old town", "lively at night"], centreKm: [0.3, 1.1] },
  Marrowgate: { about: "the shopping streets around the old gate", settings: ["city centre", "near the station", "lively at night"], centreKm: [0.1, 0.6] },
  Thornfield: { about: "a leafy residential district", settings: ["quiet street", "park nearby"], centreKm: [1.8, 3.4] },
  "Lantern Row": { about: "the theatre district", settings: ["city centre", "lively at night"], centreKm: [0.4, 1.0] },
  Harbourside: { about: "the waterfront, beside the ferry terminal", settings: ["near the port", "by the water", "lively at night"], centreKm: [0.2, 0.9] },
  Saltmarket: { about: "the streets around the covered market", settings: ["city centre", "near the port", "near the station"], centreKm: [0.3, 1.2] },
  "Kestrel Heights": { about: "the hill above the harbour", settings: ["quiet street", "hilltop views", "park nearby"], centreKm: [1.6, 3.0] },
  "Inkwell Quarter": { about: "the bookshop lanes", settings: ["in the old town", "city centre", "quiet street"], centreKm: [0.1, 0.7] },
  Fenwater: { about: "the edge of the marsh", settings: ["quiet street", "by the water", "park nearby"], centreKm: [1.5, 2.8] },
  Gullsreach: { about: "the seafront", settings: ["by the water", "near the port", "hilltop views"], centreKm: [0.6, 1.6] },
  Millbank: { about: "the old mills along the river", settings: ["by the water", "near the station", "quiet street"], centreKm: [0.9, 2.0] },
  Heathgate: { about: "the old town inside the gate", settings: ["in the old town", "city centre", "lively at night"], centreKm: [0.1, 0.6] },
  "Cinder Yard": { about: "the converted ironworks", settings: ["near the station", "lively at night", "city centre"], centreKm: [0.7, 1.5] },
  Moorside: { about: "the last streets before the moor", settings: ["quiet street", "hilltop views", "park nearby"], centreKm: [1.9, 3.6] },
  Lindenwalk: { about: "the linden avenues", settings: ["city centre", "park nearby", "quiet street"], centreKm: [0.4, 1.2] },
  "Vessel Square": { about: "the market square by the lake", settings: ["city centre", "by the water", "lively at night"], centreKm: [0.1, 0.5] },
  Copperlane: { about: "the craft workshops", settings: ["in the old town", "quiet street", "near the station"], centreKm: [0.6, 1.4] },
  Northbank: { about: "the far shore of the lake", settings: ["by the water", "hilltop views", "quiet street"], centreKm: [1.7, 3.2] },
  Stonebridge: { about: "the streets around the old bridge", settings: ["in the old town", "city centre", "by the water"], centreKm: [0.1, 0.6] },
  "Wren Gardens": { about: "the park and the villas around it", settings: ["park nearby", "quiet street", "hilltop views"], centreKm: [0.9, 2.1] },
  "Low Karrow": { about: "the valley floor, by the station", settings: ["near the station", "quiet street", "by the water"], centreKm: [1.2, 2.6] },
};

const PLAIN_CITY: StaysCityProfile = { line: "A city worth a few nights", about: "A handful of places we would stay ourselves.", priceLevel: 1, tax: 2, events: ["Spring Fair", "Summer Weekend"] };
const PLAIN_NEIGHBOURHOOD: StaysNeighbourhoodProfile = { about: "a part of town worth knowing", settings: ["city centre", "quiet street", "near the station"], centreKm: [0.5, 2.0] };

export const cityProfile = (city: string): StaysCityProfile => STAYS_CITIES[city] ?? PLAIN_CITY;
export const neighbourhoodProfile = (name: string): StaysNeighbourhoodProfile => STAYS_NEIGHBOURHOODS[name] ?? PLAIN_NEIGHBOURHOOD;

/** The words properties are named with: each is used by one property at most, so a name is one place. */
export const NAME_WORDS = [
  "Alder", "Rowan", "Linden", "Hazel", "Juniper", "Bracken", "Heron", "Wren", "Kestrel", "Thistle", "Sorrel", "Fennel", "Tamarisk", "Marlow", "Quince", "Tansy", "Ember", "Osprey", "Sparrow", "Cedar",
  "Willow", "Aster", "Briar", "Clover", "Finch", "Ivy", "Laurel", "Maple", "Otter", "Plover", "Reed", "Sage", "Starling", "Teal", "Yarrow", "Bramble", "Curlew", "Damson", "Elder", "Foxglove",
  "Gorse", "Harrier", "Jasmine", "Lark", "Medlar", "Nettle", "Orchard", "Pippin", "Saffron", "Verbena", "Whin", "Myrtle",
] as const;

/** How a property of each kind is named: `%` is the word. The patterns of a kind are used in turn, so no two neighbours are named alike. */
export const NAME_PATTERNS: Readonly<Record<StaysKind, readonly string[]>> = {
  hotel: ["Hotel %", "The % Grand", "% Court Hotel", "The % Hotel", "% Park Hotel", "The % Arms"],
  boutique: ["The % House", "% Townhouse", "Maison %", "The % Rooms", "Casa %", "% & Thyme"],
  apartment: ["% Lofts", "% Yard Apartments", "The % Residences", "% Mews Apartments", "% Wharf Apartments"],
  guesthouse: ["% Guesthouse", "The % Inn", "% Lodge", "% Cottage B&B"],
};

export const STREET_WORDS = ["Chandler", "Tanner", "Cooper", "Mercer", "Fuller", "Glover", "Sawyer", "Weaver", "Mason", "Fletcher", "Wheelwright", "Brewer", "Roper", "Carter", "Thatcher", "Miller"] as const;
export const STREET_KINDS = ["Street", "Lane", "Row", "Walk", "Passage", "Square", "Terrace"] as const;

export const REVIEW_AUTHORS = [
  "Anika", "Bram", "Carys", "Dmitri", "Elif", "Farid", "Greta", "Hugo", "Ines", "Jonas", "Kirsten", "Lior", "Mireille", "Nadim", "Odile", "Piet", "Rosa", "Stefan", "Tove", "Ugo", "Vera", "Wim", "Xenia", "Yusuf", "Zofia", "Aldo",
  "Beatrix", "Cormac", "Dalia", "Emil", "Freya", "Gideon", "Hanne", "Ivo", "Jules", "Katya", "Lena", "Matteo", "Noor", "Oskar",
] as const;
