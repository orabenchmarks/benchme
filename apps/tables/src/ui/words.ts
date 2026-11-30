import { tablesRules as rules, type TablesTypes as T } from "@benchme/scenarios";
import { esc, money, plural, type Html } from "@benchme/site-ui";

/** How the site says its rows: the names of things, money, days and times, as every page prints them. */

export const CUISINE: Readonly<Record<T.Cuisine, string>> = {
  italian: "Italian",
  french: "French",
  japanese: "Japanese",
  indian: "Indian",
  mexican: "Mexican",
  greek: "Greek",
  thai: "Thai",
  lebanese: "Lebanese",
  seafood: "Seafood",
  steakhouse: "Steakhouse",
  spanish: "Spanish",
  "plant-based": "Plant-based",
};

export const DIETARY: Readonly<Record<T.Dietary, string>> = {
  "vegan-menu": "Vegan menu",
  "vegetarian-menu": "Vegetarian menu",
  "coeliac-safe": "Coeliac-safe kitchen",
  halal: "Halal",
  "nut-free-on-request": "Nut-free on request",
};

export const FEATURE: Readonly<Record<T.Feature, { label: string; icon: string }>> = {
  terrace: { label: "Terrace", icon: "sun" },
  "private-room": { label: "Private room", icon: "door" },
  "step-free": { label: "Step-free access", icon: "accessible" },
  "high-chairs": { label: "High chairs", icon: "child" },
  "dogs-on-terrace": { label: "Dogs on the terrace", icon: "paw" },
  waterfront: { label: "On the water", icon: "pool" },
  "live-music": { label: "Live music", icon: "sparkle" },
  "open-kitchen": { label: "Open kitchen", icon: "pan" },
};

export const AREA: Readonly<Record<T.AreaKind, { label: string; icon: string }>> = {
  "dining-room": { label: "Dining room", icon: "utensils" },
  terrace: { label: "Terrace", icon: "sun" },
  bar: { label: "Bar", icon: "glass" },
  counter: { label: "Chef's counter", icon: "pan" },
  "private-room": { label: "Private room", icon: "door" },
};

export const OCCASION: Readonly<Record<T.Occasion, string>> = { birthday: "Birthday", anniversary: "Anniversary", "date-night": "Date night", business: "Business meal", celebration: "Celebration" };

export const DRESS: Readonly<Record<T.DressCode, string>> = { casual: "Casual", "smart-casual": "Smart casual", "jacket-required": "Jacket required" };

export const COURSE: Readonly<Record<T.Course, string>> = { starter: "Starters", main: "Mains", side: "Sides", dessert: "Desserts" };

export const SUITS: Readonly<Record<T.DishSuits, { mark: string; label: string }>> = {
  vegan: { mark: "VG", label: "Vegan" },
  vegetarian: { mark: "V", label: "Vegetarian" },
  coeliac: { mark: "GF", label: "Coeliac-safe" },
  halal: { mark: "H", label: "Halal" },
};

export const WEEKDAY: Readonly<Record<T.Weekday, string>> = { monday: "Monday", tuesday: "Tuesday", wednesday: "Wednesday", thursday: "Thursday", friday: "Friday", saturday: "Saturday", sunday: "Sunday" };

export const STATUS: Readonly<Record<T.ReservationStatus, { label: string; tone: "ok" | "neutral" | "error" | "warn" }>> = {
  confirmed: { label: "Confirmed", tone: "ok" },
  cancelled: { label: "Cancelled", tone: "error" },
  completed: { label: "Completed", tone: "neutral" },
  "no-show": { label: "Missed", tone: "warn" },
};

export const DEPOSIT_REASON: Readonly<Record<T.DepositTrigger, string>> = {
  "party-size": "for a party of this size",
  "prime-time": "for a table at a busy hour",
  area: "for this part of the room",
};

const cap = (s: string): string => `${s[0]?.toUpperCase() ?? ""}${s.slice(1)}`;
export const sentence = (message: string): string => `${cap(message)}${/[.!?]$/.test(message) ? "" : "."}`;

/** "$$" with the rest of the four dimmed: a price band as a guide prints it. */
export const priceBand = (band: number): Html => `<span class="tt-band" aria-label="Price band ${band} of 4">${"$".repeat(band)}<span aria-hidden="true">${"$".repeat(Math.max(0, 4 - band))}</span></span>`;

/** A rating out of five, with how many reviews it is the mean of. */
export const rating = (value: number, reviews?: number): Html =>
  `<span class="tt-rating"><span class="tt-rating__star" aria-hidden="true">★</span><span class="tt-rating__value" aria-label="Rated ${value.toFixed(1)} out of 5">${value.toFixed(1)}</span>${reviews !== undefined ? `<span class="tt-rating__count">(${reviews.toLocaleString("en-US")})</span>` : ""}</span>`;

export const usd = (n: number): string => money(n, { cents: !Number.isInteger(n) });
export const usdCents = (n: number): string => money(n, { cents: true });

/** "Friday 12 March". */
export const day = (date: string): string => rules.sayDate(date);
/** "Fri 12 Mar". */
export function shortDay(date: string): string {
  const [w, d, m] = rules.sayDate(date).split(" ");
  return `${(w ?? "").slice(0, 3)} ${d ?? ""} ${(m ?? "").slice(0, 3)}`;
}
/** "Thursday 11 March at 19:30", from an instant of the world's one zone. */
export function instant(iso: string): string {
  const [date, rest] = iso.split("T");
  return `${day(date ?? "")} at ${(rest ?? "").slice(0, 5)}`;
}
/** A table's end time: "24:30" is half past midnight that night. */
export const clock = (time: string): string => (Number(time.slice(0, 2)) >= 24 ? `${String(Number(time.slice(0, 2)) - 24).padStart(2, "0")}${time.slice(2)}` : time);

/** "a table for 4", "two tables pushed together (4 and 2)". */
export function tablesLine(tables: readonly number[]): string {
  if (tables.length <= 1) return `a table for ${tables[0] ?? 0}`;
  return `${tables.length === 2 ? "two" : String(tables.length)} tables pushed together (${tables.join(" and ")} seats)`;
}

/** "4 guests, 1 of them a child". */
export function partyLine(partySize: number, children: number): string {
  return `${plural(partySize, "guest")}${children > 0 ? `, ${children === 1 ? "one" : children} of them ${children === 1 ? "a child" : "children"}` : ""}`;
}

/** "2 hours 30 minutes". */
export function span(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h ? plural(h, "hour") : "", m ? `${m} minutes` : ""].filter(Boolean).join(" ");
}

export const attr = (s: string): string => esc(s);
