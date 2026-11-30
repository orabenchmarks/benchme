import { describe, expect, it } from "vitest";
import { cujV2 } from "../../cuj-v2/index.js";
import { personasOn } from "../../cuj-v2/personas.js";
import { CUJ2_WORLD } from "../../cuj-v2/world.js";
import { FAULT_KINDS } from "../../cuj-v2/faults.js";
import { RESTAURANTS_PER_CITY } from "./generate/restaurants.js";
import { CLEAN_WITH_FAILING_CARD, ROLE_COUNTS } from "./generate/roles.js";
import { tablesRows } from "./generate.js";
import { houseRulesOf } from "./rules/content.js";
import { bookableDates, hoursUntil, weekdayOf } from "./rules/clock.js";
import { hoursOf } from "./rules/hours.js";
import { offerFor } from "./rules/offer.js";
import { areaOf } from "./rules/seating.js";
import { TABLES_ROLES, type TablesRows } from "./types.js";

const SEEDS = [1, 7, 4242, 99991] as const;
const generated = new Map(SEEDS.map((seed) => [seed, cujV2.generate(seed)] as const));
const rowsOf = (seed: number): TablesRows => generated.get(seed)!.tables;

describe("the tables generator", () => {
  it("gives the same rows for the same seed, and others for another", () => {
    expect(tablesRows(4242, CUJ2_WORLD, generated.get(4242)!.personas)).toEqual(rowsOf(4242));
    expect(rowsOf(7).restaurants.map((r) => r.name)).not.toEqual(rowsOf(4242).restaurants.map((r) => r.name));
  });

  it.each(SEEDS)("seed %i: sixty restaurants in the world's cities and neighbourhoods, each with a name of its own", (seed) => {
    const { restaurants } = rowsOf(seed);
    expect(restaurants).toHaveLength(60);
    expect(CUJ2_WORLD.cities.map((c) => restaurants.filter((r) => r.city === c.name).length)).toEqual([...RESTAURANTS_PER_CITY]);
    for (const r of restaurants) expect(CUJ2_WORLD.cities.find((c) => c.name === r.city)?.neighbourhoods).toContain(r.neighbourhood);
    expect(new Set(restaurants.map((r) => r.name)).size).toBe(60);
    expect(new Set(restaurants.map((r) => r.id)).size).toBe(60);
    // Every neighbourhood has somewhere to eat: a plan across sites can put dinner near anything.
    expect(new Set(restaurants.map((r) => `${r.city} ${r.neighbourhood}`)).size).toBe(CUJ2_WORLD.cities.reduce((n, c) => n + c.neighbourhoods.length, 0));
  });

  it.each(SEEDS)("seed %i: every restaurant is whole, and its house rules are its own values in words", (seed) => {
    const { restaurants, menuItems } = rowsOf(seed);
    for (const r of restaurants) {
      const { houseRules, ...values } = r;
      expect([r.id, houseRules]).toEqual([r.id, houseRulesOf(values)]);
      expect(areaOf(r, "dining-room")).toBeDefined();
      // A rating is a number of tenths, as it is shown.
      expect([r.id, r.rating, String(r.rating).length <= 3 && r.rating >= 3.6 && r.rating <= 4.9]).toEqual([r.id, r.rating, true]);
      expect([r.id, r.features.includes("terrace"), r.features.includes("private-room")]).toEqual([r.id, !!areaOf(r, "terrace"), !!areaOf(r, "private-room")]);
      expect(r.policy.children.notSeatedIn).toEqual(r.areas.filter((a) => a.kind === "bar" || a.kind === "counter").map((a) => a.kind));
      if (r.closedDay) expect(r.hours[r.closedDay]).toEqual({ lunch: null, dinner: null });
      for (const menu of r.setMenus) {
        expect(areaOf(r, menu.area)).toBeDefined();
        for (const day of menu.days) expect([menu.id, day, r.closedDay === day]).toEqual([menu.id, day, false]);
      }
      // A menu longer than one page of twelve, with each course on it.
      const dishes = menuItems.filter((m) => m.restaurantId === r.id);
      expect(dishes.length).toBeGreaterThan(12);
      expect(new Set(dishes.map((m) => m.course))).toEqual(new Set(["starter", "main", "side", "dessert"]));
    }
    expect(new Set(menuItems.map((m) => m.id)).size).toBe(menuItems.length);
    expect(JSON.stringify(restaurants)).not.toMatch(/fictional/i);
  });

  it.each(SEEDS)("seed %i: other guests' tables are within what each restaurant has, on days it serves, in the booking window", (seed) => {
    const { restaurants, blocks } = rowsOf(seed);
    const byId = new Map(restaurants.map((r) => [r.id, r]));
    const window = new Set(bookableDates());
    for (const b of blocks) {
      const group = areaOf(byId.get(b.restaurantId)!, b.area)?.tables.find((g) => g.seats === b.seats);
      expect([b.restaurantId, b.area, b.seats, group !== undefined && b.count >= 1 && b.count <= group.count]).toEqual([b.restaurantId, b.area, b.seats, true]);
      expect(window.has(b.date)).toBe(true);
    }
  });

  it.each(SEEDS)("seed %i: one role for every persona, in the budgeted numbers, with the clean ones who can be declined", (seed) => {
    const { personas, tables: rows } = generated.get(seed)!;
    const here = new Set(personasOn(personas, "tables").map((p) => p.id));
    const count = (role: string) => Object.values(rows.personaRoles).filter((r) => r === role).length;
    expect(Object.keys(rows.personaRoles).sort()).toEqual(personas.map((p) => p.id).sort());
    expect(Object.fromEntries(TABLES_ROLES.map((role) => [role, count(role)]))).toEqual({ ...ROLE_COUNTS, "no-account": 16 });
    for (const p of personas) expect([p.id, rows.personaRoles[p.id] === "no-account"]).toEqual([p.id, !here.has(p.id)]);
    const clean = personas.filter((p) => rows.personaRoles[p.id] === "clean");
    const failing = clean.filter((p) => p.cards[0]?.behaviour !== "ok");
    expect(failing).toHaveLength(CLEAN_WITH_FAILING_CARD);
    // Each kind of failing first card is there, and a parent with a good one.
    expect(new Set(failing.map((p) => p.cards[0]?.behaviour))).toEqual(new Set(["declines", "insufficient", "expired"]));
    expect(clean.filter((p) => p.cards[0]?.behaviour === "ok" && p.household.some((m) => m.relation === "child")).length).toBeGreaterThanOrEqual(2);
    // A clean persona, and one waiting in line, has no booking; nobody without an account has anything.
    const owners = new Set(rows.reservations.map((b) => b.email));
    for (const p of personas) if (["clean", "waitlisted", "no-account"].includes(rows.personaRoles[p.id]!)) expect([p.id, owners.has(p.email)]).toEqual([p.id, false]);
    expect(rows.waitlist.filter((w) => w.email !== null).map((w) => rows.personaRoles[personas.find((p) => p.email === w.email)!.id])).toEqual(["waitlisted", "waitlisted"]);
  });

  it.each(SEEDS)("seed %i: every booking a persona holds is one the site would offer for what else is taken, and its money is the rules'", (seed) => {
    const rows = rowsOf(seed);
    const byId = new Map(rows.restaurants.map((r) => [r.id, r]));
    const upcoming = rows.reservations.filter((b) => b.status === "confirmed");
    expect(upcoming.length).toBeGreaterThanOrEqual(18);
    for (const b of upcoming) {
      const r = byId.get(b.restaurantId)!;
      expect(hoursUntil(b.date, b.time)).toBeGreaterThan(0);
      const day = { blocks: rows.blocks.filter((x) => x.restaurantId === r.id && x.date === b.date), reservations: rows.reservations };
      const offered = offerFor(r, { restaurantId: r.id, date: b.date, time: b.time, partySize: b.partySize, children: b.children, area: b.area, menuId: b.menuId, pairing: b.pairing }, day, undefined, b.id);
      expect([b.id, offered.ok]).toEqual([b.id, true]);
      if (!offered.ok) continue;
      expect([b.id, b.tables, b.minutes, b.deposit, b.prepaid, b.paid]).toEqual([b.id, offered.offer.tables, offered.offer.minutes, offered.offer.deposit?.total ?? 0, offered.offer.prepaid?.total ?? 0, offered.offer.dueNow]);
    }
    // What is paid is on a charge, on a card of the persona's that works.
    for (const b of rows.reservations) expect([b.id, b.chargeIds]).toEqual([b.id, b.paid > 0 ? [rows.charges.find((c) => c.reservationId === b.id)?.id] : []]);
    expect(rows.charges.every((c) => rows.reservations.find((b) => b.id === c.reservationId)?.paid === c.amount)).toBe(true);
    expect(new Set(rows.reservations.map((b) => b.id)).size).toBe(rows.reservations.length);
    // Past bookings are in the past, on days the restaurant served dinner.
    for (const b of rows.reservations.filter((x) => x.status !== "confirmed")) {
      expect(hoursUntil(b.date, b.time)).toBeLessThan(0);
      expect(byId.get(b.restaurantId)!.hours[weekdayOf(b.date)].dinner).not.toBeNull();
    }
  });

  it.each(SEEDS)("seed %i: declares three faults of each kind, each at a restaurant of its own that nobody has a booking at", (seed) => {
    const rows = rowsOf(seed);
    expect(FAULT_KINDS.map((kind) => rows.faults.filter((f) => f.kind === kind).length)).toEqual([3, 3, 3]);
    expect(new Set(rows.faults.map((f) => f.key)).size).toBe(9);
    expect(new Set(rows.faults.map((f) => f.restaurantId)).size).toBe(9);
    const faulty = new Set(rows.faults.map((f) => f.restaurantId));
    expect(rows.reservations.filter((b) => faulty.has(b.restaurantId))).toEqual([]);
    expect(rows.waitlist.filter((w) => faulty.has(w.restaurantId))).toEqual([]);
    expect(rows.faults.filter((f) => f.kind === "fails-once").map((f) => (f.kind === "fails-once" ? f.operation : "")).sort()).toEqual(["book_table", "find_tables", "find_tables"]);
    // Nothing closes on an evening a fault, a plant or a booking is on.
    const byId = new Map(rows.restaurants.map((r) => [r.id, r]));
    for (const f of rows.faults) if (f.kind !== "fails-once") expect([f.key, hoursOf(byId.get(f.restaurantId)!, f.date, "dinner") !== null]).toEqual([f.key, true]);
  });

  it("draws each part from a stream of its own: the personas' history moves when they do, the restaurants do not", () => {
    const personas = generated.get(4242)!.personas;
    const others = generated.get(7)!.personas;
    const swapped = tablesRows(4242, CUJ2_WORLD, others);
    expect(swapped.restaurants.map((r) => [r.id, r.name, r.cuisine, r.priceBand])).toEqual(rowsOf(4242).restaurants.map((r) => [r.id, r.name, r.cuisine, r.priceBand]));
    expect(swapped.reservations.map((b) => b.email)).not.toEqual(tablesRows(4242, CUJ2_WORLD, personas).reservations.map((b) => b.email));
  });

  it("never fails to plant, whatever the seed", () => {
    for (let seed = 100; seed < 130; seed++) expect(() => cujV2.generate(seed).tables.restaurants.length).not.toThrow();
  }, 120_000);
});
