import { tablesRules as rules, type TablesTypes as T } from "@benchme/scenarios";
import { plural } from "@benchme/site-ui";
import { usd, day } from "./words.js";

/**
 * The guide's collections: the rows of the home page and the pages they open (/collections/<slug>). Each is a
 * registered entry that says what it is and how it picks from the restaurants as kept; a new one is a new entry.
 * What a collection lists is the site's own search (`searchRestaurants`), narrowed by the rows' facts.
 */
export interface Collection {
  slug: string;
  eyebrow: string;
  title: string;
  intro(today: string): string;
  /** The search the collection runs: with a date, time and party for one that is about tonight. */
  query(today: string): rules.RestaurantQuery;
  /** Whether a restaurant belongs, and the line its card carries instead of its description. */
  pick(row: T.Restaurant, today: string): { note: string } | null;
}

const TONIGHT = "19:30";

function tasting(row: T.Restaurant): { note: string } | null {
  const menu = row.setMenus.find((m) => m.kind === "tasting");
  return menu ? { note: `${menu.name}: ${plural(menu.courses, "course")}, ${usd(menu.pricePerPerson)} a person${menu.pairing ? `, ${menu.pairing.name} ${usd(menu.pairing.pricePerPerson)}` : ""}` } : null;
}

function groups(row: T.Restaurant): { note: string } | null {
  const { maxOnlineParty, privateDining } = row.policy;
  if (maxOnlineParty < 10 && !privateDining) return null;
  return { note: `Books up to ${maxOnlineParty} online${privateDining ? `; private dining for up to ${privateDining.maxParty}` : ""}` };
}

function terrace(row: T.Restaurant, today: string): { note: string } | null {
  const area = row.areas.find((a) => a.kind === "terrace");
  if (!area) return null;
  const roof = area.covered ? `${area.heated ? "Covered and heated" : "Covered"}, open all year` : area.opensOn && area.opensOn > today ? `Open to the sky, from ${day(area.opensOn)}` : "Open to the sky";
  return { note: `${area.name}: ${roof.charAt(0).toLowerCase()}${roof.slice(1)}${row.features.includes("dogs-on-terrace") ? ". Dogs welcome" : ""}` };
}

export const COLLECTIONS: readonly Collection[] = [
  {
    slug: "open-tonight",
    eyebrow: "Tonight",
    title: "Open tonight",
    intro: (today) => `Tables for two this evening, ${day(today)}, between half past six and half past eight.`,
    query: (today) => ({ date: today, time: TONIGHT, partySize: 2, availableOnly: true }),
    pick: () => ({ note: "" }),
  },
  {
    slug: "tasting-menus",
    eyebrow: "Worth the evening",
    title: "Tasting menus",
    intro: () => "Kitchens that cook you the season, course by course. Paid for when you book, with their own cancellation terms.",
    query: () => ({}),
    pick: tasting,
  },
  {
    slug: "groups",
    eyebrow: "Bring everyone",
    title: "Good for groups",
    intro: () => "Long tables booked online for ten, and rooms for more by private dining request.",
    query: () => ({}),
    pick: groups,
  },
  {
    slug: "terraces",
    eyebrow: "Outside",
    title: "Terraces",
    intro: () => "Tables in the open air: covered and heated ones all year, the rest from the start of their season.",
    query: () => ({}),
    pick: terrace,
  },
];

export const collectionOf = (slug: string): Collection | undefined => COLLECTIONS.find((c) => c.slug === slug);
export const TONIGHT_TIME = TONIGHT;
