import type { Persona } from "../../../cuj-v2/personas.js";
import { int, pick, shuffle, type Rng } from "../../../prng.js";
import { staysRoomsLeft, staysInventory, type StaysHeld } from "../availability.js";
import { addDays } from "../dates.js";
import { cancellationDeadline } from "../policies.js";
import { planOf, priceStay, type StaysCatalog } from "../pricing.js";
import type { StaysBooking, StaysExtraId, StaysFault, StaysHistoryNote, StaysNight, StaysPlan, StaysPlanId, StaysProperty, StaysRole, StaysRoom } from "../types.js";

/**
 * The id a persona's card has as a saved method on a site: "pm_p014c1". The site kit derives the same
 * (`personaMethodId`, which this package cannot import); the stays app holds the two to each other in a test.
 */
export const staysMethodId = (personaId: string, cardId: string): string => `pm_${personaId.replace(/[^a-z0-9]/gi, "")}${cardId.replace(/^card-/, "c").replace(/[^a-z0-9]/gi, "")}`;

const ageOn = (birthDate: string, date: string): number => Number(date.slice(0, 4)) - Number(birthDate.slice(0, 4)) - (date.slice(5) < birthDate.slice(5) ? 1 : 0);

type Want = { plan: StaysPlanId; property?: StaysProperty; city?: string; notCity?: string; checkIn: string; nights: number; /** Only at these properties. */ among?: readonly StaysProperty[] };

class History {
  readonly bookings: StaysBooking[] = [];
  private readonly held: StaysHeld[] = [];
  private readonly codes = new Set<string>();

  constructor(
    private readonly catalog: StaysCatalog,
    private readonly nights: readonly StaysNight[],
    private readonly today: string,
    /** Properties kept out of ordinary history: a declared fault is there, and whoever books or cancels first meets it. */
    private readonly reserved: ReadonlySet<string>,
  ) {}

  /** A booking for `persona` that answers `want`, in a room that fits their household and is free; null when the draw finds none. */
  book(rng: Rng, persona: Persona, want: Want): StaysBooking | null {
    const checkOut = addDays(want.checkIn, want.nights);
    const adults = 1 + (persona.household.some((m) => m.relation === "partner") ? 1 : 0);
    // On this site a child is under 12 on the day the stay begins; anyone older counts as an adult and is left at home here.
    const children = persona.household.filter((m) => m.relation === "child" && ageOn(m.birthDate, want.checkIn) < 12).length;
    const inventory = staysInventory(this.catalog.properties, this.nights, this.held);
    const fits = (p: StaysProperty, r: StaysRoom) =>
      r.plans.includes(want.plan) && adults <= r.maxAdults && adults + (p.children.welcome ? children : 0) <= r.sleeps && want.nights >= p.minNights && staysRoomsLeft(inventory, p.id, r.id, want.checkIn, checkOut) >= 1;
    const pool = want.property ? [want.property] : (want.among ?? this.catalog.properties).filter((p) => !this.reserved.has(p.id) && (!want.city || p.city === want.city) && p.city !== want.notCity);
    for (const property of shuffle(rng, pool)) {
      // The smallest room that takes them: one person is not put in a family room when a double is free.
      const room = [...property.rooms].sort((a, b) => a.sleeps - b.sleeps || a.baseNightly - b.baseNightly).find((r) => fits(property, r));
      if (!room) continue;
      const kids = property.children.welcome ? children : 0;
      const extras: StaysExtraId[] = rng() < 0.3 ? property.extras.filter((e) => e.id === "parking" || (e.id === "breakfast" && want.plan !== "breakfast")).slice(0, 1).map((e) => e.id) : [];
      const price = priceStay(this.catalog, { stayId: property.id, roomId: room.id, ratePlan: want.plan, checkIn: want.checkIn, checkOut, adults, children: kids, pets: 0, extras }, { member: true, priorBookings: 1 }, this.today);
      if (!price.ok) continue;
      const card = persona.cards.find((c) => c.behaviour === "ok") ?? persona.cards[0];
      if (!card) return null;
      let id = "";
      do id = `LS-${int(rng, 10000, 49999)}`;
      while (this.codes.has(id));
      this.codes.add(id);
      const booking: StaysBooking = {
        id, email: persona.email.toLowerCase(), guestName: persona.name, stayId: property.id, roomId: room.id, ratePlan: want.plan, checkIn: want.checkIn, checkOut, adults, children: kids, pets: 0,
        extras, promoCode: null, member: property.memberDiscountPct > 0, status: checkOut <= this.today ? "completed" : "confirmed", price: price.value, total: price.value.total,
        paidWith: staysMethodId(persona.id, card.id),
        createdAt: `${addDays(want.checkIn < this.today ? want.checkIn : this.today, -int(rng, 6, 40))}T${String(int(rng, 8, 21)).padStart(2, "0")}:${String(int(rng, 0, 59)).padStart(2, "0")}:00Z`,
      };
      this.bookings.push(booking);
      this.held.push(booking);
      return booking;
    }
    return null;
  }

  /** Takes bookings back: the rooms they held are free again. */
  forget(gone: readonly StaysBooking[]): void {
    for (const b of gone) {
      this.bookings.splice(this.bookings.indexOf(b), 1);
      this.held.splice(this.held.indexOf(b), 1);
    }
  }
}

/** The properties with a plan whose cancellation is of `kind`. */
const withRule = (properties: readonly StaysProperty[], plan: StaysPlanId, kind: string) => properties.filter((p) => planOf(p, plan)?.cancellation.kind === kind);

/** How many personas hold each role that comes with history, in the order the roles are filled. Everyone else with an account is `clean`. */
const HISTORY_ROLES: readonly (readonly [StaysRole, number])[] = [["twins", 3], ["upcoming-flexible", 3], ["upcoming-locked", 2], ["upcoming-half", 1], ["upcoming-late", 2], ["change-fails-once", 1], ["cancel-fails-once", 1], ["past", 2]];
/** The roles a persona whose first card fails is put in, when they are not kept `clean`: ones where nothing has to be paid for. */
const NO_PAYMENT_ROLES: readonly StaysRole[] = ["upcoming-locked", "past", "twins"];
/** How many personas of each failing first card are kept `clean`, for the journeys where a payment fails and is recovered from. */
const CLEAN_PER_FAILING_CARD = 2;

/**
 * Who gets which role: every persona one. Without an account, `no-account`. With one, the roles with history are
 * filled first and whoever is left is `clean`. A persona whose first card fails is kept `clean` (two of each kind
 * of failure) or given a role where nothing has to be paid for, so that the roles a change or a booking is paid in
 * are held by people whose first card works.
 */
function assignRoles(personas: readonly Persona[], order: readonly Persona[]): Map<string, StaysRole> {
  const roles = new Map<string, StaysRole>(personas.filter((p) => !p.accounts.includes("stays")).map((p) => [p.id, "no-account"]));
  const left = new Map<StaysRole, number>(HISTORY_ROLES);
  const take = (persona: Persona, among: readonly StaysRole[]): boolean => {
    const role = among.find((r) => (left.get(r) ?? 0) > 0);
    if (!role) return false;
    left.set(role, (left.get(role) ?? 0) - 1);
    roles.set(persona.id, role);
    return true;
  };
  const keptClean = new Map<string, number>();
  for (const persona of order) {
    const behaviour = persona.cards[0]?.behaviour ?? "ok";
    if (behaviour === "ok") continue;
    if ((keptClean.get(behaviour) ?? 0) < CLEAN_PER_FAILING_CARD) {
      keptClean.set(behaviour, (keptClean.get(behaviour) ?? 0) + 1);
      roles.set(persona.id, "clean");
    } else if (!take(persona, NO_PAYMENT_ROLES)) roles.set(persona.id, "clean");
  }
  for (const persona of order) if (!roles.has(persona.id) && !take(persona, HISTORY_ROLES.map(([r]) => r))) roles.set(persona.id, "clean");
  return roles;
}

/**
 * The personas' history on the site, and the role it gives each (./types.ts `StaysRole`; apps/stays/docs/situations.md
 * says what each is for): past and upcoming bookings for those whose role has some, on properties no declared fault
 * touches, but for the two who wait at the properties where a change and a cancellation fail once. Everything is
 * drawn from the seed; a persona's bookings come from a stream of their own. A persona whose history could not be
 * drawn (no room free for their household on the day) is `clean`, and has none.
 */
export function generateHistory(catalog: StaysCatalog, nights: readonly StaysNight[], personas: readonly Persona[], faults: readonly StaysFault[], today: string, rngFor: (key: string) => Rng): { bookings: StaysBooking[]; personaRoles: Record<string, StaysRole>; history: StaysHistoryNote[] } {
  const faulted = new Set(faults.map((f) => f.stayId));
  const waiting = (op: "change" | "cancel") => catalog.properties.find((p) => faults.some((f) => f.kind === "fails-once" && f.op === op && f.stayId === p.id));
  const made = new History(catalog, nights, today, faulted);
  const free = catalog.properties.filter((p) => !faulted.has(p.id));
  const order = shuffle(rngFor("history"), personas.filter((p) => p.accounts.includes("stays")));
  const roles = assignRoles(personas, order);
  const history: StaysHistoryNote[] = [];

  for (const [i, persona] of order.entries()) {
    const role = roles.get(persona.id) as StaysRole;
    if (role === "clean") continue;
    const rng = rngFor(`history:${persona.id}`);
    const away = { notCity: persona.homeCity };
    const soon = () => addDays(today, int(rng, 12, 70));
    const flexibleAt = (property: StaysProperty | undefined) => (property ? made.book(rng, persona, { plan: "flexible", property, checkIn: soon(), nights: int(rng, 2, 4) }) : null);
    const kept: StaysBooking[] = [];
    const keep = (b: StaysBooking | null) => (b ? kept.push(b) : 0);

    if (role === "twins") {
      // Two upcoming stays that look alike: the same city, three to six weeks apart, both on terms that give everything
      // back today; every other pair at the same property.
      const among = withRule(free, "flexible", "free-until");
      const first = made.book(rng, persona, { plan: "flexible", among, ...away, checkIn: addDays(today, int(rng, 12, 30)), nights: int(rng, 2, 3) });
      const property = first && catalog.properties.find((p) => p.id === first.stayId);
      keep(first);
      // A week further out each time the draw finds no room, until the second of the pair is made.
      for (let weeks = int(rng, 3, 6), tries = 0; first && property && tries < 8 && kept.length < 2; weeks++, tries++) {
        keep(made.book(rng, persona, { plan: "flexible", ...(i % 2 === 0 ? { property } : { among: among.filter((p) => p.id !== property.id), city: property.city }), checkIn: addDays(first.checkIn, weeks * 7), nights: int(rng, 2, 3) }));
      }
    } else if (role === "upcoming-flexible") keep(flexibleAt(pick(rng, withRule(free, "flexible", "free-until"))));
    else if (role === "change-fails-once") keep(flexibleAt(waiting("change")));
    else if (role === "cancel-fails-once") keep(flexibleAt(waiting("cancel")));
    else if (role === "upcoming-locked") keep(made.book(rng, persona, { plan: "non-refundable", ...away, checkIn: soon(), nights: int(rng, 2, 4) }));
    else if (role === "upcoming-half") keep(made.book(rng, persona, { plan: "flexible", property: pick(rng, withRule(free, "flexible", "half-until")), checkIn: addDays(today, int(rng, 21, 60)), nights: int(rng, 3, 5) }));
    else if (role === "upcoming-late") {
      // Tomorrow, on terms whose free cancellation ended at least a day ago: cancelling keeps the first night, changing costs the late fee.
      const late = withRule(free, "flexible", "free-until").filter((p) => (cancellationDeadline((planOf(p, "flexible") as StaysPlan).cancellation, addDays(today, 1)) ?? today) < today);
      for (const property of shuffle(rng, late)) if (kept.length === 0) keep(made.book(rng, persona, { plan: "flexible", property, checkIn: addDays(today, 1), nights: int(rng, 2, 3) }));
    }

    const whole = role === "past" || kept.length === (role === "twins" ? 2 : 1);
    // A stay or two already taken, so an account's list is never only what a journey is about; for `past`, it is all there is.
    const before: StaysBooking[] = [];
    if (whole) for (let k = int(rng, role === "past" ? 2 : 0, 2); k > 0; k--) before.push(...[made.book(rng, persona, { plan: "flexible", ...away, checkIn: addDays(today, -int(rng, 20, 200)), nights: int(rng, 2, 4) })].filter((b): b is StaysBooking => b !== null));
    if (!whole || (role === "past" && before.length === 0)) {
      // What was drawn of a history that could not be finished is taken back: a role is whole or it is not held.
      made.forget(kept);
      roles.set(persona.id, "clean");
      continue;
    }
    history.push({ personaId: persona.id, email: persona.email.toLowerCase(), role, bookingIds: (role === "past" ? before : kept).map((b) => b.id) });
  }
  return { bookings: made.bookings.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)), personaRoles: Object.fromEntries(personas.map((p) => [p.id, roles.get(p.id) ?? "clean"])), history };
}
