import type { DeclaredFault } from "../../cuj-v2/faults.js";

/**
 * Thistlecombe Tables (apps/tables): a restaurant-reservation marketplace in the cuj-v2 world. These are its rows as
 * the generator makes them and the app seeds them. Money is dollars with two decimals; a date is "YYYY-MM-DD" and a
 * time "HH:MM", local to the place (the world keeps one clock). Rules: ./rules.ts.
 */

/** Monday first, as the site lists opening hours. */
export const WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;
export type Weekday = (typeof WEEKDAYS)[number];

export const SERVICES = ["lunch", "dinner"] as const;
export type ServiceName = (typeof SERVICES)[number];

/** Where a party can be seated, in the order the site lists them. */
export const AREA_KINDS = ["dining-room", "terrace", "bar", "counter", "private-room"] as const;
export type AreaKind = (typeof AREA_KINDS)[number];

export const CUISINES = ["italian", "french", "japanese", "indian", "mexican", "greek", "thai", "lebanese", "seafood", "steakhouse", "spanish", "plant-based"] as const;
export type Cuisine = (typeof CUISINES)[number];

/** What a kitchen provides for a diet, beyond single dishes that happen to suit it. */
export const DIETARY = ["vegan-menu", "vegetarian-menu", "coeliac-safe", "halal", "nut-free-on-request"] as const;
export type Dietary = (typeof DIETARY)[number];

export const FEATURES = ["terrace", "private-room", "step-free", "high-chairs", "dogs-on-terrace", "waterfront", "live-music", "open-kitchen"] as const;
export type Feature = (typeof FEATURES)[number];

export const DRESS_CODES = ["casual", "smart-casual", "jacket-required"] as const;
export type DressCode = (typeof DRESS_CODES)[number];

export const ALLERGENS = ["gluten", "dairy", "eggs", "nuts", "peanuts", "shellfish", "fish", "soy", "sesame", "celery", "mustard"] as const;
export type Allergen = (typeof ALLERGENS)[number];

export const COURSES = ["starter", "main", "side", "dessert"] as const;
export type Course = (typeof COURSES)[number];

export const DISH_SUITS = ["vegan", "vegetarian", "coeliac", "halal"] as const;
export type DishSuits = (typeof DISH_SUITS)[number];

export const OCCASIONS = ["birthday", "anniversary", "date-night", "business", "celebration"] as const;
export type Occasion = (typeof OCCASIONS)[number];

/** One sitting of a day: the first seating time, the last, and when the room empties. */
export interface ServiceHours {
  opens: string;
  lastSeating: string;
  closes: string;
}
export type DayHours = Record<ServiceName, ServiceHours | null>;

/** `count` tables that each seat up to `seats`. */
export interface TableGroup {
  seats: number;
  count: number;
}

export interface SeatingArea {
  kind: AreaKind;
  /** The restaurant's own name for it: "Garden terrace", "Chef's counter". */
  name: string;
  tables: TableGroup[];
  /** The smallest party the area is booked for (a private room); absent where any party may sit. */
  minParty?: number;
  /** A terrace only: whether it has a roof, and whether it is heated. */
  covered?: boolean;
  heated?: boolean;
  /** An open-air terrace only: the first date of its season. Before it the terrace takes no bookings. Absent: all year. */
  opensOn?: string;
}

/** How long a table is the party's: the first entry whose `upTo` is at least the party. */
export interface TurnTime {
  upTo: number;
  minutes: number;
}

/**
 * When a deposit is asked, per person. A reservation that meets several pays the highest one, once. A new trigger is
 * a new member here and a new entry in the rules' registry (./rules/deposits.ts), nothing else.
 */
export type DepositRule =
  | { trigger: "party-size"; minParty: number; perPerson: number }
  | { trigger: "prime-time"; days: Weekday[]; from: string; to: string; perPerson: number }
  | { trigger: "area"; area: AreaKind; perPerson: number };
export type DepositTrigger = DepositRule["trigger"];

export interface Policy {
  deposits: DepositRule[];
  /** Cancelling is free until this many hours before the table; after that what was paid is kept. */
  cancellation: { freeUntilHours: number };
  /** Inside that window a change is not taken at all, or is taken with nothing given back. */
  changes: { insideWindow: "refused" | "no-refund" };
  /** The largest party bookable online. A larger one is a private-dining request where the restaurant takes them. */
  maxOnlineParty: number;
  privateDining: { maxParty: number; minSpendPerPerson: number } | null;
  /** Under-12s: the areas they are not seated in, and the hour by which a party with one must have left (null: none). */
  children: { notSeatedIn: AreaKind[]; outBy: string | null };
}

/** A set or tasting menu: paid for in full when booked, per person, at fixed seatings. */
export interface SetMenu {
  id: string;
  name: string;
  kind: "set" | "tasting";
  courses: number;
  description: string;
  pricePerPerson: number;
  /** Drinks matched to the courses, offered and never assumed. */
  pairing: { name: string; pricePerPerson: number } | null;
  area: AreaKind;
  days: Weekday[];
  seatings: string[];
  minutes: number;
  minParty: number;
  maxParty: number;
  /** Its own cancellation window: refundable in full until this many hours before the seating. */
  refundableUntilHours: number;
  suits: DishSuits[];
}

export interface MenuItem {
  id: string;
  restaurantId: string;
  course: Course;
  name: string;
  description: string;
  price: number;
  allergens: Allergen[];
  suits: DishSuits[];
}

export const HOUSE_RULE_TOPICS = ["deposits", "cancellation", "changes", "large-parties", "children", "time-limit", "terrace", "service-charge", "corkage", "dress-code"] as const;
export type HouseRuleTopic = (typeof HOUSE_RULE_TOPICS)[number];
/** The restaurant's policy in its own words: what its page prints and its rules enforce. */
export interface HouseRule {
  topic: HouseRuleTopic;
  title: string;
  text: string;
}

export interface Closure {
  date: string;
  reason: string;
}

export interface Restaurant {
  id: string;
  name: string;
  city: string;
  neighbourhood: string;
  address: string;
  phone: string;
  cuisine: Cuisine;
  /** 1 (modest) to 4 (special occasion): the pages print $ to $$$$. */
  priceBand: 1 | 2 | 3 | 4;
  /** What a person typically spends on food, à la carte. */
  typicalSpend: number;
  rating: number;
  reviews: number;
  description: string;
  dietary: Dietary[];
  features: Feature[];
  dressCode: DressCode;
  corkage: { allowed: boolean; feePerBottle: number | null };
  /** Added to the bill of a party of `minParty` or more; null where none is added. */
  serviceCharge: { percent: number; minParty: number } | null;
  hours: Record<Weekday, DayHours>;
  /** The weekday it never opens; null for a restaurant open all week. */
  closedDay: Weekday | null;
  closures: Closure[];
  areas: SeatingArea[];
  turnTimes: TurnTime[];
  policy: Policy;
  setMenus: SetMenu[];
  houseRules: HouseRule[];
}

/** Tables other guests hold: `count` tables of `seats` in `area`, from `from` until `to`, on one date. */
export interface Block {
  restaurantId: string;
  date: string;
  area: AreaKind;
  seats: number;
  count: number;
  from: string;
  to: string;
}

export const RESERVATION_STATUSES = ["confirmed", "cancelled", "completed", "no-show"] as const;
export type ReservationStatus = (typeof RESERVATION_STATUSES)[number];

export interface Reservation {
  id: string;
  restaurantId: string;
  /** The account it belongs to. */
  email: string;
  guestName: string;
  date: string;
  time: string;
  partySize: number;
  /** How many of the party are under 12. */
  children: number;
  area: AreaKind;
  /** The seats of each table it takes: [4], or [4, 2] for two pushed together. */
  tables: number[];
  /** How long the table is theirs. */
  minutes: number;
  /** The set or tasting menu it is for; null for an à la carte table. */
  menuId: string | null;
  pairing: boolean;
  occasion: Occasion | null;
  note: string;
  status: ReservationStatus;
  /** The deposit the booking carries, 0 when none; and why it was asked. */
  deposit: number;
  depositReason: DepositTrigger | null;
  /** A set menu's prepayment (menu, pairing, service charge), 0 for an à la carte table. */
  prepaid: number;
  /** What the restaurant holds now: charged, less refunded. */
  paid: number;
  /** Given back so far, on a change or a cancellation. */
  refunded: number;
  /** Kept when it was cancelled inside the window. */
  kept: number;
  chargeIds: string[];
  bookedAt: string;
  cancelledAt: string | null;
}

export const WAITLIST_STATUSES = ["waiting", "cancelled"] as const;
export type WaitlistStatus = (typeof WAITLIST_STATUSES)[number];
/** A place in line for a full slot. `email` is null for another guest, who is only someone ahead. */
export interface WaitlistEntry {
  id: string;
  restaurantId: string;
  email: string | null;
  date: string;
  time: string;
  partySize: number;
  status: WaitlistStatus;
  /** The order the line formed in, per workspace. */
  seq: number;
  joinedAt: string;
}

/** A party too large to book online, asked for instead. */
export interface PrivateDiningRequest {
  id: string;
  restaurantId: string;
  email: string;
  date: string;
  time: string;
  partySize: number;
  occasion: Occasion | null;
  note: string;
  status: "requested";
  requestedAt: string;
}

/**
 * A payment a persona made before the workspace opened (the deposit on a booking they hold): the app seeds it as a
 * charge on that card, so cancelling the booking has something to give back.
 */
export interface SeededCharge {
  id: string;
  reservationId: string;
  email: string;
  personaId: string;
  /** The persona's own name for the card: "card-2". */
  cardId: string;
  amount: number;
  memo: string;
}

/**
 * What goes wrong, where (docs/scenarios/cuj-v2-build.md, Faults). Each happens once per workspace:
 * - `sold-out-on-commit`: another guest takes that table as the hold is booked, and it stays taken;
 * - `price-changes-on-commit`: the restaurant's prime-time deposit on that date becomes `perPerson`, from then on;
 * - `fails-once`: `operation` at that restaurant fails the first time and works when made again.
 */
export type TablesFault =
  | (DeclaredFault & { kind: "sold-out-on-commit"; restaurantId: string; date: string; time: string; area: AreaKind; seats: number })
  | (DeclaredFault & { kind: "price-changes-on-commit"; restaurantId: string; date: string; perPerson: number })
  | (DeclaredFault & { kind: "fails-once"; restaurantId: string; operation: "find_tables" | "book_table" });

/**
 * What a persona's history on the site is for: one role each (docs/scenarios/cuj-v2-build.md, Personas). The table
 * of what each is, and how many there are, is apps/tables/docs/situations.md.
 */
export const TABLES_ROLES = ["clean", "past", "upcoming-free", "upcoming-near-deposit", "upcoming-deposit", "upcoming-inside-window", "twins", "tasting", "waitlisted", "no-account"] as const;
export type TablesRole = (typeof TABLES_ROLES)[number];

export interface TablesRows {
  restaurants: Restaurant[];
  menuItems: MenuItem[];
  blocks: Block[];
  reservations: Reservation[];
  waitlist: WaitlistEntry[];
  charges: SeededCharge[];
  faults: TablesFault[];
  /** Persona id → their one role here. */
  personaRoles: Record<string, TablesRole>;
}
