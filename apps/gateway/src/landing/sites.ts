/**
 * The current benchmark's sites as the front page shows them: each by its name, the kind of business it is, one line
 * of what a person does there (docs/scenarios/cuj-v2-design.md, section 3, said in a sentence), and a picture of its
 * front page where one was taken (page-files.ts). The inbox is no site: it is every workspace's own.
 */
import { CUJ2_SITE_VERTICAL, appInfo, isCuj2Site } from "@benchme/scenarios";
import { pictureKey, type SitePicture } from "./page-files.js";

export type SiteTile = { key: string; name: string; vertical: string | null; line: string | null; picture: SitePicture | null };

/** What a person does on each site, in a line. A site without one is shown by its name and kind alone. */
export const SITE_LINES: Readonly<Record<string, string>> = {
  market: "Headphones and speakers: compare, cart, promo codes, returns.",
  air: "Fares, seats and bags; change or cancel a trip.",
  stays: "Small hotels: rooms, rate plans, dates and cancellations.",
  tables: "Restaurant tables: deposits, occasions and the waitlist.",
  tickets: "Films and live events: seat maps, holds, exchanges.",
  care: "Clinicians, visit costs, appointments and refills.",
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
