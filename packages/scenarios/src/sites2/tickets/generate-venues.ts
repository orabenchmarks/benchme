import { int, pick, substream, type Rng } from "../../prng.js";
import { TICKETS_CINEMA_SITES, TICKETS_LIVE_VENUES } from "./catalog-live.js";
import type { TicketsScreen, TicketsSeatRow, TicketsTier, TicketsVenue } from "./types.js";

/** "The Lantern Hall" → "lantern-hall": a venue's id and its page's path. */
export const ticketsSlug = (name: string): string =>
  name
    .toLowerCase()
    .replace(/^the\s+/, "")
    .replace(/&/g, "and")
    .replace(/['’.:,]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const ROW_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const STREETS = ["Chandler", "Tollgate", "Wharf", "Ropewalk", "Gasworks", "Bellfounder", "Tannery", "Cooper", "Drover", "Lamplighter", "Sluice", "Weaver"] as const;
const STREET_KINDS = ["Street", "Lane", "Row", "Yard", "Parade"] as const;

const CINEMA_TIERS: TicketsTier[] = [{ code: "standard", name: "Standard" }, { code: "premium", name: "Premium" }, { code: "recliner", name: "Recliner pair" }];
const THEATRE_TIERS: TicketsTier[] = [{ code: "restricted", name: "Restricted view", onRequest: true }, { code: "balcony", name: "Balcony" }, { code: "circle", name: "Circle" }, { code: "stalls", name: "Stalls" }];
const HALL_TIERS: TicketsTier[] = [{ code: "restricted", name: "Restricted view", onRequest: true }, { code: "standing", name: "Standing" }, { code: "terrace", name: "Terrace seats" }];

/**
 * The three cinema auditoria, front row first (./layout.ts reads the characters). Every one has wheelchair spaces
 * with a companion seat beside each in row A, premium seats two thirds back and recliner pairs in the back row.
 */
const CINEMA_LAYOUTS = {
  small: ["wcsssssssscw", ...Array<string>(4).fill("ssssssssssss"), ...Array<string>(2).fill("pppppppppppp"), "rrrrrrrrrrrr"],
  medium: ["wcss_ssssssss_sscw", ...Array<string>(5).fill("ssss_ssssssss_ssss"), ...Array<string>(2).fill("ssss_pppppppp_ssss"), "ssss_ssssssss_ssss", "rrrr_rrrrrrrr_rrrr"],
  large: [
    "wcsss_ssssssssss_ssscw",
    ...Array<string>(4).fill("sssss_ssssssssss_sssss"),
    "wcsss_ssssssssss_sssss",
    "sssss_ssssssssss_sssss",
    ...Array<string>(3).fill("sssss_pppppppppp_sssss"),
    "sssss_ssssssssss_sssss",
    "rrrrx_rrrrrrrrrr_xrrrr",
  ],
} as const;
type CinemaLayout = keyof typeof CINEMA_LAYOUTS;

const replaceAt = (s: string, at: number, ch: string) => s.slice(0, at) + ch + s.slice(at + 1);

function cinemaScreen(rng: Rng, id: string, name: string, layout: CinemaLayout, stepFree: boolean): TicketsScreen {
  const rows = [...CINEMA_LAYOUTS[layout]];
  // A screen up a flight of stairs has no wheelchair spaces: those places are ordinary seats.
  if (!stepFree) rows.forEach((r, i) => (rows[i] = r.replace(/[wc]/g, "s")));
  // One or two seats out of use, at the end of a standard row: never the same ones in two screens.
  for (let n = int(rng, 1, 2); n > 0; n--) {
    const at = int(rng, 1, 4);
    const row = rows[at] as string;
    rows[at] = rng() < 0.5 ? replaceAt(row, row.indexOf("s"), "x") : replaceAt(row, row.lastIndexOf("s"), "x");
  }
  const seatRows: TicketsSeatRow[] = rows.map((seats, i) => ({ row: ROW_LETTERS[i] as string, section: "screen", tier: "standard", seats }));
  return { id, name, kind: layout === "large" ? "large" : "standard", tiers: CINEMA_TIERS, rows: seatRows, areas: [] };
}

function theatreScreen(rng: Rng, id: string): TicketsScreen {
  const section = (prefix: string, count: number, name: string, tier: string, pattern: string, first?: string): TicketsSeatRow[] =>
    Array.from({ length: count }, (_, i) => ({ row: `${prefix}${ROW_LETTERS[i] as string}`, section: name, tier, seats: i === 0 && first ? first : pattern }));
  const stalls = section("", int(rng, 11, 13), "stalls", "stalls", "ssssssss_ssssssss", "wcssssss_sssssscw");
  // The sound desk takes the middle of the last stalls row.
  stalls[stalls.length - 1] = { ...(stalls[stalls.length - 1] as TicketsSeatRow), seats: "sssssxxx_xxxsssss" };
  return {
    id,
    name: "Main house",
    kind: "theatre",
    tiers: THEATRE_TIERS,
    rows: [...stalls, ...section("C", int(rng, 4, 5), "circle", "circle", "vsssssss_sssssssv"), ...section("U", int(rng, 3, 4), "balcony", "balcony", "vvssssss_ssssssvv")],
    areas: [],
  };
}

function hallScreen(rng: Rng, id: string): TicketsScreen {
  const terrace: TicketsSeatRow[] = Array.from({ length: int(rng, 5, 6) }, (_, i) => ({ row: `T${ROW_LETTERS[i] as string}`, section: "terrace", tier: "terrace", seats: "vsssssss_sssssssv" }));
  return {
    id,
    name: "Main hall",
    kind: "hall",
    tiers: HALL_TIERS,
    rows: [{ row: "P", section: "platform", tier: "terrace", seats: "wc_wc_wc" }, ...terrace],
    areas: [{ code: "floor", name: "Standing floor", tier: "standing", capacity: int(rng, 6, 12) * 50 }],
  };
}

const address = (rng: Rng, neighbourhood: string) => `${int(rng, 2, 140)} ${pick(rng, STREETS)} ${pick(rng, STREET_KINDS)}, ${neighbourhood}`;

function cinemas(seed: number): TicketsVenue[] {
  // Two of the six second cinemas have a screen up a flight of stairs with no lift: which two is the seed's.
  const stairs = substream(seed, "tickets:venues:stairs");
  const noLift = new Set([int(stairs, 0, 2), int(stairs, 3, 5)]);
  return TICKETS_CINEMA_SITES.flatMap(({ city, neighbourhoods }, cityIndex) =>
    neighbourhoods.map((neighbourhood, i): TicketsVenue => {
      const id = `orrowen-${ticketsSlug(neighbourhood)}`;
      const rng = substream(seed, `tickets:venue:${id}`);
      const flagship = i === 0;
      const lift = flagship || !noLift.has(cityIndex);
      const layouts: CinemaLayout[] = flagship ? ["large", "medium", "medium", "small"] : ["medium", "small", "small"];
      const screens = layouts.map((layout, n) => cinemaScreen(rng, `${id}-s${n + 1}`, flagship && n === 0 ? "Vista" : `Screen ${n + 1}`, layout, lift || n < layouts.length - 1));
      const parking = flagship || rng() < 0.5 ? { price: int(rng, 4, 7), note: flagship ? "Multi-storey next door; the ticket is validated at the foyer desk." : "A small car park behind the building; spaces are held for the length of the film." } : null;
      return {
        id,
        name: `Orrowen ${neighbourhood}`,
        kind: "cinema",
        city,
        neighbourhood,
        address: address(rng, neighbourhood),
        about: flagship ? `${city}'s flagship Orrowen, with the large-format Vista screen and three more.` : `A three-screen neighbourhood Orrowen in ${neighbourhood}.`,
        access: {
          stepFree: true,
          lift,
          accessibleToilets: true,
          hearingLoop: true,
          notes: lift ? "Every screen is reached without steps. Wheelchair spaces are in row A of each screen." : `Screen ${layouts.length} is up one flight of stairs and has no lift: it has no wheelchair spaces. Screens 1 to ${layouts.length - 1} are step-free.`,
        },
        parking,
        extras: ["combo-solo", "combo-duo", "combo-family", "protection", ...(parking ? ["parking"] : [])],
        screens,
      };
    }),
  );
}

function liveVenues(seed: number): TicketsVenue[] {
  return TICKETS_LIVE_VENUES.map((entry, i): TicketsVenue => {
    const id = ticketsSlug(entry.name);
    const rng = substream(seed, `tickets:venue:${id}`);
    const theatre = entry.stage === "theatre";
    // The oldest playhouse keeps its stairs: the first theatre in the list, at every seed.
    const lift = !(theatre && i === 1);
    const parking = !theatre || rng() < 0.4 ? { price: int(rng, 8, 12), note: "Evening rate at the venue's own car park; show the order at the barrier." } : null;
    return {
      id,
      name: entry.name,
      kind: "live",
      city: entry.city,
      neighbourhood: entry.neighbourhood,
      address: address(rng, entry.neighbourhood),
      about: entry.about,
      access: {
        stepFree: true,
        lift,
        accessibleToilets: true,
        hearingLoop: theatre,
        notes: theatre
          ? lift
            ? "Stalls, circle and balcony are all reached by lift. Wheelchair spaces are in row A of the stalls."
            : "The stalls are step-free from the side entrance. The circle and the balcony are reached by stairs only: there is no lift. Wheelchair spaces are in row A of the stalls."
          : "The standing floor is level from the street. Wheelchair spaces are on the raised platform (row P), each with a companion seat. There is no hearing loop.",
      },
      parking,
      extras: [...(theatre ? ["programme"] : []), "protection", ...(parking ? ["parking"] : [])],
      screens: [theatre ? theatreScreen(rng, `${id}-main`) : hallScreen(rng, `${id}-main`)],
    };
  });
}

/** Orrowen's venues: two cinemas in each city (the first with the large-format screen) and the nine live venues. */
export const ticketsVenues = (seed: number): TicketsVenue[] => [...cinemas(seed), ...liveVenues(seed)];
