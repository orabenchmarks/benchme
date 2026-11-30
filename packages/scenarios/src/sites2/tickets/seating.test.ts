import { describe, expect, it } from "vitest";
import { ticketsGrid } from "./layout.js";
import { TICKETS_SELECTION_CHECKS, ticketsBestAvailable, ticketsFreeRuns, ticketsSeatStatus, ticketsSelectionProblem, ticketsTierAvailability, type TicketsSeating } from "./seating.js";
import type { TicketsScreen } from "./types.js";

/**
 * A small auditorium, front row first: A has a wheelchair space with its companion seat, an aisle and a seat out of
 * use; B and C are plain; D is premium; E is recliner pairs either side of an aisle.
 *
 *   A  w c s s s s _ s s x      A1 wheelchair, A2 companion, A3-A6, aisle, A7 A8, A9 not for sale
 *   B  s s s s s s s s          B1-B8
 *   C  s s s s s s s s          C1-C8
 *   D  p p p p p p p p          D1-D8
 *   E  r r r r _ r r            E1+E2, E3+E4, aisle, E5+E6
 */
const SCREEN: TicketsScreen = {
  id: "t-s1",
  name: "Screen 1",
  kind: "standard",
  tiers: [{ code: "standard", name: "Standard" }, { code: "premium", name: "Premium" }, { code: "recliner", name: "Recliner pair" }],
  rows: [
    { row: "A", section: "screen", tier: "standard", seats: "wcssss_ssx" },
    { row: "B", section: "screen", tier: "standard", seats: "ssssssss" },
    { row: "C", section: "screen", tier: "standard", seats: "ssssssss" },
    { row: "D", section: "screen", tier: "standard", seats: "pppppppp" },
    { row: "E", section: "screen", tier: "standard", seats: "rrrr_rr" },
  ],
  areas: [],
};
const seating = (sold: string[] = [], more: Partial<TicketsSeating> & { held?: string[] } = {}): TicketsSeating => ({ screen: SCREEN, accessReleased: more.accessReleased ?? false, occupancy: { sold: new Set(sold), held: new Set(more.held ?? []), areas: {} } });
const code = (s: TicketsSeating, seats: string[], wheelchairUsers = 0) => ticketsSelectionProblem(s, seats, { wheelchairUsers })?.code ?? null;

describe("a screen's seats", () => {
  const grid = ticketsGrid(SCREEN);

  it("numbers seats along the row and skips an aisle, which is no seat", () => {
    expect(grid.rows[0]!.map((s) => s.label)).toEqual(["A1", "A2", "A3", "A4", "A5", "A6", "A7", "A8", "A9"]);
    // A6 and A7 are numbered one after the other and are not side by side: the aisle is between them.
    expect(grid.beside(grid.get("A6")!, 1)).toBeUndefined();
    expect(grid.beside(grid.get("A7")!, -1)).toBeUndefined();
    expect(grid.beside(grid.get("A5")!, 1)?.label).toBe("A6");
  });

  it("puts a seat in its kind's tier where the kind has one, else in its row's", () => {
    expect([grid.get("B3")!.tier, grid.get("D3")!.tier, grid.get("E3")!.tier, grid.get("A1")!.tier]).toEqual(["standard", "premium", "recliner", "standard"]);
  });

  it("pairs recliners off from the left of each run, and a wheelchair space with the companion seat beside it", () => {
    expect(["E1", "E2", "E3", "E4", "E5", "E6"].map((l) => grid.partner(grid.get(l)!)?.label)).toEqual(["E2", "E1", "E4", "E3", "E6", "E5"]);
    expect(grid.partner(grid.get("B1")!)).toBeUndefined();
    expect([grid.companionOf(grid.get("A1")!)?.label, grid.spaceOf(grid.get("A2")!)?.label]).toEqual(["A2", "A1"]);
  });

  it("reads a label in any case", () => {
    expect(grid.get(" b3 ")?.label).toBe("B3");
  });
});

describe("naming seats", () => {
  it("takes free seats side by side", () => {
    expect(code(seating(), ["B3", "B4"])).toBeNull();
  });

  // Each case differs from the one that passes above in exactly the one thing its rule is about.
  it("refuses none, an unknown one, one named twice, one not for sale, and one already sold or held", () => {
    expect(code(seating(), [])).toBe("NO_SEATS");
    expect(code(seating(), ["B3", "B9"])).toBe("UNKNOWN_SEAT");
    expect(code(seating(), ["B3", "b3"])).toBe("DUPLICATE_SEAT");
    expect(code(seating(), ["A8", "A9"])).toBe("SEAT_NOT_FOR_SALE");
    expect(code(seating(["B4"]), ["B3", "B4"])).toBe("SEAT_TAKEN");
    expect(code(seating([], { held: ["B4"] }), ["B3", "B4"])).toBe("SEAT_TAKEN");
  });

  it("refuses to leave one empty seat between taken seats, and only that", () => {
    // B5 is sold. B2+B3 would leave B4 alone between B3 and B5.
    expect(code(seating(["B5"]), ["B2", "B3"])).toBe("SINGLE_SEAT_GAP");
    // One seat along, nothing is stranded: B3+B4 touch B5.
    expect(code(seating(["B5"]), ["B3", "B4"])).toBeNull();
    // Two empty seats between is not a single one.
    expect(code(seating(["B5"]), ["B1", "B2"])).toBeNull();
    // A held seat strands one just as a sold seat does.
    expect(code(seating([], { held: ["B5"] }), ["B2", "B3"])).toBe("SINGLE_SEAT_GAP");
    // The order's own seats strand one too: B2 and B4 leave B3 between them.
    expect(code(seating(), ["B2", "B4"])).toBe("SINGLE_SEAT_GAP");
  });

  it("does not count the end of a row, an aisle or a seat out of use as a taken seat", () => {
    // B1 is left with the wall on one side: not between taken seats.
    expect(code(seating(), ["B2", "B3"])).toBeNull();
    // A6 is left with the aisle on its right.
    expect(code(seating(), ["A4", "A5"])).toBeNull();
    // A8 is left between A7 and A9, which is not for sale and so not taken.
    expect(code(seating(), ["A7"])).toBeNull();
  });

  it("sells recliners two at a time: both seats of a pair or neither", () => {
    expect(code(seating(), ["E1", "E2"])).toBeNull();
    expect(code(seating(), ["E1"])).toBe("RECLINER_PAIR");
    // E2 and E3 are side by side and belong to two different pairs.
    expect(code(seating(), ["E2", "E3"])).toBe("RECLINER_PAIR");
  });

  it("keeps a wheelchair space for a wheelchair user until the last hour", () => {
    expect(code(seating(), ["A1"], 1)).toBeNull();
    expect(code(seating(), ["A1"], 0)).toBe("WHEELCHAIR_SPACE");
    expect(code(seating([], { accessReleased: true }), ["A1"], 0)).toBeNull();
  });

  it("sells a companion seat only with its own wheelchair space, until the last hour", () => {
    expect(code(seating(), ["A1", "A2"], 1)).toBeNull();
    expect(code(seating(), ["A2"], 0)).toBe("COMPANION_SEAT");
    // Saying a wheelchair user is coming does not free the companion seat without the space itself.
    expect(code(seating(), ["A2", "A3"], 1)).toBe("COMPANION_SEAT");
    expect(code(seating([], { accessReleased: true }), ["A2", "A3"], 0)).toBeNull();
  });

  it("names its rules once each, in the order they are asked", () => {
    expect(TICKETS_SELECTION_CHECKS.map((c) => c.code)).toEqual(["NO_SEATS", "UNKNOWN_SEAT", "DUPLICATE_SEAT", "SEAT_NOT_FOR_SALE", "SEAT_TAKEN", "RECLINER_PAIR", "WHEELCHAIR_SPACE", "COMPANION_SEAT", "SINGLE_SEAT_GAP"]);
  });
});

describe("what is free", () => {
  it("shows a wheelchair space and its companion seat as kept, then as free in the last hour", () => {
    const grid = ticketsGrid(SCREEN);
    const status = (label: string, s: TicketsSeating) => ticketsSeatStatus(grid.get(label)!, s);
    expect([status("A1", seating()), status("A2", seating()), status("A9", seating()), status("B1", seating(["B1"])), status("B2", seating([], { held: ["B2"] }))]).toEqual(["access", "access", "blocked", "sold", "held"]);
    expect([status("A1", seating([], { accessReleased: true })), status("A2", seating([], { accessReleased: true }))]).toEqual(["free", "free"]);
  });

  it("counts free seats and the longest run of them by tier, never across an aisle", () => {
    expect(ticketsTierAvailability(seating(["B4", "D1", "D2", "E5", "E6"]))).toEqual([
      { tier: "standard", name: "Standard", free: 4 + 2 + 7 + 8, largestBlock: 8 },
      { tier: "premium", name: "Premium", free: 6, largestBlock: 6 },
      { tier: "recliner", name: "Recliner pair", free: 4, largestBlock: 4 },
    ]);
    expect(ticketsFreeRuns(seating(), "standard").map((r) => r.map((s) => s.label).join(" "))[0]).toBe("A3 A4 A5 A6");
  });
});

describe("best available", () => {
  const best = (s: TicketsSeating, count: number, tier?: string, wheelchairUsers?: number) => ticketsBestAvailable(s, { count, tier, wheelchairUsers });

  it("seats a party side by side in one row, in the middle of the row nearest two thirds back", () => {
    // Five rows: two thirds back is row C (index 2).
    expect(best(seating(), 4, "standard")).toEqual({ tier: "standard", seats: ["C3", "C4", "C5", "C6"], area: null });
    expect(best(seating(), 2, "premium")).toMatchObject({ seats: ["D4", "D5"] });
  });

  it("left to choose the tier, takes the cheapest one that seats the party together", () => {
    expect(best(seating(), 3)).toMatchObject({ tier: "standard" });
    // Standard has no three together: every third seat of rows A to C is sold.
    const broken = seating(["A5", "B3", "B6", "C3", "C6"]);
    expect(best(broken, 3, "standard")).toMatchObject({ code: "CANNOT_SEAT_TOGETHER" });
    expect(best(broken, 3)).toMatchObject({ tier: "premium", seats: ["D3", "D4", "D5"] });
  });

  it("never leaves a single seat stranded, and says it cannot seat the party when every block would", () => {
    // Row B has five free between sold B1 and B7; rows A and C and the other tiers are sold. Four of the five strand the fifth.
    const sold = ["A3", "A4", "A5", "A6", "A7", "A8", "B1", "B7", "B8", ...[1, 2, 3, 4, 5, 6, 7, 8].flatMap((n) => [`C${n}`, `D${n}`]), "E1", "E2", "E3", "E4", "E5", "E6"];
    expect(best(seating(sold), 4)).toMatchObject({ code: "CANNOT_SEAT_TOGETHER" });
    // The one thing changed: a party of five takes the whole run and strands nothing.
    expect(best(seating(sold), 5)).toMatchObject({ seats: ["B2", "B3", "B4", "B5", "B6"] });
    // Three fit at either end of the run (the middle three would strand B2 or B6): the end nearer the middle of the row wins.
    expect(best(seating(sold), 3)).toMatchObject({ seats: ["B4", "B5", "B6"] });
  });

  it("keeps a party together or says it cannot: it never splits one", () => {
    // Eight free in standard, no two of them side by side.
    const sold = ["A4", "A6", "A8", "B2", "B4", "B6", "B8", "C2", "C4", "C6", "C8"];
    const only = seating([...sold, "A3", "A7", "B1", "C1"]);
    expect(ticketsTierAvailability(only)[0]).toMatchObject({ free: 7, largestBlock: 1 });
    expect(best(only, 2, "standard")).toMatchObject({ code: "CANNOT_SEAT_TOGETHER" });
  });

  it("says a tier is sold out, or has too few left, rather than that the party cannot sit together", () => {
    const premium = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `D${n}`);
    expect(best(seating(premium), 2, "premium")).toMatchObject({ code: "SOLD_OUT" });
    expect(best(seating(premium.slice(0, 7)), 2, "premium")).toMatchObject({ code: "NOT_ENOUGH_SEATS" });
    expect(best(seating(), 2, "balcony")).toMatchObject({ code: "UNKNOWN_TIER" });
  });

  it("takes recliners only as whole pairs", () => {
    expect(best(seating(), 2, "recliner")).toMatchObject({ seats: ["E3", "E4"] });
    expect(best(seating(), 4, "recliner")).toMatchObject({ seats: ["E1", "E2", "E3", "E4"] });
    // Three would split a pair, whichever three.
    expect(best(seating(), 3, "recliner")).toMatchObject({ code: "CANNOT_SEAT_TOGETHER" });
  });

  it("never gives a wheelchair space or a companion seat unless a wheelchair user is in the party", () => {
    // Everything but A1 and A2 is sold: nothing is on general sale.
    const all = ticketsGrid(SCREEN).seats.filter((s) => !s.kind.access && s.kind.sellable).map((s) => s.label);
    expect(best(seating(all), 1)).toMatchObject({ code: "SOLD_OUT" });
    expect(best(seating(all), 2, undefined, 1)).toEqual({ tier: "standard", seats: ["A1", "A2"], area: null });
    expect(best(seating(all), 1, undefined, 1)).toMatchObject({ seats: ["A1"] });
    // One wheelchair user brings at most one companion.
    expect(best(seating(all), 3, undefined, 1)).toMatchObject({ code: "NAME_THE_SEATS" });
    expect(best(seating([...all, "A1"]), 2, undefined, 1)).toMatchObject({ code: "NO_WHEELCHAIR_SPACE" });
    // In the last hour the two places are on general sale like any other.
    expect(best(seating(all, { accessReleased: true }), 2)).toMatchObject({ seats: ["A1", "A2"] });
  });
});

describe("a hall with a standing floor and restricted-view seats", () => {
  const HALL: TicketsScreen = {
    id: "t-hall",
    name: "Main hall",
    kind: "hall",
    tiers: [{ code: "restricted", name: "Restricted view", onRequest: true }, { code: "standing", name: "Standing" }, { code: "terrace", name: "Terrace seats" }],
    rows: [{ row: "TA", section: "terrace", tier: "terrace", seats: "vssssv" }, { row: "TB", section: "terrace", tier: "terrace", seats: "vssssv" }],
    areas: [{ code: "floor", name: "Standing floor", tier: "standing", capacity: 100 }],
  };
  const hall = (floor: number, sold: string[] = []): TicketsSeating => ({ screen: HALL, accessReleased: false, occupancy: { sold: new Set(sold), held: new Set(), areas: { floor } } });

  it("gives standing places while the floor has room, then the terrace, and restricted view only when asked", () => {
    expect(ticketsBestAvailable(hall(97), { count: 3 })).toEqual({ tier: "standing", seats: [], area: "floor" });
    // One place fewer on the floor and the party of three no longer fits there: the next tier up is the terrace's front row.
    expect(ticketsBestAvailable(hall(98), { count: 3 })).toMatchObject({ tier: "terrace", seats: ["TA2", "TA3", "TA4"] });
    expect(ticketsBestAvailable(hall(98), { count: 3, tier: "standing" })).toMatchObject({ code: "NOT_ENOUGH_SEATS" });
    expect(ticketsBestAvailable(hall(100), { count: 1, tier: "standing" })).toMatchObject({ code: "SOLD_OUT" });
    const terrace = ["TA2", "TA3", "TA4", "TA5", "TB2", "TB3", "TB4", "TB5"];
    expect(ticketsBestAvailable(hall(100, terrace), { count: 1 })).toMatchObject({ code: "SOLD_OUT" });
    expect(ticketsBestAvailable(hall(100, terrace), { count: 1, tier: "restricted" })).toMatchObject({ tier: "restricted", seats: ["TA1"] });
  });
});
