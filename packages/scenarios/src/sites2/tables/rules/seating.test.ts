import { describe, expect, it } from "vitest";
import { QUIET, block, fixtureRestaurant, reservation } from "../testing.js";
import { AREA_KINDS } from "../types.js";
import { AREA_RULES, areaOf, freeTables, largestParty, seatParty, takenOn, turnMinutes } from "./seating.js";

// The fixture's dining room has two two-tops, two four-tops and a six-top; its counter two pairs of seats and one
// run of four. A table is a party's for 90 minutes up to two guests, 120 up to four, 150 up to six, 180 beyond.
const r = fixtureRestaurant();
const room = areaOf(r, "dining-room")!;
const at = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

describe("how long a table is a party's", () => {
  it.each([
    [1, 90],
    [2, 90],
    [3, 120],
    [4, 120],
    [5, 150],
    [6, 150],
    [7, 180],
    [8, 180],
  ])("a party of %i: %i minutes", (partySize, minutes) => {
    expect(turnMinutes(r, partySize)).toBe(minutes);
  });
});

describe("what is free", () => {
  const twoTops = (blocks: ReturnType<typeof block>[], from: string, to: string) => freeTables(room, takenOn(r.id, QUIET, { blocks, reservations: [] }), at(from), at(to)).find((g) => g.seats === 2)?.count;

  it("is every table when nobody else is in", () => {
    expect(freeTables(room, [], at("19:00"), at("20:30"))).toEqual([{ seats: 2, count: 2 }, { seats: 4, count: 2 }, { seats: 6, count: 1 }]);
  });

  it("counts a table taken for any part of the time as taken for it", () => {
    const one = [block({ from: "20:00", to: "21:30" })];
    expect(twoTops(one, "19:00", "20:30")).toBe(1);
    // The same table, the party gone before it is taken: half an hour earlier and it does not overlap.
    expect(twoTops(one, "18:30", "20:00")).toBe(2);
    // And taken until exactly when the party sits down: free.
    expect(twoTops([block({ from: "18:00", to: "19:00" })], "19:00", "20:30")).toBe(2);
  });

  it("needs a table free throughout, not which one: two tables taken one after the other leave one", () => {
    expect(twoTops([block({ from: "18:00", to: "19:30" }), block({ from: "19:30", to: "21:00" })], "19:00", "20:30")).toBe(1);
    // The same two at the same moment leave none.
    expect(twoTops([block({ from: "19:00", to: "20:00" }), block({ from: "19:30", to: "20:30" })], "19:00", "20:30")).toBe(0);
  });

  it("counts only tables of that size, in that area, on that date", () => {
    expect(twoTops([block({ seats: 4 })], "19:00", "20:30")).toBe(2);
    expect(twoTops([block({ area: "bar" })], "19:00", "20:30")).toBe(2);
    expect(twoTops([block({ date: "2027-03-18" })], "19:00", "20:30")).toBe(2);
    expect(twoTops([block({ restaurantId: "r-fix-02" })], "19:00", "20:30")).toBe(2);
  });

  it("counts a reservation that stands, and a held table, and not a cancelled one", () => {
    const booked = { blocks: [], reservations: [reservation({ tables: [2] })] };
    expect(freeTables(room, takenOn(r.id, QUIET, booked), at("19:00"), at("20:30"))[0]).toEqual({ seats: 2, count: 1 });
    expect(freeTables(room, takenOn(r.id, QUIET, { blocks: [], reservations: [reservation({ status: "cancelled" })] }), at("19:00"), at("20:30"))[0]).toEqual({ seats: 2, count: 2 });
    const held = { blocks: [], reservations: [], holds: [{ restaurantId: r.id, date: QUIET, time: "19:00", area: "dining-room" as const, tables: [2], minutes: 90, forReservation: null }] };
    expect(freeTables(room, takenOn(r.id, QUIET, held), at("19:00"), at("20:30"))[0]).toEqual({ seats: 2, count: 1 });
  });

  it("leaves a reservation's own tables out when it is the one being changed", () => {
    const booked = { blocks: [], reservations: [reservation({ id: "TC-1", tables: [6], partySize: 6, minutes: 150 })] };
    expect(freeTables(room, takenOn(r.id, QUIET, booked), at("19:00"), at("21:30"))[2]).toEqual({ seats: 6, count: 0 });
    expect(freeTables(room, takenOn(r.id, QUIET, booked, "TC-1"), at("19:00"), at("21:30"))[2]).toEqual({ seats: 6, count: 1 });
  });
});

describe("seating a party", () => {
  const all = room.tables;

  it("gives the smallest single table that seats it", () => {
    expect([1, 2, 3, 4, 5, 6].map((n) => seatParty("dining-room", all, n))).toEqual([[2], [2], [4], [4], [6], [6]]);
  });

  it("moves up a size when the smaller tables are gone", () => {
    expect(seatParty("dining-room", [{ seats: 2, count: 0 }, { seats: 4, count: 1 }, { seats: 6, count: 1 }], 2)).toEqual([4]);
  });

  it("pushes two tables together in the dining room when no single one seats the party", () => {
    const noSix = [{ seats: 2, count: 2 }, { seats: 4, count: 2 }, { seats: 6, count: 0 }];
    expect(seatParty("dining-room", noSix, 6)).toEqual([4, 2]);
    expect(seatParty("dining-room", noSix, 7)).toEqual([4, 4]);
    // The six-top free again and nothing else changed: no need to combine.
    expect(seatParty("dining-room", all, 6)).toEqual([6]);
  });

  it("combines two of one size only when two are free", () => {
    expect(seatParty("dining-room", [{ seats: 4, count: 1 }], 7)).toBeNull();
    expect(seatParty("dining-room", [{ seats: 4, count: 2 }], 7)).toEqual([4, 4]);
  });

  it("never pushes more than two together", () => {
    expect(seatParty("dining-room", [{ seats: 2, count: 5 }], 5)).toBeNull();
    expect(seatParty("dining-room", [{ seats: 2, count: 5 }], 4)).toEqual([2, 2]);
  });

  it("never combines at the counter: the same free tables, the other area", () => {
    const pairs = [{ seats: 2, count: 2 }];
    expect(seatParty("dining-room", pairs, 4)).toEqual([2, 2]);
    expect(seatParty("counter", pairs, 4)).toBeNull();
    expect(seatParty("counter", [...pairs, { seats: 4, count: 1 }], 4)).toEqual([4]);
  });

  it("combines in the dining room and in no other area", () => {
    expect(AREA_KINDS.filter((kind) => AREA_RULES[kind].combines)).toEqual(["dining-room"]);
  });

  it("knows the largest party an area could ever seat", () => {
    expect(largestParty(room)).toBe(10);
    expect(largestParty(areaOf(r, "counter")!)).toBe(4);
    expect(largestParty(areaOf(r, "bar")!)).toBe(2);
    expect(largestParty(areaOf(r, "private-room")!)).toBe(10);
  });
});
