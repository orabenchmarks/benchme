import { describe, expect, it } from "vitest";
import { EMPTY, FRIDAY, QUIET, SATURDAY, THURSDAY, TUESDAY, ask, at, block, fixtureRestaurant } from "../testing.js";
import { closedOn, seatingsOn, serviceAt } from "./hours.js";
import { OFFER_CHECKS, offerFor, type TableRequest } from "./offer.js";
import { findTables, timesNear } from "./slots.js";

// The request every case starts from is one the fixture offers a table for: two guests, the dining room, 19:00 on a
// Tuesday weeks out, an empty room. Each case changes one thing of it and names the refusal that one thing earns.
const r = fixtureRestaurant();
const code = (over: Partial<TableRequest>, restaurant = r, day = EMPTY) => {
  const offered = offerFor(restaurant, ask(over), day);
  return offered.ok ? "OFFERED" : offered.problem.code;
};

describe("what the site offers", () => {
  it("offers the request the cases start from: the smallest table, for the party's time, with nothing due", () => {
    const offered = offerFor(r, ask(), EMPTY);
    expect(offered).toMatchObject({ ok: true, offer: { tables: [2], combined: false, minutes: 90, until: "20:30", service: "dinner", deposit: null, prepaid: null, dueNow: 0, cancellation: { freeUntilHours: 48, freeUntil: "2027-03-14T19:00:00Z" } } });
  });

  it("carries the deposit of the table it offers", () => {
    expect(offerFor(r, ask({ partySize: 6 }), EMPTY)).toMatchObject({ ok: true, offer: { tables: [6], minutes: 150, until: "21:30", deposit: { perPerson: 20, total: 120, reason: "party-size" }, dueNow: 120 } });
  });
});

describe("opening hours and closures", () => {
  it("is shut on its closing day, every week", () => {
    expect(code({ date: "2027-03-15" })).toBe("RESTAURANT_CLOSED");
    expect(code({ date: "2027-03-22" })).toBe("RESTAURANT_CLOSED");
    expect(closedOn(r, "2027-03-15")).toEqual({ kind: "closing-day", reason: "closed every Monday" });
  });

  it("is shut on a dated closure, and open the same weekday a week on", () => {
    expect(code({ date: "2027-03-17" })).toBe("RESTAURANT_CLOSED");
    expect(code({ date: "2027-03-24" })).toBe("OFFERED");
    expect(closedOn(r, "2027-03-17")?.reason).toBe("closed on Wednesday 17 March: a private event");
  });

  it("seats on the half hour from when a sitting opens to its last seating, and at no other time", () => {
    expect(seatingsOn(r, QUIET).map((s) => s.time)).toEqual(["18:00", "18:30", "19:00", "19:30", "20:00", "20:30", "21:00", "21:30"]);
    expect([code({ time: "17:30" }), code({ time: "18:00" }), code({ time: "21:30" }), code({ time: "22:00" })]).toEqual(["NOT_A_SEATING_TIME", "OFFERED", "OFFERED", "NOT_A_SEATING_TIME"]);
    expect(code({ time: "19:15" })).toBe("NOT_A_SEATING_TIME");
  });

  it("serves lunch only on the days it serves lunch", () => {
    expect(code({ time: "12:30" })).toBe("NOT_A_SEATING_TIME");
    expect(code({ date: "2027-03-20", time: "12:30" })).toBe("OFFERED");
    expect(serviceAt(r, "2027-03-20", "12:30")).toBe("lunch");
    expect(seatingsOn(r, "2027-03-15")).toEqual([]);
  });
});

describe("the booking window", () => {
  it("books from now until sixty days out, today included", () => {
    // Today is a Monday, when the fixture is shut: the clock is moved a day so "today" is a day it serves.
    const tuesdayMorning = at("2027-03-02T09:00:00Z");
    const on = (date: string, time = "19:00") => {
      const offered = offerFor(r, ask({ date, time }), EMPTY, tuesdayMorning);
      return offered.ok ? "OFFERED" : offered.problem.code;
    };
    expect(on(TUESDAY)).toBe("OFFERED");
    expect(on("2027-03-01")).toBe("IN_THE_PAST");
    expect(on("2027-04-30")).toBe("OFFERED");
    expect(on("2027-05-01")).toBe("OUTSIDE_BOOKING_WINDOW");
  });

  it("does not book a seating time that has already started", () => {
    const sevenPm = at("2027-03-02T19:00:00Z");
    const on = (time: string) => {
      const offered = offerFor(r, ask({ date: TUESDAY, time }), EMPTY, sevenPm);
      return offered.ok ? "OFFERED" : offered.problem.code;
    };
    expect([on("18:30"), on("19:00"), on("19:30")]).toEqual(["IN_THE_PAST", "IN_THE_PAST", "OFFERED"]);
  });
});

describe("the largest party bookable online", () => {
  it("books up to the limit and refuses one more, saying what there is instead", () => {
    expect(code({ partySize: 8 })).toBe("OFFERED");
    const nine = offerFor(r, ask({ partySize: 9 }), EMPTY);
    expect(nine).toMatchObject({ ok: false, problem: { code: "PARTY_TOO_LARGE", message: "Osteria Fixture books parties of up to 8 online; a larger party is a private dining request" } });
  });

  it("says a party is too large for anything where there is no private dining, or it is larger than that too", () => {
    const none = fixtureRestaurant({ policy: { ...r.policy, privateDining: null } });
    expect(offerFor(none, ask({ partySize: 9 }), EMPTY)).toMatchObject({ problem: { message: expect.stringContaining("it cannot take a party that large") } });
    expect(offerFor(r, ask({ partySize: 17 }), EMPTY)).toMatchObject({ problem: { code: "PARTY_TOO_LARGE", message: expect.stringContaining("it cannot take a party that large") } });
  });

  it("is the policy's limit, not the room's: a lower limit refuses a party the tables would seat", () => {
    expect(code({ partySize: 7 }, fixtureRestaurant({ policy: { ...r.policy, maxOnlineParty: 6 } }))).toBe("PARTY_TOO_LARGE");
    expect(code({ partySize: 7 })).toBe("OFFERED");
  });
});

describe("children", () => {
  it("are not seated at the bar or the counter, and are everywhere else: the area alone changes", () => {
    const with1 = (area: TableRequest["area"]) => code({ area, children: 1, time: "18:00" });
    expect([with1("dining-room"), with1("bar"), with1("counter")]).toEqual(["OFFERED", "CHILDREN_NOT_SEATED", "CHILDREN_NOT_SEATED"]);
    // The same seats without the child.
    expect([code({ area: "bar", time: "18:00" }), code({ area: "counter", time: "18:00" })]).toEqual(["OFFERED", "OFFERED"]);
  });

  it("must have left by 21:00: the hour alone changes, for a party of two (90 minutes)", () => {
    const at2 = (time: string) => code({ time, children: 1 });
    expect([at2("19:00"), at2("19:30"), at2("20:00")]).toEqual(["OFFERED", "OFFERED", "CHILDREN_TOO_LATE"]);
    expect(code({ time: "20:00" })).toBe("OFFERED");
  });

  it("must have left by 21:00: the party alone changes, at 19:30", () => {
    // Two are done by 21:00; three hold the table 120 minutes, until 21:30.
    expect([code({ time: "19:30", partySize: 2, children: 1 }), code({ time: "19:30", partySize: 3, children: 1 })]).toEqual(["OFFERED", "CHILDREN_TOO_LATE"]);
  });

  it("are seated at any hour where the restaurant sets none", () => {
    const anyHour = fixtureRestaurant({ policy: { ...r.policy, children: { notSeatedIn: ["bar", "counter"], outBy: null } } });
    expect(code({ time: "21:30", children: 1 }, anyHour)).toBe("OFFERED");
  });

  it("cannot be the whole party", () => {
    expect([code({ partySize: 2, children: 2 }), code({ partySize: 2, children: 1 }), code({ partySize: 0 })]).toEqual(["BAD_PARTY", "OFFERED", "BAD_PARTY"]);
  });
});

describe("areas", () => {
  it("refuses an area the restaurant does not have", () => {
    const noBar = fixtureRestaurant({ areas: r.areas.filter((a) => a.kind !== "bar") });
    expect([code({ area: "bar" }), code({ area: "bar" }, noBar)]).toEqual(["OFFERED", "NO_SUCH_AREA"]);
  });

  it("books the private room for six or more", () => {
    expect([code({ area: "private-room", partySize: 5 }), code({ area: "private-room", partySize: 6 })]).toEqual(["AREA_MIN_PARTY", "OFFERED"]);
  });

  it("books an open-air terrace from the day its season opens", () => {
    expect([code({ area: "terrace", date: "2027-03-31" }), code({ area: "terrace", date: "2027-04-01" })]).toEqual(["TERRACE_CLOSED", "OFFERED"]);
    const covered = fixtureRestaurant({ areas: r.areas.map((a) => (a.kind === "terrace" ? { kind: a.kind, name: a.name, tables: a.tables, covered: true, heated: true } : a)) });
    expect(code({ area: "terrace", date: "2027-03-31" }, covered)).toBe("OFFERED");
  });

  it("tells a party the area never seats from one it has no table for just now", () => {
    expect(code({ area: "bar", partySize: 3 })).toBe("PARTY_DOES_NOT_FIT");
    expect(code({ area: "bar" }, r, { blocks: [block({ area: "bar", count: 2 })], reservations: [] })).toBe("NO_TABLE");
  });
});

describe("tables", () => {
  const full = (seats: number, count: number) => block({ seats, count });

  it("offers two tables pushed together in the dining room when the six-top is taken", () => {
    const day = { blocks: [full(6, 1)], reservations: [] };
    expect(offerFor(r, ask({ partySize: 6 }), day)).toMatchObject({ ok: true, offer: { tables: [4, 2], combined: true } });
    expect(offerFor(r, ask({ partySize: 5 }), day)).toMatchObject({ ok: true, offer: { tables: [4, 2], combined: true } });
  });

  it("never does at the counter: four fit only on its run of four", () => {
    expect(offerFor(r, ask({ area: "counter", partySize: 4 }), EMPTY)).toMatchObject({ ok: true, offer: { tables: [4], combined: false } });
    expect(code({ area: "counter", partySize: 4 }, r, { blocks: [block({ area: "counter", seats: 4 })], reservations: [] })).toBe("NO_TABLE");
  });

  it("has no table when every one that fits is taken for part of the party's time", () => {
    const day = { blocks: [full(2, 2), full(4, 2), full(6, 1)], reservations: [] };
    expect(code({}, r, day)).toBe("NO_TABLE");
    // One two-top let go at 20:30: a party sitting down then has it.
    const freed = { blocks: [full(2, 1), block({ seats: 2, count: 1, to: "20:30" }), full(4, 2), full(6, 1)], reservations: [] };
    expect([code({ time: "20:00" }, r, freed), code({ time: "20:30" }, r, freed)]).toEqual(["NO_TABLE", "OFFERED"]);
  });
});

describe("set menus", () => {
  const menu = { menuId: "r-fix-01-m1", date: THURSDAY, time: "18:30" };

  it("offers a seating with its prepayment and its own cancellation window", () => {
    expect(offerFor(r, ask(menu), EMPTY)).toMatchObject({ ok: true, offer: { minutes: 150, until: "21:00", deposit: null, prepaid: { menu: 190, pairing: 0, serviceCharge: 23.75, total: 213.75 }, dueNow: 213.75, cancellation: { freeUntilHours: 72, freeUntil: "2027-03-01T18:30:00Z" } } });
    expect(offerFor(r, ask({ ...menu, pairing: true }), EMPTY)).toMatchObject({ ok: true, offer: { pairing: true, dueNow: 337.5 } });
  });

  it("is served on its days, at its seatings, to its party sizes, in its area: one thing wrong at a time", () => {
    expect(code({ ...menu, date: "2027-03-03" })).toBe("MENU_NOT_SERVED");
    expect(code({ ...menu, time: "19:00" })).toBe("NOT_A_SEATING_TIME");
    expect([code({ ...menu, partySize: 1 }), code({ ...menu, partySize: 7 })]).toEqual(["MENU_PARTY_SIZE", "MENU_PARTY_SIZE"]);
    expect(code({ ...menu, area: "counter" })).toBe("MENU_AREA");
    expect(code({ ...menu, menuId: "r-fix-01-m9" })).toBe("UNKNOWN_MENU");
  });

  it("carries no deposit of its own: on a prime-time Friday the prepayment is all that is due", () => {
    expect(offerFor(r, ask({ ...menu, date: FRIDAY, time: "21:00", partySize: 6 }), EMPTY)).toMatchObject({ ok: true, offer: { deposit: null, dueNow: 641.25 } });
  });
});

describe("a restaurant's day", () => {
  it("lists every seating time with the areas that have a table, and what each would take now", () => {
    const found = findTables(r, { date: SATURDAY, partySize: 2, children: 0 }, EMPTY);
    if (!found.ok) throw new Error(found.problem.code);
    expect(found.day.slots.map((s) => s.time)).toEqual(["12:00", "12:30", "13:00", "13:30", "14:00", "14:30", "18:00", "18:30", "19:00", "19:30", "20:00", "20:30", "21:00", "21:30"]);
    const dueAt = (time: string) => found.day.slots.find((s) => s.time === time)?.areas.map((a) => [a.area, a.dueNow]);
    // The terrace's season has not opened; the private room is for six or more.
    expect(dueAt("18:00")).toEqual([["dining-room", 0], ["bar", 0], ["counter", 0]]);
    expect(dueAt("19:30")).toEqual([["dining-room", 30], ["bar", 30], ["counter", 30]]);
    // One sitting alone, when asked.
    const lunch = findTables(r, { date: SATURDAY, partySize: 2, children: 0, service: "lunch" }, EMPTY);
    expect(lunch.ok && lunch.day.slots.map((s) => s.time)).toEqual(["12:00", "12:30", "13:00", "13:30", "14:00", "14:30"]);
    expect(found.day.setMenus).toEqual([{ menuId: "r-fix-01-m1", name: "Tasting Menu", area: "dining-room", pricePerPerson: 95, prepaid: { menu: 190, pairing: 0, serviceCharge: 23.75, total: 213.75 }, seatings: [{ time: "18:30", available: true }, { time: "21:00", available: true }] }]);
  });

  it("answers a closed day with why, and refuses a day nobody could book", () => {
    expect(findTables(r, { date: "2027-03-15", partySize: 2, children: 0 }, EMPTY)).toMatchObject({ ok: true, day: { open: false, closed: "Osteria Fixture is closed every Monday", slots: [] } });
    expect(findTables(r, { date: "2027-02-27", partySize: 2, children: 0 }, EMPTY)).toMatchObject({ ok: false, problem: { code: "IN_THE_PAST" } });
    expect(findTables(r, { date: QUIET, partySize: 9, children: 0 }, EMPTY)).toMatchObject({ ok: false, problem: { code: "PARTY_TOO_LARGE" } });
  });

  it("shows a full seating time as not available, and leaves out the areas a party with a child may not sit in", () => {
    const full = { blocks: r.areas.flatMap((a) => a.tables.map((g) => block({ area: a.kind, seats: g.seats, count: g.count, from: "18:00", to: "19:30" }))), reservations: [] };
    const found = findTables(r, { date: QUIET, partySize: 2, children: 0 }, full);
    if (!found.ok) throw new Error(found.problem.code);
    expect(found.day.slots.map((s) => [s.time, s.available]).slice(0, 5)).toEqual([["18:00", false], ["18:30", false], ["19:00", false], ["19:30", true], ["20:00", true]]);
    const withChild = findTables(r, { date: QUIET, partySize: 2, children: 1 }, EMPTY);
    if (!withChild.ok) throw new Error(withChild.problem.code);
    expect(withChild.day.slots.find((s) => s.time === "18:00")?.areas.map((a) => a.area)).toEqual(["dining-room"]);
    expect(withChild.day.slots.find((s) => s.time === "20:00")?.available).toBe(false);
  });

  it("finds the free seating times within an hour of a time", () => {
    expect(timesNear(r, { date: QUIET, time: "19:00", partySize: 2, children: 0 }, EMPTY)).toEqual(["18:00", "18:30", "19:00", "19:30", "20:00"]);
    expect(timesNear(r, { date: "2027-03-15", time: "19:00", partySize: 2, children: 0 }, EMPTY)).toEqual([]);
  });
});

describe("the order the site refuses in", () => {
  it("is one list of checks, each a rule of its own", () => {
    expect(OFFER_CHECKS.map((c) => c.name)).toEqual(["party", "date", "window", "closed", "largest party", "seating time", "area", "children", "fits"]);
  });
});
