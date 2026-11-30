import { describe, expect, it } from "vitest";
import { FAULT_KINDS, cujV2, personasOn } from "../../cuj-v2/index.js";
import { ROLE_PLAN, firstCardFails, hasChild } from "./gen/roles.js";
import { insideFreeCancellation, isTripDisrupted, paidFor } from "./rules/cancel.js";
import { departureKey } from "./rules/index-of.js";
import { NO_SALES, availability, fareBucket, salesOf, takenSeats } from "./rules/inventory.js";
import { itinerariesOn } from "./rules/itineraries.js";
import { sumLines } from "./rules/pricing.js";
import { minutesUntil } from "./rules/status.js";
import { tripState } from "./rules/trip.js";
import { AIR_ROLES, type AirRole } from "./types.js";

const SEEDS = [1, 7, 4242, 99991];
const at = (seed: number) => {
  const all = cujV2.generate(seed);
  return { rows: all.air, personas: all.personas };
};
const worlds = SEEDS.map((seed) => ({ seed, ...at(seed) }));

describe("Tallowmere Air's rows", () => {
  it("are the same for the same seed, and differ between seeds", () => {
    expect(JSON.stringify(at(4242).rows)).toBe(JSON.stringify(worlds[2]!.rows));
    expect(JSON.stringify(worlds[0]!.rows.flights)).not.toBe(JSON.stringify(worlds[1]!.rows.flights));
  });

  it("carry the scenario's clock and sell the 120 days from its today", () => {
    const { rows } = worlds[2]!;
    expect(rows.clock).toEqual({ today: "2027-03-01", now: "2027-03-01T09:00:00Z" });
    expect(rows.window).toEqual({ first: "2027-03-01", last: "2027-06-28" });
    expect(rows.airline).toEqual({ name: "Tallowmere Air", code: "TM", loyalty: "Tallowmere Tailwind" });
  });

  describe.each(worlds)("at seed $seed", ({ rows, personas }) => {
    it("flies the world's six airports: nonstops from the hub to each, three nonstops that skip it, and a connection through it for every other pair", () => {
      expect(rows.airports.map((a) => a.code)).toEqual(["VLM", "OST", "QLH", "BNM", "TSL", "KRW"]);
      expect(rows.airports.filter((a) => a.hub).map((a) => a.code)).toEqual(["VLM"]);
      const date = "2027-03-10";
      const ways = (a: string, b: string) => {
        const all = itinerariesOn(rows, a, b, date);
        return `${all.some((it) => it.stops === 0) ? "nonstop" : ""}${all.some((it) => it.stops === 1) ? "+connection" : ""}`;
      };
      const pairs = rows.airports.flatMap((a) => rows.airports.filter((b) => b.code !== a.code).map((b) => [a.code, b.code] as const));
      const kinds = Object.fromEntries(pairs.map(([a, b]) => [`${a}-${b}`, ways(a, b)]));
      expect(pairs.filter(([a, b]) => a === "VLM" || b === "VLM").every(([a, b]) => kinds[`${a}-${b}`] === "nonstop")).toBe(true);
      expect(Object.entries(kinds).filter(([, k]) => k === "nonstop+connection").map(([pair]) => pair).sort()).toEqual(["KRW-TSL", "OST-QLH", "OST-TSL", "QLH-OST", "TSL-KRW", "TSL-OST"]);
      expect(Object.values(kinds).filter((k) => k === "+connection")).toHaveLength(14);
      expect(Object.values(kinds).filter((k) => k === "")).toEqual([]);
    });

    it("has days a flight does not run: a weekday a route is never flown, and dates taken off the schedule", () => {
      const toBrenmoor = rows.flights.filter((f) => f.destination === "BNM" || f.origin === "BNM");
      expect(toBrenmoor.every((f) => !f.days.includes(6))).toBe(true);
      expect(rows.departures.some((d) => toBrenmoor.some((f) => f.flightNumber === d.flightNumber) && new Date(`${d.date}T00:00:00Z`).getUTCDay() === 6)).toBe(false);
      expect(rows.planted.filter((p) => p.kind === "no-service").length).toBeGreaterThanOrEqual(8);
      const daily = rows.flights.find((f) => f.flightNumber === "TM101")!;
      const run = rows.departures.filter((d) => d.flightNumber === "TM101" && d.date >= rows.window.first).length;
      expect(daily.days).toEqual([1, 2, 3, 4, 5, 6, 7]);
      expect(run).toBeGreaterThanOrEqual(118);
      expect(run).toBeLessThanOrEqual(120);
    });

    it("never lands a flight after midnight, and numbers each flight once", () => {
      expect(rows.flights.every((f) => f.arrives > f.departs && f.arrives <= "23:00")).toBe(true);
      expect(new Set(rows.flights.map((f) => f.flightNumber)).size).toBe(rows.flights.length);
      expect(rows.flights.every((f) => /^TM\d{3}$/.test(f.flightNumber))).toBe(true);
    });

    it("never sells more seats than a cabin has, and sells some departures out", () => {
      for (const d of rows.departures) {
        const left = availability(rows, d.flightNumber, d.date, "economy", NO_SALES)!;
        expect(d.sold.economy).toBeLessThanOrEqual(left.capacity);
        expect(d.sold.economy).toBeGreaterThanOrEqual(0);
      }
      expect(rows.departures.filter((d) => availability(rows, d.flightNumber, d.date, "economy", NO_SALES)!.seatsLeft === 0).length).toBeGreaterThan(20);
    });

    it("gives every persona one role: no-account for the sixteen without one, and the plan's counts for the rest", () => {
      expect(Object.keys(rows.personaRoles).sort()).toEqual(personas.map((p) => p.id).sort());
      const here = new Set(personasOn(personas, "air").map((p) => p.id));
      const count = (role: AirRole) => personas.filter((p) => rows.personaRoles[p.id] === role).length;
      expect(personas.filter((p) => rows.personaRoles[p.id] === "no-account").map((p) => p.id)).toEqual(personas.filter((p) => !here.has(p.id)).map((p) => p.id));
      expect(Object.fromEntries(ROLE_PLAN.map((r) => [r.role, count(r.role)]))).toEqual(Object.fromEntries(ROLE_PLAN.map((r) => [r.role, r.count])));
      expect(ROLE_PLAN.reduce((sum, r) => sum + r.count, 0)).toBe(32);
      for (const role of Object.values(rows.personaRoles)) expect(AIR_ROLES).toContain(role);
    });

    it("puts first cards that fail where a recover journey needs them: several among the clean, and among those with a changeable trip", () => {
      const inRole = (role: AirRole) => personas.filter((p) => rows.personaRoles[p.id] === role);
      const clean = inRole("clean");
      expect(clean.filter(firstCardFails).length).toBeGreaterThanOrEqual(5);
      // And enough clean personas whose first card works, for the bookings that are not about a card.
      expect(clean.filter((p) => !firstCardFails(p)).length).toBeGreaterThanOrEqual(5);
      expect([...inRole("upcoming-flex"), ...inRole("upcoming-standard")].filter(firstCardFails).length).toBeGreaterThanOrEqual(2);
      expect(clean.filter(hasChild).length).toBeGreaterThanOrEqual(3);
      for (const p of clean) expect(rows.trips.filter((t) => t.email === p.email)).toEqual([]);
    });

    it("gives each role the history it is for", () => {
      const tripsOf = (role: AirRole) => personas.filter((p) => rows.personaRoles[p.id] === role).map((p) => rows.trips.filter((t) => t.email === p.email));
      const ahead = (role: AirRole) => tripsOf(role).map((trips) => trips.filter((t) => tripState(rows, t) === "upcoming"));
      for (const trips of ahead("upcoming-flex")) expect(trips.map((t) => t.fareFamily)).toEqual(["flex"]);
      for (const trips of ahead("upcoming-standard")) expect(trips.map((t) => t.fareFamily)).toEqual(["standard"]);
      // Locked: a Basic fare, booked more than 24 hours ago.
      for (const trips of ahead("upcoming-basic")) expect(trips.map((t) => [t.fareFamily, insideFreeCancellation(rows, t)])).toEqual([["basic", false]]);
      for (const trips of ahead("upcoming-fresh")) expect(trips.map((t) => insideFreeCancellation(rows, t))).toEqual([true]);
      for (const trips of ahead("twins")) {
        expect(trips).toHaveLength(2);
        expect(new Set(trips.map((t) => `${t.itineraries[0]!.origin}-${t.itineraries[0]!.destination}`)).size).toBe(1);
        expect(trips[0]!.itineraries[0]!.itineraryId).not.toBe(trips[1]!.itineraries[0]!.itineraryId);
      }
      for (const trips of ahead("disrupted")) expect(trips.map((t) => isTripDisrupted(rows, t))).toEqual([true]);
      for (const trips of ahead("imminent")) expect(trips.map((t) => minutesUntil(rows, t.itineraries[0]!) < 120)).toEqual([true]);
      for (const role of ["tier", "past"] as const) {
        for (const trips of tripsOf(role)) {
          expect(trips.length).toBeGreaterThanOrEqual(2);
          expect(trips.every((t) => tripState(rows, t) !== "upcoming")).toBe(true);
        }
      }
      expect(tripsOf("no-account").flat()).toEqual([]);
      // Fare families across the disrupted, so "whatever the fare" has a Basic fare to be about.
      expect(ahead("disrupted").flat().map((t) => t.fareFamily).sort()).toEqual(["basic", "flex", "standard"]);
    });

    it("books most trips outside the 24 hours and some inside, across fare families", () => {
      const ahead = rows.trips.filter((t) => tripState(rows, t) === "upcoming");
      const inside = ahead.filter((t) => insideFreeCancellation(rows, t));
      expect(inside.length).toBeGreaterThanOrEqual(3);
      expect(ahead.length - inside.length).toBeGreaterThan(inside.length * 2);
      expect(new Set(inside.map((t) => t.fareFamily)).size).toBeGreaterThanOrEqual(3);
    });

    it("prices every trip of the history by its lines, pays it with a seeded charge, and seats nobody twice", () => {
      for (const t of rows.trips) {
        expect(Math.round(t.total * 100)).toBe(sumLines(t.priceLines));
        expect(t.payments).toEqual([{ chargeId: `ch_seed_${t.id.toLowerCase()}`, amount: t.total, for: "booking" }]);
        expect(paidFor(t).transport).toBe(Math.round(t.itineraries.reduce((sum, it) => sum + it.fare + it.taxes, 0) * 100));
      }
      expect(rows.charges.map((c) => c.id).sort()).toEqual(rows.trips.map((t) => `ch_seed_${t.id.toLowerCase()}`).sort());
      for (const c of rows.charges) expect(personas.find((p) => p.id === c.personaId)?.cards.find((card) => card.id === c.cardId)?.behaviour).toBe("ok");
      expect(new Set(rows.trips.map((t) => t.id)).size).toBe(rows.trips.length);
      const held = rows.trips.filter((t) => t.status === "confirmed").flatMap((t) => t.passengers.flatMap((p) => p.seats.map((s) => `${departureKey(s.flightNumber, s.date)} ${s.seat}`)));
      expect(new Set(held).size).toBe(held.length);
      const sales = salesOf(rows.trips);
      for (const t of rows.trips) for (const p of t.passengers) for (const s of p.seats) expect(takenSeats(rows, s.flightNumber, s.date, sales).taken.has(s.seat)).toBe(false);
    });

    it("makes the tier's holders Gale members, and others members without it", () => {
      const tier = personas.filter((p) => rows.personaRoles[p.id] === "tier").map((p) => p.email);
      expect(rows.members.filter((m) => m.tier === "gale").map((m) => m.email).sort()).toEqual([...tier].sort());
      expect(rows.members.filter((m) => m.tier === "breeze").length).toBeGreaterThanOrEqual(3);
      expect(rows.members.every((m) => /^TW-\d{6}$/.test(m.memberNumber))).toBe(true);
      expect(rows.credits.length).toBeGreaterThanOrEqual(3);
    });

    it("declares at least two faults of each kind, each on a departure that is on its edge", () => {
      for (const kind of FAULT_KINDS) expect(rows.faults.filter((f) => f.kind === kind).length, kind).toBeGreaterThanOrEqual(2);
      expect(new Set(rows.faults.map((f) => f.key)).size).toBe(rows.faults.length);
      expect(new Set(rows.faults.map((f) => departureKey(f.flightNumber, f.date))).size).toBe(rows.faults.length);
      const sales = salesOf(rows.trips);
      for (const f of rows.faults) {
        const left = availability(rows, f.flightNumber, f.date, f.cabin, sales)!;
        const bucket = fareBucket(rows, f.flightNumber, f.date, f.cabin, 1, sales)!;
        if (f.kind === "sold-out-on-commit") expect([f.key, left.seatsLeft]).toEqual([f.key, f.seats]);
        if (f.kind === "price-changes-on-commit") expect([f.key, bucket.seatsLeftAtPrice, bucket.index < 3]).toEqual([f.key, f.seats, true]);
        if (f.kind === "fails-once") expect([f.key, f.seats, left.seatsLeft > 2]).toEqual([f.key, 0, true]);
        // No persona is booked on a fault's departure, and operations leaves it alone.
        expect(sales.tripSeats(f.flightNumber, f.date, f.cabin)).toBe(0);
        expect(rows.operations.some((o) => o.flightNumber === f.flightNumber && o.date === f.date)).toBe(false);
      }
      expect(rows.faults.filter((f) => f.at === "change").map((f) => f.tripId).every((id) => rows.trips.some((t) => t.id === id))).toBe(true);
      expect(new Set(rows.faults.filter((f) => f.at === "change").map((f) => f.tripId)).size).toBe(2);
      // A change fault's seats hold the party of the trip it is for: a larger party could not be quoted onto the flight.
      for (const f of rows.faults.filter((x) => x.at === "change")) expect(rows.trips.find((t) => t.id === f.tripId)!.passengers.filter((p) => p.type !== "infant").length).toBeLessThanOrEqual(f.seats);
    });

    it("has operations for the coming week only: cancellations, long delays and short ones, each on a departure that runs", () => {
      expect(rows.operations.every((o) => o.date >= "2027-03-01" && o.date <= "2027-03-07")).toBe(true);
      expect(rows.operations.filter((o) => o.status === "cancelled").length).toBeGreaterThanOrEqual(6);
      expect(rows.operations.filter((o) => o.status === "delayed" && o.delayMinutes >= 180).length).toBeGreaterThanOrEqual(6);
      expect(rows.operations.filter((o) => o.status === "delayed" && o.delayMinutes < 180).length).toBeGreaterThanOrEqual(5);
      const runs = new Set(rows.departures.map((d) => departureKey(d.flightNumber, d.date)));
      expect(rows.operations.every((o) => runs.has(departureKey(o.flightNumber, o.date)))).toBe(true);
    });

    it("states its policies on pages whose numbers are the rules' own", () => {
      const text = (id: string) => JSON.stringify(rows.articles.find((a) => a.id === id));
      expect(rows.articles.map((a) => a.id)).toEqual(["fare-rules", "changes-and-refunds", "disruptions", "baggage", "seats", "children-and-infants", "extras", "tailwind", "taxes-and-fees", "connections", "special-requests", "payment"]);
      expect(text("fare-rules")).toContain("$50 per passenger");
      expect(text("changes-and-refunds")).toContain("within 24 hours");
      expect(text("baggage")).toContain("first bag $38, second $50, third $80");
      expect(text("baggage")).toContain("first bag $48, second $60, third $95");
      expect(text("special-requests")).toContain("groups of 10 or more");
      expect(text("taxes-and-fees")).toContain("Velmora $18.40");
      expect(JSON.stringify(rows.articles).toLowerCase()).not.toContain("fictional");
    });
  });
});
