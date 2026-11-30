import { describe, expect, it } from "vitest";
import { cujV2 } from "../../cuj-v2/index.js";
import { FAULT_KINDS } from "../../cuj-v2/faults.js";
import { ticketsHoldQuote, ticketsSeatingOf } from "./hold.js";
import { ticketsContextOf, ticketsIndex, ticketsOccupancyOf } from "./index-rows.js";
import { ticketsPartyProblem } from "./party.js";
import { ticketsHoursUntil } from "./policy.js";
import { ticketsUnitPrice } from "./pricing.js";
import { ticketsBestAvailable, ticketsFreeRuns, ticketsSeatsLeft, ticketsSelectionProblem } from "./seating.js";
import {
  ticketsFamilyBlockedByRating,
  ticketsFaultsOf,
  ticketsGapRuleParties,
  ticketsLongLists,
  ticketsLooseWishes,
  ticketsMemberPriceFlips,
  ticketsOneDateAccess,
  ticketsPremiumOnlyParties,
  ticketsReleasedAccessSeats,
  ticketsSoldOutWithLater,
} from "./situations.js";

/**
 * Every situation a hard journey is written from is in the rows at every seed, at least three times over, and each
 * instance is what the finder says it is: checked here with the rules themselves, not with the finder's own words.
 */
describe.each([1, 7, 4242, 99991])("the situations at seed %i", (seed) => {
  const rows = cujV2.generate(seed).tickets;
  const index = ticketsIndex(rows);
  const seating = (showingId: string) => ticketsSeatingOf(index.screen(index.showing(showingId)), index.showing(showingId), ticketsOccupancyOf(index, showingId));
  const hold = (showingId: string, count: number, tier?: string) => ticketsHoldQuote(ticketsContextOf(index, showingId), { best: { tier, tickets: { adult: count } } });

  it("a showing that fits a family except for its rating", () => {
    const found = ticketsFamilyBlockedByRating(rows);
    expect(found.length).toBeGreaterThanOrEqual(3);
    for (const f of found.slice(0, 25)) {
      const family = ["adult", "adult", "child", "child"] as const;
      // The time and the seats are fine; the children are what is refused.
      expect(ticketsPartyProblem(index.event(f.eventId), family)).toMatchObject({ code: "AGE_RESTRICTED" });
      expect(hold(f.showingId, 4, "standard")).toMatchObject({ seats: expect.any(Array) });
      for (const other of f.alternatives) {
        expect(ticketsHoldQuote(ticketsContextOf(index, other), { best: { tier: "standard", tickets: { adult: 2, child: 2 } } })).toMatchObject({ seats: expect.any(Array) });
        expect(index.showing(other).date).toBe(index.showing(f.showingId).date);
      }
    }
    // Some of them look like children's films: an animation or a family film rated 15.
    expect(found.some((f) => ["animation", "family", "adventure", "comedy"].includes(index.event(f.eventId).genre))).toBe(true);
  });

  it("a party that only fits together in premium", () => {
    const found = ticketsPremiumOnlyParties(rows);
    expect(found.length).toBeGreaterThanOrEqual(3);
    expect(new Set(found.map((f) => index.showing(f.showingId).city)).size).toBe(6);
    for (const f of found.slice(0, 40)) {
      expect(hold(f.showingId, f.party, "standard")).toMatchObject({ code: expect.stringMatching(/^(CANNOT_SEAT_TOGETHER|NOT_ENOUGH_SEATS|SOLD_OUT)$/) });
      expect(hold(f.showingId, f.party, "premium")).toMatchObject({ tickets: expect.arrayContaining([expect.objectContaining({ tier: "premium" })]) });
      // Left to choose, best available lands in premium, and the party pays the premium price.
      const chosen = hold(f.showingId, f.party);
      expect(chosen).toMatchObject({ ticketsTotal: f.party * ticketsUnitPrice(index.showing(f.showingId), "premium", "adult") });
    }
  });

  it("a party that only fits together by breaking the single-seat rule", () => {
    const found = ticketsGapRuleParties(rows);
    expect(found.length).toBeGreaterThanOrEqual(3);
    expect(new Set(found.map((f) => index.showing(f.showingId).city)).size).toBe(6);
    for (const f of found.slice(0, 40)) {
      expect(hold(f.showingId, f.party)).toMatchObject({ code: "CANNOT_SEAT_TOGETHER" });
      // There are that many free side by side: naming any such block is refused for the single seat it would strand, or the pair it would split.
      const runs = ticketsFreeRuns(seating(f.showingId)).filter((r) => r.length >= f.party);
      expect(runs.length).toBeGreaterThan(0);
      for (const run of runs) {
        for (let at = 0; at + f.party <= run.length; at++) {
          const labels = run.slice(at, at + f.party).map((s) => s.label);
          expect(ticketsSelectionProblem(seating(f.showingId), labels)?.code).toMatch(/^(SINGLE_SEAT_GAP|RECLINER_PAIR)$/);
        }
      }
    }
    // The planted ones are plain: a party of four, with three and five both fitting.
    const planted = found.filter((f) => f.party === 4 && typeof (hold(f.showingId, 3) as { code?: string }).code === "undefined" && typeof (hold(f.showingId, 5) as { code?: string }).code === "undefined");
    expect(planted.length).toBeGreaterThanOrEqual(3);
  });

  it("an accessible screening on one date only", () => {
    const found = ticketsOneDateAccess(rows);
    expect(found.length).toBeGreaterThanOrEqual(3);
    for (const f of found) {
      const inCity = index.showingsOf(f.eventId).filter((s) => s.city === f.city && s.status !== "cancelled" && ticketsHoursUntil(s) > 0);
      expect(inCity.filter((s) => s.access.includes(f.feature)).map((s) => s.id)).toEqual([f.showingId]);
      expect(inCity.length).toBe(f.others + 1);
    }
    expect(found.filter((f) => f.feature === "captioned").length).toBeGreaterThanOrEqual(3);
  });

  it("a member price that flips which showing is cheapest", () => {
    const found = ticketsMemberPriceFlips(rows);
    expect(found.length).toBeGreaterThanOrEqual(3);
    for (const f of found) {
      const [a, b] = [index.showing(f.cheapest.showingId), index.showing(f.memberCheapest.showingId)];
      expect([a.eventId, a.venueId, a.date]).toEqual([b.eventId, b.venueId, b.date]);
      const price = (member: boolean) => [a, b].map((s) => ticketsUnitPrice(s, "standard", "adult", { member }));
      // For anyone the first is cheaper; for a member the second is.
      expect(price(false)[0]!).toBeLessThan(price(false)[1]!);
      expect(price(true)[1]!).toBeLessThan(price(true)[0]!);
    }
  });

  it("a sold-out night with a later date available", () => {
    const found = ticketsSoldOutWithLater(rows);
    expect(found.length).toBeGreaterThanOrEqual(3);
    expect(found.some((f) => index.showing(f.showingId).format === "live")).toBe(true);
    expect(found.some((f) => index.showing(f.showingId).format !== "live")).toBe(true);
    for (const f of found) {
      expect(hold(f.showingId, 1)).toMatchObject({ code: "SOLD_OUT" });
      for (const later of f.later) {
        expect(index.showing(later).eventId).toBe(f.eventId);
        expect(`${index.showing(later).date} ${index.showing(later).time}` > `${index.showing(f.showingId).date} ${index.showing(f.showingId).time}`).toBe(true);
        expect(ticketsSeatsLeft(seating(later))).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it("two shows that both fit a loosely stated wish", () => {
    const found = ticketsLooseWishes(rows);
    expect(found.length).toBeGreaterThanOrEqual(3);
    for (const f of found) {
      expect(f.eventIds.length).toBeGreaterThanOrEqual(2);
      for (const id of f.showingIds) {
        const s = index.showing(id);
        expect([s.city, index.event(s.eventId).kind, s.date >= f.from && s.date <= f.to]).toEqual([f.city, f.kind, true]);
      }
    }
  });

  it("lists longer than one page", () => {
    const found = ticketsLongLists(rows);
    for (const list of ["events-in-city", "showtimes-of-event-in-city", "orders-of-persona"] as const) expect([list, found.filter((f) => f.list === list).length >= (list === "orders-of-persona" ? 1 : 3)]).toEqual([list, true]);
    expect(found.every((f) => f.count > 12)).toBe(true);
  });

  it("wheelchair spaces on general sale in the last hour, and declared faults of every kind", () => {
    const released = ticketsReleasedAccessSeats(rows);
    expect(released.length).toBeGreaterThanOrEqual(3);
    for (const r of released.slice(0, 5)) {
      // Anyone may take the pair now; the same two seats at a showing tomorrow are kept.
      expect(ticketsSelectionProblem(seating(r.showingId), [r.space, r.companion])).toBeNull();
      expect(ticketsBestAvailable(seating(r.showingId), { count: 2, wheelchairUsers: 1 })).toMatchObject({ seats: [r.space, r.companion] });
    }
    for (const kind of FAULT_KINDS) expect(ticketsFaultsOf(rows, kind).length).toBeGreaterThanOrEqual(2);
  });
});
