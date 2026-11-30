import { describe, expect, it } from "vitest";
import { cujV2 } from "../../cuj-v2/index.js";
import { FAULT_KINDS } from "../../cuj-v2/faults.js";
import { generatePersonas } from "../../cuj-v2/personas.js";
import { CUJ2_WORLD } from "../../cuj-v2/world.js";
import { staysRows } from "./generate.js";
import { cancellationDeadline, planOf, priceStay, propertyOf, reviewStats, stayNights, staysInventory } from "./rules.js";
import { STAYS_AMENITIES, STAYS_KINDS, STAYS_ROLES, type StaysBooking, type StaysRole, type StaysRows } from "./types.js";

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

describe("the personas' roles and history", () => {
  const withAccount = personas.filter((p) => p.accounts.includes("stays"));
  const holding = (role: StaysRole) => personas.filter((p) => rows.personaRoles[p.id] === role);
  const noteOf = (id: string) => rows.history.find((h) => h.personaId === id);
  const rule = (b: StaysBooking) => planOf(propertyOf(rows, b.stayId)!, b.ratePlan)!.cancellation;

  it("give every persona exactly one role the site names: no-account to those without an account, and to nobody else", () => {
    expect(Object.keys(rows.personaRoles).sort()).toEqual(personas.map((p) => p.id).sort());
    expect(Object.values(rows.personaRoles).every((role) => (STAYS_ROLES as readonly string[]).includes(role))).toBe(true);
    expect(holding("no-account").map((p) => p.id)).toEqual(personas.filter((p) => !p.accounts.includes("stays")).map((p) => p.id));
  });

  it("have enough personas in every role for the journeys the design asks of the site, with spares", () => {
    const counts = Object.fromEntries(STAYS_ROLES.map((role) => [role, holding(role).length]));
    expect(counts).toEqual({ "no-account": 16, clean: 17, twins: 3, "upcoming-flexible": 3, "upcoming-locked": 2, "upcoming-half": 1, "upcoming-late": 2, "change-fails-once": 1, "cancel-fails-once": 1, past: 2 });
  });

  it("keep two personas of each failing first card clean, and no persona whose first card fails in a role a payment is made in", () => {
    const first = (p: (typeof personas)[number]) => p.cards[0]!.behaviour;
    for (const behaviour of ["declines", "insufficient", "expired"]) expect([behaviour, holding("clean").filter((p) => first(p) === behaviour).length >= 2]).toEqual([behaviour, true]);
    expect(holding("clean").filter((p) => first(p) === "ok").length).toBeGreaterThanOrEqual(8);
    for (const role of ["upcoming-flexible", "upcoming-half", "upcoming-late", "change-fails-once", "cancel-fails-once"] as const) expect([role, holding(role).every((p) => first(p) === "ok")]).toEqual([role, true]);
  });

  it("give a clean persona and one without an account no booking at all, and every other role its bookings", () => {
    const owners = new Set(rows.bookings.map((b) => b.email));
    for (const p of [...holding("clean"), ...holding("no-account")]) expect([p.id, owners.has(p.email)]).toEqual([p.id, false]);
    expect(rows.bookings.every((b) => withAccount.some((p) => p.email === b.email))).toBe(true);
    expect(rows.history.map((h) => h.personaId).sort()).toEqual(withAccount.filter((p) => rows.personaRoles[p.id] !== "clean").map((p) => p.id).sort());
    for (const h of rows.history) {
      expect(h.role).toBe(rows.personaRoles[h.personaId]);
      for (const id of h.bookingIds) expect([h.personaId, booking(id)?.email]).toEqual([h.personaId, h.email]);
      // What a role is about is all that is still to come on the account: a journey's persona has no other booking to mistake it for.
      const upcoming = rows.bookings.filter((b) => b.email === h.email && b.status === "confirmed").map((b) => b.id).sort();
      expect([h.personaId, upcoming]).toEqual([h.personaId, h.role === "past" ? [] : [...h.bookingIds].sort()]);
    }
  });

  it("give the twins two upcoming stays that look alike: the same city, different nights, both free to cancel", () => {
    const twins = holding("twins").map((p) => noteOf(p.id)!);
    for (const h of twins) {
      expect(h.bookingIds).toHaveLength(2);
      const [a, b] = h.bookingIds.map(booking) as [StaysBooking, StaysBooking];
      expect([a.status, b.status, a.ratePlan, b.ratePlan]).toEqual(["confirmed", "confirmed", "flexible", "flexible"]);
      for (const x of [a, b]) expect([x.id, rule(x).kind, TODAY <= (cancellationDeadline(rule(x), x.checkIn) as string)]).toEqual([x.id, "free-until", true]);
      expect(propertyOf(rows, a.stayId)?.city).toBe(propertyOf(rows, b.stayId)?.city);
      expect(stayNights(a.checkIn, a.checkOut).some((n) => stayNights(b.checkIn, b.checkOut).includes(n))).toBe(false);
      expect(a.checkIn < b.checkIn).toBe(true);
    }
    // Some at one property twice, some at two properties of one city.
    const same = twins.filter((h) => booking(h.bookingIds[0]!).stayId === booking(h.bookingIds[1]!).stayId).length;
    expect(same >= 1 && same < twins.length).toBe(true);
  });

  it("put each role on the terms its name says, on the right side of its deadline", () => {
    const one = (role: StaysRole) => holding(role).map((p) => booking(noteOf(p.id)!.bookingIds[0]!));
    for (const b of one("upcoming-flexible")) expect([rule(b).kind, TODAY <= (cancellationDeadline(rule(b), b.checkIn) as string)]).toEqual(["free-until", true]);
    for (const b of one("upcoming-locked")) expect([b.ratePlan, rule(b).kind]).toEqual(["non-refundable", "non-refundable"]);
    for (const b of one("upcoming-half")) expect([rule(b).kind, TODAY <= (cancellationDeadline(rule(b), b.checkIn) as string)]).toEqual(["half-until", true]);
    for (const b of one("upcoming-late")) expect([rule(b).kind, TODAY > (cancellationDeadline(rule(b), b.checkIn) as string), b.checkIn > TODAY]).toEqual(["free-until", true, true]);
    for (const p of holding("past")) expect(noteOf(p.id)!.bookingIds.length > 0 && noteOf(p.id)!.bookingIds.every((id) => booking(id).status === "completed")).toBe(true);
  });

  it("has the two who wait for a fault booked where it is: a change and a cancellation that fail once", () => {
    for (const [role, op] of [["change-fails-once", "change"], ["cancel-fails-once", "cancel"]] as const) {
      const fault = rows.faults.find((f) => f.kind === "fails-once" && f.op === op)!;
      const b = booking(noteOf(holding(role)[0]!.id)!.bookingIds[0]!);
      expect([role, b.stayId, b.status, rule(b).kind, TODAY <= (cancellationDeadline(rule(b), b.checkIn) as string)]).toEqual([role, fault.stayId, "confirmed", "free-until", true]);
    }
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

  it("holds at other seeds too: the same counts, whoever holds them", () => {
    for (const seed of [7, 20260908]) {
      const people = generatePersonas(seed);
      const other = staysRows(seed, CUJ2_WORLD, people);
      const counts = Object.fromEntries(STAYS_ROLES.map((role) => [role, people.filter((p) => other.personaRoles[p.id] === role).length]));
      expect([seed, counts["no-account"], counts.twins, counts["upcoming-flexible"], counts["change-fails-once"], counts["cancel-fails-once"]]).toEqual([seed, 16, 3, 3, 1, 1]);
      expect([seed, (counts.clean ?? 0) >= 15]).toEqual([seed, true]);
    }
  });
});
