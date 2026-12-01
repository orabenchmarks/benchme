/**
 * The current benchmark's sites as the front page shows them: each by its name, the kind of business it is, one line
 * of what a person does there (docs/scenarios/cuj-v2-design.md, section 3, said in a sentence), and a picture of its
 * front page where one was taken (page-files.ts). The inbox is no site: it is every workspace's own.
 */
import { CUJ2_SITE_VERTICAL, appInfo, isCuj2Site } from "@benchme/scenarios";
import { pictureKey, type SitePicture } from "./page-files.js";

export type SiteTile = { key: string; name: string; vertical: string | null; line: string | null; picture: SitePicture | null };

/**
 * What each app is, in a line: what a person does there. The six sites of the current benchmark first, then the
 * older scenarios' apps (the README's own words for them). An app without one is shown by its name alone.
 */
export const SITE_LINES: Readonly<Record<string, string>> = {
  market: "Headphones and speakers: compare, cart, promo codes, returns.",
  air: "Fares, seats and bags; change or cancel a trip.",
  stays: "Small hotels: rooms, rate plans, dates and cancellations.",
  tables: "Restaurant tables: deposits, occasions and the waitlist.",
  tickets: "Films and live events: seat maps, holds, exchanges.",
  care: "Clinicians, visit costs, appointments and refills.",
  mail: "Where the sites' mail arrives: sign-up codes and confirmations.",
  hotels: "Hotel search and booking.",
  flights: "Flight search and booking.",
  dining: "Restaurant table reservations.",
  pizza: "Pizza ordering, with a builder.",
  cinema: "Cinema seats and tickets.",
  sports: "A store's orders, tracking, returns and reorders.",
  homes: "Home listings and viewing appointments.",
  clinic: "Doctors, appointments, coverage and prescription prices.",
  events: "Office events: rooms, invitations and registration.",
  warehouse: "Products, stock across depots, orders and transfers.",
  helpdesk: "Support tickets, their comments and their deadlines.",
  vaultdocs: "The company's documents, to search and read.",
  data: "The company's own website.",
  wrenfield: "A flower shop: browse, basket and checkout.",
  halden: "An audio store: browse, basket and checkout.",
  quillfeather: "A coffee shop: browse, basket and checkout.",
  guide: "A buyer's guide to four products in one category.",
  web: "A small web of sites about the same four products.",
};

/** The page a site's second picture shows, for the pages door: the first of these the capture has. */
export const DOOR_PICTURES: readonly { site: string; view: string }[] = [{ site: "stays", view: "results" }];

const INBOX = "mail";

/** The sites of a scenario's card (those served here, then those not), each as a tile, the inbox left out. */
export function siteTiles(sites: readonly { key: string; name: string }[], pictures: ReadonlyMap<string, SitePicture>): SiteTile[] {
  return sites
    .filter((s) => s.key !== INBOX)
    .map((s) => ({
      key: s.key,
      name: s.name || appInfo(s.key).name,
      vertical: isCuj2Site(s.key) ? CUJ2_SITE_VERTICAL[s.key] : null,
      line: SITE_LINES[s.key] ?? null,
      picture: pictures.get(pictureKey(s.key, "home")) ?? null,
    }));
}

/** The picture the pages door shows: a page of a site beyond its front page, where one was taken. */
export function doorPicture(pictures: ReadonlyMap<string, SitePicture>): SitePicture | null {
  for (const d of DOOR_PICTURES) {
    const p = pictures.get(pictureKey(d.site, d.view));
    if (p) return p;
  }
  return null;
}
