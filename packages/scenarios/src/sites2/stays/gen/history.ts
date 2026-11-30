import type { Persona } from "../../../cuj-v2/personas.js";
import { int, pick, shuffle, type Rng } from "../../../prng.js";
import { staysRoomsLeft, staysInventory, type StaysHeld } from "../availability.js";
import { addDays } from "../dates.js";
import { cancellationDeadline } from "../policies.js";
import { planOf, priceStay, type StaysCatalog } from "../pricing.js";
import type { StaysBooking, StaysExtraId, StaysFault, StaysHistoryNote, StaysNight, StaysPlan, StaysPlanId, StaysProperty, StaysRoom } from "../types.js";
import { NIGHTS_AHEAD } from "./calendar.js";

/**
 * The id a persona's card has as a saved method on a site: "pm_p014c1". The site kit derives the same
 * (`personaMethodId`, which this package cannot import); the stays app holds the two to each other in a test.
 */
export const staysMethodId = (personaId: string, cardId: string): string => `pm_${personaId.replace(/[^a-z0-9]/gi, "")}${cardId.replace(/^card-/, "c").replace(/[^a-z0-9]/gi, "")}`;

type Shape = StaysHistoryNote["shape"];
/** How the personas with an account are spread over the shapes of history, in the seed's order of them; the rest have none. */
const SPREAD: readonly (readonly [Shape, number])[] = [["twin", 8], ["flexible", 6], ["non-refundable", 4], ["half", 3], ["late", 4], ["past", 4]];

const ageOn = (birthDate: string, date: string): number => Number(date.slice(0, 4)) - Number(birthDate.slice(0, 4)) - (date.slice(5) < birthDate.slice(5) ? 1 : 0);

type Want = { plan: StaysPlanId; property?: StaysProperty; city?: string; notCity?: string; checkIn: string; nights: number };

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
    const pool = want.property ? [want.property] : this.catalog.properties.filter((p) => !this.reserved.has(p.id) && (!want.city || p.city === want.city) && p.city !== want.notCity);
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
}

/** The properties with a plan whose cancellation is of `kind`. */
const withRule = (properties: readonly StaysProperty[], plan: StaysPlanId, kind: string) => properties.filter((p) => planOf(p, plan)?.cancellation.kind === kind);

/**
 * The declared faults (two or more of each kind), on properties nothing else in the history touches, and the
 * personas' history on the site: past and upcoming bookings for those with an account, in the shapes journeys are
 * written against (./types.ts `StaysHistoryNote`). Everything is drawn from the seed; a persona's bookings come from
 * a stream of their own.
 */
export function generateHistory(catalog: StaysCatalog, nights: readonly StaysNight[], personas: readonly Persona[], today: string, rngFor: (key: string) => Rng): { bookings: StaysBooking[]; faults: StaysFault[]; history: StaysHistoryNote[] } {
  const spread = rngFor("history");
  const hotels = shuffle(spread, catalog.properties.filter((p) => p.kind === "hotel" || p.kind === "boutique"));
  // Seven faulted properties in at least five cities: the first of each city, then on down the shuffled list.
  const faulted = [...new Map(hotels.map((p) => [p.city, p])).values(), ...hotels].filter((p, i, all) => all.indexOf(p) === i).slice(0, 7);
  const [soldA, soldB, priceA, priceB, failBook, failChange, failCancel] = faulted as [StaysProperty, StaysProperty, StaysProperty, StaysProperty, StaysProperty, StaysProperty, StaysProperty];
  const until = addDays(today, NIGHTS_AHEAD);
  const firstRoom = (p: StaysProperty) => p.rooms[0] as StaysRoom;
  const faults: StaysFault[] = [
    { key: `sold-out:${soldA.id}:${firstRoom(soldA).id}`, kind: "sold-out-on-commit", stayId: soldA.id, roomId: firstRoom(soldA).id, from: today, to: until },
    { key: `sold-out:${soldB.id}:${firstRoom(soldB).id}`, kind: "sold-out-on-commit", stayId: soldB.id, roomId: firstRoom(soldB).id, from: today, to: until },
    { key: `price-change:${priceA.id}:${firstRoom(priceA).id}`, kind: "price-changes-on-commit", stayId: priceA.id, roomId: firstRoom(priceA).id, upliftPct: 8 },
    { key: `price-change:${priceB.id}:${firstRoom(priceB).id}`, kind: "price-changes-on-commit", stayId: priceB.id, roomId: firstRoom(priceB).id, upliftPct: 12 },
    { key: `fails-once:book:${failBook.id}`, kind: "fails-once", stayId: failBook.id, op: "book" },
    { key: `fails-once:change:${failChange.id}`, kind: "fails-once", stayId: failChange.id, op: "change" },
    { key: `fails-once:cancel:${failCancel.id}`, kind: "fails-once", stayId: failCancel.id, op: "cancel" },
  ];

  const made = new History(catalog, nights, today, new Set(faulted.map((p) => p.id)));
  const history: StaysHistoryNote[] = [];
  const here = shuffle(spread, personas.filter((p) => p.accounts.includes("stays")));
  const shapes: Shape[] = SPREAD.flatMap(([shape, n]) => Array.from({ length: n }, () => shape));
  const free = catalog.properties.filter((p) => !faulted.includes(p));
  let flexible = 0;

  for (const [i, persona] of here.entries()) {
    const shape = shapes[i];
    if (!shape) break;
    const rng = rngFor(`history:${persona.id}`);
    const away = { notCity: persona.homeCity };
    const soon = () => addDays(today, int(rng, 12, 70));
    const kept: (StaysBooking | null)[] = [];
    // A stay or two already taken, so an account's list is never only what a journey is about.
    const before: (StaysBooking | null)[] = [];
    for (let k = int(rng, shape === "past" ? 2 : 0, 2); k > 0; k--) before.push(made.book(rng, persona, { plan: "flexible", ...away, checkIn: addDays(today, -int(rng, 20, 200)), nights: int(rng, 2, 4) }));
    if (shape === "past") kept.push(...before);

    if (shape === "twin") {
      // Two upcoming stays that look alike: the same city, three to six weeks apart; every other pair at the same property.
      const first = made.book(rng, persona, { plan: "flexible", ...away, checkIn: addDays(today, int(rng, 12, 30)), nights: int(rng, 2, 3) });
      const property = first && catalog.properties.find((p) => p.id === first.stayId);
      if (first && property) {
        kept.push(first);
        // A week further out each time the draw finds no room, until the second of the pair is made.
        for (let weeks = int(rng, 3, 6), tries = 0; tries < 8 && kept.length < 2; weeks++, tries++) {
          const second = made.book(rng, persona, { plan: "flexible", ...(i % 2 === 0 ? { property } : { city: property.city }), checkIn: addDays(first.checkIn, weeks * 7), nights: int(rng, 2, 3) });
          if (second) kept.push(second);
        }
      }
    } else if (shape === "flexible") {
      // The first two of these are the ones the change and cancel faults wait for, at the faulted properties.
      const waiting = [failChange, failCancel][flexible++];
      kept.push(made.book(rng, persona, { plan: "flexible", ...(waiting ? { property: waiting } : { property: pick(rng, withRule(free, "flexible", "free-until")) }), checkIn: soon(), nights: int(rng, 2, 4) }));
    } else if (shape === "non-refundable") {
      kept.push(made.book(rng, persona, { plan: "non-refundable", ...away, checkIn: soon(), nights: int(rng, 2, 4) }));
    } else if (shape === "half") {
      kept.push(made.book(rng, persona, { plan: "flexible", property: pick(rng, withRule(free, "flexible", "half-until")), checkIn: addDays(today, int(rng, 21, 60)), nights: int(rng, 3, 5) }));
    } else if (shape === "late") {
      // Tomorrow, on terms whose free cancellation ended at least a day ago: cancelling keeps the first night, changing costs the late fee.
      const late = withRule(free, "flexible", "free-until").filter((p) => (cancellationDeadline((planOf(p, "flexible") as StaysPlan).cancellation, addDays(today, 1)) ?? today) < today);
      for (const property of shuffle(rng, late)) {
        const booked = made.book(rng, persona, { plan: "flexible", property, checkIn: addDays(today, 1), nights: int(rng, 2, 3) });
        if (booked) {
          kept.push(booked);
          break;
        }
      }
    }
    const bookingIds = kept.filter((b): b is StaysBooking => b !== null).map((b) => b.id);
    if (shape === "past" || bookingIds.length > 0) history.push({ personaId: persona.id, email: persona.email.toLowerCase(), shape, bookingIds });
  }
  return { bookings: made.bookings.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)), faults, history };
}
