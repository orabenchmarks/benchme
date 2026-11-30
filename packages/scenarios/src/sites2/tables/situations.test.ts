import { describe, expect, it } from "vitest";
import { cujV2 } from "../../cuj-v2/index.js";
import { closedOn } from "./rules/hours.js";
import * as situations from "./situations.js";
import type { TablesRows } from "./types.js";

const SEEDS = [1, 7, 4242, 99991] as const;
const generated = new Map(SEEDS.map((seed) => [seed, cujV2.generate(seed)] as const));
const rowsOf = (seed: number): TablesRows => generated.get(seed)!.tables;

/** A finder reads sixty restaurants over a month of evenings: a second or two alone, more beside the repository's other suites. */
const SLOW = 120_000;

/** At least three of each, at every seed: what a corpus needs to write a journey from and have spares. */
const atLeast = (seed: number, n: number, found: Record<string, unknown[]>) => {
  for (const [what, list] of Object.entries(found)) expect([seed, what, list.length >= n]).toEqual([seed, what, true]);
};

describe("the situations the rows hold", () => {
  it.each(SEEDS)("seed %i: at least three tempting near misses of each kind, and the one that fits fits", (seed) => {
    const rows = rowsOf(seed);
    const scan = new situations.Scan(rows);
    const found = situations.nearMisses(rows);
    atLeast(seed, 3, { closed: found.filter((m) => m.kind === "closed-that-day"), stepFree: found.filter((m) => m.kind === "no-step-free"), child: found.filter((m) => m.kind === "counter-with-child") });
    for (const m of found) {
      const tempting = scan.restaurant(m.tempting);
      const ask = { date: m.ask.date, time: m.ask.time, partySize: m.ask.partySize, children: m.ask.children };
      expect(m.fits.length).toBeGreaterThan(0);
      for (const id of m.fits) {
        const fits = scan.restaurant(id);
        // The same city and cuisine, less well thought of, and it has the table.
        expect([fits.city, fits.cuisine, fits.rating < tempting.rating]).toEqual([tempting.city, tempting.cuisine, true]);
        expect(scan.areasFree(fits, ask).length).toBeGreaterThan(0);
      }
      // The tempting one fails the one need, and only it.
      if (m.kind === "closed-that-day") expect(closedOn(tempting, m.ask.date)).not.toBeNull();
      if (m.kind === "no-step-free") expect([tempting.features.includes("step-free"), scan.areasFree(tempting, ask).length > 0, m.fits.every((id) => scan.restaurant(id).features.includes("step-free"))]).toEqual([false, true, true]);
      if (m.kind === "counter-with-child") expect([scan.areasFree(tempting, ask), scan.areasFree(tempting, { ...ask, children: 0 }).every((a) => a === "counter" || a === "bar")]).toEqual([[], true]);
      expect(scan.faulty.has(m.tempting) || m.fits.some((id) => scan.faulty.has(id))).toBe(false);
    }
  }, SLOW);

  it.each(SEEDS)("seed %i: loose wishes with two to four acceptable answers, each of which has the table", (seed) => {
    const rows = rowsOf(seed);
    const scan = new situations.Scan(rows);
    const wishes = situations.looseWishes(rows);
    atLeast(seed, 3, { wishes, byCuisine: wishes.filter((w) => w.ask.cuisine), byFeature: wishes.filter((w) => w.ask.feature) });
    for (const w of wishes) {
      expect(w.fits.length >= 2 && w.fits.length <= 4).toBe(true);
      for (const id of w.fits) {
        const r = scan.restaurant(id);
        expect([r.city, r.priceBand <= 2, !w.ask.cuisine || r.cuisine === w.ask.cuisine, !w.ask.feature || r.features.includes(w.ask.feature)]).toEqual([w.ask.city, true, true, true]);
        expect(scan.areasFree(r, w.ask).length).toBeGreaterThan(0);
      }
      // And nobody else in that city does: the set is the whole answer.
      const others = rows.restaurants.filter((r) => r.city === w.ask.city && !w.fits.includes(r.id) && r.priceBand <= 2 && (!w.ask.cuisine || r.cuisine === w.ask.cuisine) && (!w.ask.feature || r.features.includes(w.ask.feature)));
      for (const r of others) expect([r.id, scan.areasFree(r, w.ask)]).toEqual([r.id, []]);
    }
  }, SLOW);

  it.each(SEEDS)("seed %i: lists longer than a page, a party one over the limit, and rooms shaped on purpose", (seed) => {
    const rows = rowsOf(seed);
    const long = situations.longLists(rows);
    const over = situations.overLimitParties(rows);
    const [terrace, full, last, combined, children] = [situations.terraceOnlySlots(rows), situations.fullEvenings(rows), situations.lastTables(rows), situations.combineOnlyParties(rows), situations.childRefusals(rows)];
    atLeast(seed, 2, { cities: long.filter((l) => l.kind === "city") });
    atLeast(seed, 1, { history: long.filter((l) => l.kind === "history") });
    atLeast(seed, 3, {
      menus: long.filter((l) => l.kind === "menu"),
      days: long.filter((l) => l.kind === "day"),
      overWithPrivateDining: over.filter((o) => o.privateDiningUpTo !== null && o.wouldFit),
      overWithNothing: over.filter((o) => o.privateDiningUpTo === null),
      terraceOnly: terrace,
      coveredTerraceOnly: terrace.filter((s) => s.covered),
      full,
      fullWithALine: full.filter((f) => f.waiting > 0),
      lastTables: last.filter((t) => t.fault === null),
      lastTablesThatGo: last.filter((t) => t.fault !== null),
      combineOnly: combined,
      childTooLate: children.filter((c) => c.code === "CHILDREN_TOO_LATE"),
      childNotSeated: children.filter((c) => c.code === "CHILDREN_NOT_SEATED"),
    });
    for (const l of long) expect(l.count).toBeGreaterThan(12);
    for (const c of combined) expect(c.tables).toHaveLength(2);
  }, SLOW);

  it.each(SEEDS)("seed %i: the bookings journeys are written from", (seed) => {
    const { tables: rows, personas } = generated.get(seed)!;
    const emailsIn = (role: Parameters<typeof situations.personasInRole>[1]) => situations.personasInRole(rows, role).map((id) => personas.find((p) => p.id === id)!.email);
    const changes = situations.depositOnChange(rows);
    const twins = situations.twinBookings(rows);
    const cancel = situations.cancelNow(rows);
    const price = situations.priceMaterial(rows);
    atLeast(seed, 3, {
      depositOnChange: changes,
      twins,
      insideWindow: situations.insideWindowBookings(rows),
      refundable: cancel.filter((c) => !c.outcome.insideWindow),
      deposits: price.filter((p) => p.deposit !== null),
      menus: price.filter((p) => p.prepaid !== null),
      menusWithServiceCharge: price.filter((p) => (p.prepaid?.serviceCharge ?? 0) > 0),
      declinedCards: situations.declinedCardPersonas(rows, personas),
    });
    // Two personas are in each of these roles: two instances, one a journey and one spare.
    atLeast(seed, 2, { lines: situations.waitlistLines(rows), tastings: situations.tastingBookings(rows) });
    // Each is the role's own: a change that newly asks a deposit is there for every persona planted next to one.
    expect(emailsIn("upcoming-near-deposit").filter((email) => !changes.some((c) => c.email === email))).toEqual([]);
    expect(new Set(changes.map((c) => ("partySize" in c.change ? "one more guest" : "a day later")))).toEqual(new Set(["one more guest", "a day later"]));
    expect(twins.map((t) => t.email).sort()).toEqual(emailsIn("twins").sort());
    expect(twins.map((t) => t.kind).sort()).toEqual(["same-evening", "same-restaurant", "same-restaurant"]);
    expect(emailsIn("upcoming-inside-window").filter((email) => !situations.insideWindowBookings(rows).some((c) => c.email === email))).toEqual([]);
    expect(new Set(situations.insideWindowBookings(rows).map((c) => c.changesInsideWindow))).toEqual(new Set(["refused", "no-refund"]));
    expect(emailsIn("upcoming-deposit").filter((email) => !cancel.some((c) => c.email === email && !c.outcome.insideWindow && c.outcome.refund === c.paid))).toEqual([]);
    expect(situations.waitlistLines(rows).map((l) => l.position).sort()).toEqual([1, 3]);
    expect(situations.tastingBookings(rows).map((t) => t.refundable).sort()).toEqual([false, true]);
  }, SLOW);

  it.each(SEEDS)("seed %i: every declared fault is set up to happen", (seed) => {
    const found = situations.faultSituations(rowsOf(seed));
    expect(found).toHaveLength(9);
    expect(found.filter((f) => !f.ready).map((f) => f.fault.key)).toEqual([]);
    // The last table really is the last, and the deposit really is another before the fault.
    const last = situations.lastTables(rowsOf(seed)).filter((t) => t.fault !== null);
    expect(last.map((t) => t.fault).sort()).toEqual(found.filter((f) => f.fault.kind === "sold-out-on-commit").map((f) => f.fault.key).sort());
  }, SLOW);
});
