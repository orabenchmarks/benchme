import { describe, expect, it } from "vitest";
import { cujV2 } from "../../cuj-v2/index.js";
import { FAULT_KINDS } from "../../cuj-v2/faults.js";
import { generatePersonas } from "../../cuj-v2/personas.js";
import { CUJ2_WORLD } from "../../cuj-v2/world.js";
import { staysRows } from "./generate.js";
import { cancellationDeadline, planOf, priceStay, propertyOf, reviewStats, stayNights, staysInventory } from "./rules.js";
import { STAYS_AMENITIES, STAYS_KINDS, type StaysBooking, type StaysRows } from "./types.js";

const SEED = 4242;
const personas = generatePersonas(SEED);
const rows: StaysRows = staysRows(SEED, CUJ2_WORLD, personas);
const TODAY = CUJ2_WORLD.today;
const booking = (id: string): StaysBooking => rows.bookings.find((b) => b.id === id) as StaysBooking;

describe("the stays site's rows", () => {
  it("are the same for the same seed, differ for another, and are the scenario's own under `stays`", () => {
    expect(staysRows(SEED, CUJ2_WORLD, personas)).toEqual(rows);
    expect(staysRows(7, CUJ2_WORLD, generatePersonas(7)).properties.map((p) => p.name)).not.toEqual(rows.properties.map((p) => p.name));
    expect(cujV2.generate(SEED).stays).toEqual(rows);
  });

  it("hold 44 properties, seven or eight in every city of the world, of every kind, each in a neighbourhood of its city", () => {
    expect(rows.properties).toHaveLength(44);
    expect(new Set(rows.properties.map((p) => p.id)).size).toBe(44);
    expect(new Set(rows.properties.map((p) => p.name)).size).toBe(44);
    for (const city of CUJ2_WORLD.cities) {
      const here = rows.properties.filter((p) => p.city === city.name);
      expect([city.name, here.length >= 7 && here.length <= 8]).toEqual([city.name, true]);
      expect(new Set(here.map((p) => p.kind))).toEqual(new Set(STAYS_KINDS));
      for (const p of here) expect((city.neighbourhoods as readonly string[]).includes(p.neighbourhood)).toBe(true);
    }
  });

  it("give every property two to five room types, each sold on one to three of the property's plans, and a price for all of them", () => {
    for (const p of rows.properties) {
      expect([p.id, p.rooms.length >= 2 && p.rooms.length <= 5]).toEqual([p.id, true]);
      expect(new Set(p.rooms.map((r) => r.id)).size).toBe(p.rooms.length);
      expect(p.amenities.every((a) => (STAYS_AMENITIES as readonly string[]).includes(a))).toBe(true);
      for (const room of p.rooms) {
        expect(room.plans.length).toBeGreaterThanOrEqual(1);
        expect(room.maxAdults).toBeLessThanOrEqual(room.sleeps);
        for (const plan of room.plans) {
          expect(planOf(p, plan)).toBeDefined();
          const priced = priceStay(rows, { stayId: p.id, roomId: room.id, ratePlan: plan, checkIn: "2027-06-07", checkOut: "2027-06-09", adults: 1, children: 0, pets: 0, extras: [] }, { member: false, priorBookings: 0 }, TODAY);
          expect([p.id, room.id, plan, priced.ok]).toEqual([p.id, room.id, plan, true]);
        }
      }
      // The breakfast rate is the reason to take it: cheaper than adding breakfast to the flexible rate.
      const added = p.extras.find((e) => e.id === "breakfast")?.price;
      const onRate = planOf(p, "breakfast")?.breakfastPerAdult;
      if (onRate !== undefined) expect(onRate).toBeLessThan(added as number);
    }
  });

  it("say nothing on a property's page that its facts do not: an amenity named in the description is one it has", () => {
    const claims: [RegExp, (typeof STAYS_AMENITIES)[number]][] = [[/pool/, "pool"], [/spa /, "spa"], [/restaurant/, "restaurant"], [/garden/, "garden"], [/kitchen/, "kitchen"], [/parking/, "parking"]];
    for (const p of rows.properties) for (const [word, amenity] of claims) if (word.test(p.description.join(" "))) expect([p.id, amenity, p.amenities.includes(amenity)]).toEqual([p.id, amenity, true]);
    expect(rows.properties.every((p) => p.description.length === 2 && p.summary.length > 0 && p.highlights.length > 0)).toBe(true);
  });

  it("give every city a visitor tax and two events ahead, and name the nights rooms are short without ever asking for more rooms than there are", () => {
    expect(rows.cityTaxes.map((t) => t.city)).toEqual(CUJ2_WORLD.cities.map((c) => c.name));
    for (const city of CUJ2_WORLD.cities) expect(rows.events.filter((e) => e.city === city.name && e.from > TODAY && e.to >= e.from)).toHaveLength(2);
    expect(rows.nights.length).toBeGreaterThan(500);
    for (const n of rows.nights) {
      const room = propertyOf(rows, n.stayId)?.rooms.find((r) => r.id === n.roomId);
      expect(room && n.left >= 0 && n.left < room.count && n.date >= TODAY).toBe(true);
    }
    expect(rows.nights.some((n) => n.left === 0) && rows.nights.some((n) => n.left === 1)).toBe(true);
  });

  it("review every property, and no score is anything but the mean of the reviews under it", () => {
    for (const p of rows.properties) {
      const own = rows.reviews.filter((r) => r.stayId === p.id);
      expect(own.length).toBeGreaterThanOrEqual(8);
      expect(reviewStats(rows.reviews, p.id).score).toBe(Math.round((own.reduce((s, r) => s + r.rating, 0) / own.length) * 10) / 10);
      expect(own.every((r) => r.rating >= 1 && r.rating <= 10 && r.date < TODAY)).toBe(true);
    }
  });

  it("carry promo codes that work, one for a city of the world, and one already expired", () => {
    expect(rows.promos.map((p) => p.code)).toEqual(["SPRING10", "LONGSTAY40", "WELCOME25", expect.stringMatching(/^[A-Z]+15$/), "WINTER20"]);
    expect(rows.promos.filter((p) => p.validUntil < TODAY).map((p) => p.code)).toEqual(["WINTER20"]);
    const city = rows.promos[3]?.rules[0];
    expect(city?.kind === "city" && CUJ2_WORLD.cities.some((c) => c.name === city.city)).toBe(true);
  });
});

describe("the stays site's names", () => {
  it("are its own in the package: none is shadowed by an older site's export of the same name", async () => {
    const pkg: Record<string, unknown> = await import("../../index.js");
    const own: Record<string, unknown> = await import("./index.js");
    expect(Object.keys(own).filter((name) => pkg[name] !== own[name])).toEqual([]);
  });
});

describe("the declared faults", () => {
  it("are two or more of each kind, each on a property of its own that no other history touches", () => {
    for (const kind of FAULT_KINDS) expect(rows.faults.filter((f) => f.kind === kind).length).toBeGreaterThanOrEqual(2);
    expect(new Set(rows.faults.map((f) => f.key)).size).toBe(rows.faults.length);
    expect(new Set(rows.faults.map((f) => f.stayId)).size).toBe(rows.faults.length);
    for (const f of rows.faults) {
      const p = propertyOf(rows, f.stayId);
      expect(p).toBeDefined();
      if (f.kind !== "fails-once") expect(p?.rooms.some((r) => r.id === f.roomId)).toBe(true);
      const here = rows.bookings.filter((b) => b.stayId === f.stayId);
      // Only a change or a cancellation that fails once has someone waiting to make it: one upcoming booking, and nothing else.
      const waits = f.kind === "fails-once" && f.op !== "book";
      expect([f.key, here.filter((b) => b.status === "confirmed").length, here.length]).toEqual([f.key, waits ? 1 : 0, waits ? 1 : 0]);
    }
  });
});

describe("the personas' history", () => {
  it("belongs to personas with an account on the site, and to nobody else", () => {
    const here = new Set(personas.filter((p) => p.accounts.includes("stays")).map((p) => p.email));
    expect(rows.bookings.every((b) => here.has(b.email))).toBe(true);
    expect(rows.history.every((h) => here.has(h.email))).toBe(true);
    expect(new Set(rows.history.map((h) => h.personaId)).size).toBe(rows.history.length);
    // Some with an account have no history at all: a first booking is theirs to make.
    expect(here.size - new Set(rows.bookings.map((b) => b.email)).size).toBeGreaterThanOrEqual(3);
  });

  it("is in every shape journeys are written against, each booking there", () => {
    const count = (shape: string) => rows.history.filter((h) => h.shape === shape).length;
    expect([count("twin"), count("flexible"), count("non-refundable"), count("half"), count("late"), count("past")]).toEqual([8, 6, 4, 3, 4, 4]);
    for (const h of rows.history) for (const id of h.bookingIds) expect([h.personaId, booking(id)?.email]).toEqual([h.personaId, h.email]);
  });

  it("gives eight personas two upcoming stays that look alike: the same city, different dates, both still cancellable", () => {
    const twins = rows.history.filter((h) => h.shape === "twin");
    for (const h of twins) {
      expect(h.bookingIds).toHaveLength(2);
      const [a, b] = h.bookingIds.map(booking) as [StaysBooking, StaysBooking];
      expect([a.status, b.status]).toEqual(["confirmed", "confirmed"]);
      expect(propertyOf(rows, a.stayId)?.city).toBe(propertyOf(rows, b.stayId)?.city);
      expect(stayNights(a.checkIn, a.checkOut).some((n) => stayNights(b.checkIn, b.checkOut).includes(n))).toBe(false);
    }
    // Half at one property twice, half at two properties of one city.
    expect(twins.filter((h) => booking(h.bookingIds[0]!).stayId === booking(h.bookingIds[1]!).stayId).length).toBeGreaterThanOrEqual(2);
    expect(twins.filter((h) => booking(h.bookingIds[0]!).stayId !== booking(h.bookingIds[1]!).stayId).length).toBeGreaterThanOrEqual(2);
  });

  it("puts each shape on the terms its name says, on the right side of its deadline", () => {
    const one = (shape: string) => rows.history.filter((h) => h.shape === shape).map((h) => booking(h.bookingIds[0]!));
    const rule = (b: StaysBooking) => planOf(propertyOf(rows, b.stayId)!, b.ratePlan)!.cancellation;
    for (const b of one("flexible")) expect([rule(b).kind, TODAY <= (cancellationDeadline(rule(b), b.checkIn) as string)]).toEqual(["free-until", true]);
    for (const b of one("non-refundable")) expect([b.ratePlan, rule(b).kind]).toEqual(["non-refundable", "non-refundable"]);
    for (const b of one("half")) expect([rule(b).kind, TODAY <= (cancellationDeadline(rule(b), b.checkIn) as string)]).toEqual(["half-until", true]);
    for (const b of one("late")) expect([rule(b).kind, TODAY > (cancellationDeadline(rule(b), b.checkIn) as string), b.checkIn > TODAY]).toEqual(["free-until", true, true]);
    for (const h of rows.history.filter((x) => x.shape === "past")) expect(h.bookingIds.length > 0 && h.bookingIds.every((id) => booking(id).status === "completed")).toBe(true);
  });

  it("is priced by the site's own rules, paid with a card of the persona's that works, and never overbooks a room", () => {
    for (const b of rows.bookings) {
      const priced = priceStay(rows, { ...b, promoCode: null }, { member: true, priorBookings: 1 }, TODAY);
      expect(priced.ok && priced.value).toEqual(b.price);
      expect(b.total).toBe(b.price.total);
      const persona = personas.find((p) => p.email === b.email);
      const card = persona?.cards.find((c) => `pm_${persona.id.replace("-", "")}c${c.id.replace("card-", "")}` === b.paidWith);
      expect([b.id, card?.behaviour]).toEqual([b.id, "ok"]);
      expect([b.id, b.status]).toEqual([b.id, b.checkOut <= TODAY ? "completed" : "confirmed"]);
    }
    expect(new Set(rows.bookings.map((b) => b.id)).size).toBe(rows.bookings.length);
    // With every booking counted, each still has the room it sleeps in: no night is below zero before the floor.
    for (const b of rows.bookings.filter((x) => x.status === "confirmed")) {
      const others = staysInventory(rows.properties, rows.nights, rows.bookings.filter((x) => x.id !== b.id));
      for (const night of stayNights(b.checkIn, b.checkOut)) expect([b.id, night, others.left(b.stayId, b.roomId, night) >= 1]).toEqual([b.id, night, true]);
    }
  });
});
