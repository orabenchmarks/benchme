import { describe, expect, it } from "vitest";
import { TICKETS_EXTRAS } from "./content.js";
import { ticketsHoldQuote, type TicketsHoldContext, type TicketsHoldRequest } from "./hold.js";
import { TICKETS_AGE_RULE_DEFS, TICKETS_PARTY_CHECKS, TICKETS_TICKET_TYPE_DEFS, ticketsAgeOn, ticketsPartyProblem, ticketsTicketFor, ticketsTypesOf, ticketsTypesSold } from "./party.js";
import { TICKETS_POLICY } from "./policy.js";
import { TICKETS_BAND_DEFS, ticketsBandOf, ticketsBookingFee, ticketsPriceExtras, ticketsQuote, ticketsUnitPrice } from "./pricing.js";
import { TICKETS_AGE_RULES, TICKETS_TICKET_TYPES, type TicketsAgeRule, type TicketsEvent, type TicketsScreen, type TicketsShowing, type TicketsTicketType, type TicketsVenue } from "./types.js";

const SCREEN: TicketsScreen = {
  id: "t-s1", name: "Screen 1", kind: "standard",
  tiers: [{ code: "standard", name: "Standard" }, { code: "premium", name: "Premium" }],
  rows: [{ row: "A", section: "screen", tier: "standard", seats: "wcssssss" }, { row: "B", section: "screen", tier: "standard", seats: "ssssssss" }, { row: "C", section: "screen", tier: "standard", seats: "pppppppp" }],
  areas: [],
};
const VENUE: TicketsVenue = {
  id: "t", name: "Orrowen Test", kind: "cinema", city: "Ostrand", neighbourhood: "Harbourside", address: "1 Wharf Street", about: "",
  access: { stepFree: true, lift: true, accessibleToilets: true, hearingLoop: true, notes: "" }, parking: { price: 5, note: "" }, extras: ["combo-duo", "protection", "parking"], screens: [SCREEN],
};
const film = (ageRule: TicketsAgeRule = "PG", ticketTypes: TicketsTicketType[] = [...TICKETS_TICKET_TYPES]): TicketsEvent => ({
  id: "f", kind: "film", title: "The Test Reel", genre: "drama", tagline: "", synopsis: "", runtimeMinutes: 100, interval: false, ageRule, language: "English", subtitles: null, formats: ["2d"], people: [], ticketTypes,
});
/** Thursday 4 March 2027 at 19:00: neither a matinee nor Saver Tuesday nor a peak night. */
const SHOWING: TicketsShowing = {
  id: "sh-1", eventId: "f", venueId: "t", screenId: "t-s1", city: "Ostrand", date: "2027-03-04", time: "19:00", doorsTime: "18:45", format: "2d", access: [], band: "standard",
  prices: { standard: 12, premium: 15 }, memberSaving: null, status: "scheduled", change: null, sold: [], areaSold: {},
};
const context = (more: Partial<TicketsHoldContext> = {}): TicketsHoldContext => ({ event: film(), venue: VENUE, screen: SCREEN, showing: SHOWING, occupancy: { sold: new Set(), held: new Set(), areas: {} }, extras: TICKETS_EXTRAS, member: false, ...more });
const named = (...seats: [string, TicketsTicketType][]): TicketsHoldRequest => ({ seats: seats.map(([seat, type]) => ({ seat, type })) });
const partyCode = (rule: TicketsAgeRule, types: TicketsTicketType[], sold?: TicketsTicketType[]) => ticketsPartyProblem(film(rule, sold), types)?.code ?? null;

describe("the tickets of one order", () => {
  it("are at most eight", () => {
    expect(partyCode("PG", Array<TicketsTicketType>(8).fill("adult"))).toBeNull();
    expect(partyCode("PG", Array<TicketsTicketType>(9).fill("adult"))).toBe("TOO_MANY_TICKETS");
    expect(partyCode("PG", [])).toBe("NO_TICKETS");
    expect(TICKETS_POLICY.maxTickets).toBe(8);
  });

  // The same order of two adults and a child against each rule: only the rule differs from case to case.
  it.each([
    ["U", null], ["PG", null], ["12A", null], ["15", "AGE_RESTRICTED"], ["18", "AGE_RESTRICTED"],
    ["all-ages", null], ["14-with-adult", null], ["16+", "AGE_RESTRICTED"], ["18+", "AGE_RESTRICTED"],
  ] as const)("two adults and a child for a %s event: %s", (rule, expected) => {
    expect(partyCode(rule, ["adult", "adult", "child"])).toBe(expected);
  });

  // The same order of children alone: a rule that wants an adult refuses it, one that does not lets it through.
  it.each([["U", null], ["PG", null], ["12A", "ADULT_REQUIRED"], ["all-ages", null], ["14-with-adult", "ADULT_REQUIRED"]] as const)("two children on their own for a %s event: %s", (rule, expected) => {
    expect(partyCode(rule, ["child", "child"])).toBe(expected);
  });

  it("counts an adult or a senior as the adult a child comes with, and a student not", () => {
    expect(partyCode("12A", ["child", "senior"])).toBeNull();
    expect(partyCode("12A", ["child", "student"])).toBe("ADULT_REQUIRED");
  });

  it("sells no child ticket for an 18-rated film, alone or in a family bundle, and every other type", () => {
    expect(partyCode("18", ["adult", "student", "senior"])).toBeNull();
    expect(partyCode("18", ["child"])).toBe("AGE_RESTRICTED");
    expect(partyCode("18", ["family", "family", "family", "family"])).toBe("AGE_RESTRICTED");
    expect(ticketsTypesSold(film("18"))).toEqual(["adult", "student", "senior"]);
    expect(ticketsTypesSold(film("12A"))).toEqual([...TICKETS_TICKET_TYPES]);
  });

  it("sells the family bundle four seats at a time", () => {
    expect(partyCode("PG", ["family", "family", "family", "family"])).toBeNull();
    expect(partyCode("PG", ["family", "family", "family"])).toBe("FAMILY_BUNDLE_OF_FOUR");
    expect(partyCode("PG", [...Array<TicketsTicketType>(8).fill("family")])).toBeNull();
  });

  it("refuses a type the event does not sell", () => {
    expect(partyCode("all-ages", ["adult", "student"], ["adult", "child"])).toBe("TICKET_TYPE_NOT_SOLD");
  });

  it("says which ticket someone of an age needs, or that the event does not admit them", () => {
    expect([ticketsAgeOn("2012-03-01", "2027-03-01"), ticketsAgeOn("2012-03-02", "2027-03-01")]).toEqual([15, 14]);
    // The one thing varied is the age: 14 is the last year of a child ticket.
    expect([3, 14, 15, 40].map((age) => ticketsTicketFor(film("PG"), age))).toEqual(["child", "child", "adult", "adult"]);
    // And then the rule: a 15 admits nobody under 15, an 18 nobody under 18, with or without an adult.
    expect([14, 15, 17, 18].map((age) => ticketsTicketFor(film("15"), age))).toEqual([null, "adult", "adult", "adult"]);
    expect([15, 17, 18].map((age) => ticketsTicketFor(film("18"), age))).toEqual([null, null, "adult"]);
    expect([9, 15, 16].map((age) => ticketsTicketFor(film("16+", ["adult", "student"]), age))).toEqual([null, null, "adult"]);
    // An event that sells no child ticket and turns nobody away takes a child on an adult ticket.
    expect(ticketsTicketFor(film("14-with-adult", ["adult", "student"]), 10)).toBe("adult");
    for (const rule of TICKETS_AGE_RULES) expect([rule, TICKETS_AGE_RULE_DEFS[rule].minAge > 0]).toEqual([rule, TICKETS_AGE_RULE_DEFS[rule].children === "not-sold"]);
  });

  it("has a rule for every rating and a definition for every type, and reads counts in a fixed order", () => {
    expect(Object.keys(TICKETS_AGE_RULE_DEFS).sort()).toEqual([...TICKETS_AGE_RULES].sort());
    expect(Object.keys(TICKETS_TICKET_TYPE_DEFS)).toEqual([...TICKETS_TICKET_TYPES]);
    expect(ticketsTypesOf({ child: 1, adult: 2 })).toEqual(["adult", "adult", "child"]);
    expect(TICKETS_PARTY_CHECKS.map((c) => c.code)).toEqual(["NO_TICKETS", "TOO_MANY_TICKETS", "TICKET_TYPE_NOT_SOLD", "AGE_RESTRICTED", "ADULT_REQUIRED", "FAMILY_BUNDLE_OF_FOUR"]);
  });
});

describe("a ticket's price", () => {
  it("is the tier's adult price, moved by the band, times the type's share", () => {
    expect(TICKETS_TICKET_TYPES.map((t) => ticketsUnitPrice(SHOWING, "standard", t))).toEqual([12, 8.4, 10.2, 9.6, 9]);
    expect(ticketsUnitPrice(SHOWING, "premium", "adult")).toBe(15);
    expect(ticketsUnitPrice({ ...SHOWING, band: "matinee" }, "standard", "adult")).toBe(9);
    expect(ticketsUnitPrice({ ...SHOWING, band: "saver" }, "standard", "adult")).toBe(8);
    expect(ticketsUnitPrice({ ...SHOWING, band: "peak" }, "standard", "adult")).toBe(14);
    expect(ticketsUnitPrice({ ...SHOWING, band: "peak" }, "standard", "child")).toBe(9.8);
    expect(ticketsUnitPrice(SHOWING, "standard", "adult", { band: "peak" })).toBe(14);
  });

  it("puts a showing in the first band that applies to its day and time", () => {
    const band = (date: string, time: string, venue: "cinema" | "live" = "cinema") => ticketsBandOf(venue, date, time);
    // Monday 1 March 2027.
    expect([band("2027-03-01", "16:55"), band("2027-03-01", "17:00")]).toEqual(["matinee", "standard"]);
    // Tuesday is Saver Tuesday all day, matinee or not.
    expect([band("2027-03-02", "11:00"), band("2027-03-02", "20:00")]).toEqual(["saver", "saver"]);
    // Friday: peak from 18:00, a matinee before 17:00. Saturday has no matinee.
    expect([band("2027-03-05", "17:55"), band("2027-03-05", "18:00"), band("2027-03-06", "14:00"), band("2027-03-06", "18:00"), band("2027-03-07", "18:00")]).toEqual(["standard", "peak", "standard", "peak", "standard"]);
    expect([band("2027-03-05", "19:30", "live"), band("2027-03-04", "19:30", "live"), band("2027-03-02", "19:30", "live")]).toEqual(["gala", "standard", "standard"]);
    expect(TICKETS_BAND_DEFS.map((b) => [b.code, b.delta])).toEqual([["saver", -4], ["matinee", -3], ["peak", 2], ["gala", 6], ["standard", 0]]);
  });

  it("takes the member saving off for a member where the showing has one, and for nobody else", () => {
    const night = { ...SHOWING, memberSaving: 4 };
    expect([ticketsUnitPrice(night, "standard", "adult"), ticketsUnitPrice(night, "standard", "adult", { member: true }), ticketsUnitPrice(SHOWING, "standard", "adult", { member: true })]).toEqual([12, 8, 12]);
    expect(ticketsUnitPrice(night, "standard", "child", { member: true })).toBe(5.6);
  });
});

describe("the booking fee", () => {
  it("is so much a ticket, capped for the order, and nothing for a member", () => {
    expect([1, 2, 3, 4, 5, 8].map((n) => ticketsBookingFee("cinema", n, false))).toEqual([1.5, 3, 4.5, 6, 6, 6]);
    expect([1, 4, 5].map((n) => ticketsBookingFee("live", n, false))).toEqual([2.75, 11, 11]);
    expect(ticketsBookingFee("cinema", 5, true)).toBe(0);
  });
});

describe("extras", () => {
  const priced = (asked: { code: string; quantity?: number }[], tickets = 3, venue = VENUE) => ticketsPriceExtras(TICKETS_EXTRAS, venue, asked, tickets);

  it("are priced each, once an order, or on every ticket, by what they are", () => {
    expect(priced([{ code: "combo-duo", quantity: 2 }, { code: "parking", quantity: 4 }, { code: "protection" }])).toEqual([
      { code: "combo-duo", name: "Duo combo", quantity: 2, unitPrice: 16, total: 32 },
      { code: "parking", name: "Parking", quantity: 1, unitPrice: 5, total: 5 },
      { code: "protection", name: "Ticket protection", quantity: 3, unitPrice: 1.95, total: 5.85 },
    ]);
  });

  it("are refused where the venue does not offer them, and when asked for twice", () => {
    expect(priced([{ code: "combo-family" }])).toMatchObject({ code: "EXTRA_NOT_OFFERED" });
    expect(priced([{ code: "parking" }], 2, { ...VENUE, extras: ["combo-duo"], parking: null })).toMatchObject({ code: "EXTRA_NOT_OFFERED" });
    expect(priced([{ code: "combo-duo" }, { code: "combo-duo" }])).toMatchObject({ code: "EXTRA_TWICE" });
  });

  it("are never added to an order that did not ask", () => {
    const quote = ticketsQuote({ showing: SHOWING, venueKind: "cinema", lines: [{ seat: "B3", area: null, tier: "standard", type: "adult" }], fare: "standard", extras: [], member: false });
    expect(quote).toMatchObject({ extras: [], extrasTotal: 0, total: 13.5 });
  });
});

describe("a hold, decided whole", () => {
  const quote = (req: TicketsHoldRequest, more: Partial<TicketsHoldContext> = {}) => ticketsHoldQuote(context(more), req);

  it("itemises tickets, flex supplement, booking fee and extras, and sums them", () => {
    const q = quote({ ...named(["B3", "adult"], ["B4", "adult"], ["B5", "child"]), fare: "flex", extras: [{ code: "combo-duo" }, { code: "protection" }] });
    expect(q).toMatchObject({
      seats: ["B3", "B4", "B5"], area: null, fare: "flex", band: "standard", member: false,
      ticketsTotal: 32.4, flexTotal: 6, bookingFee: 4.5, extrasTotal: 21.85, total: 64.75, due: 64.75, exchange: null,
      terms: { exchangeableUntil: "2027-03-04T17:00:00Z", refundableUntil: "2027-03-03T19:00:00Z" },
    });
  });

  it("charges a member no booking fee, and a standard order no flex supplement and no refund deadline", () => {
    expect(quote(named(["B3", "adult"], ["B4", "adult"]))).toMatchObject({ ticketsTotal: 24, flexTotal: 0, bookingFee: 3, total: 27, terms: { refundableUntil: null } });
    expect(quote(named(["B3", "adult"], ["B4", "adult"]), { member: true })).toMatchObject({ ticketsTotal: 24, bookingFee: 0, total: 24, member: true });
  });

  it("prices each named seat in its own tier with its own type", () => {
    expect(quote(named(["C4", "adult"], ["C5", "child"]))).toMatchObject({ tickets: [{ seat: "C4", tier: "premium", type: "adult", price: 15 }, { seat: "C5", tier: "premium", type: "child", price: 10.5 }] });
  });

  it("finds the best places for a party, in ticket-type order, or says why not", () => {
    expect(quote({ best: { tickets: { child: 1, adult: 2 } } })).toMatchObject({ seats: ["B3", "B4", "B5"], tickets: [{ type: "adult" }, { type: "adult" }, { type: "child" }] });
    expect(quote({ best: { tier: "premium", tickets: { adult: 9 } } })).toMatchObject({ code: "TOO_MANY_TICKETS" });
    expect(quote({ best: { tickets: { adult: 2 } }, wheelchairUsers: 1 })).toMatchObject({ seats: ["A1", "A2"] });
  });

  it("is refused for both or neither way of choosing, a cancelled or started showing, the age rule, and flex at a live venue", () => {
    expect(quote({})).toMatchObject({ code: "BAD_SELECTION" });
    expect(quote({ ...named(["B3", "adult"]), best: { tickets: { adult: 1 } } })).toMatchObject({ code: "BAD_SELECTION" });
    expect(quote(named(["B3", "adult"]), { showing: { ...SHOWING, status: "cancelled" } })).toMatchObject({ code: "SHOWING_CANCELLED" });
    expect(quote(named(["B3", "adult"]), { now: "2027-03-04T19:00:00Z" })).toMatchObject({ code: "SHOWING_STARTED" });
    expect(quote(named(["B3", "adult"], ["B4", "child"]), { event: film("15") })).toMatchObject({ code: "AGE_RESTRICTED" });
    expect(quote({ ...named(["B3", "adult"]), fare: "flex" }, { venue: { ...VENUE, kind: "live" } })).toMatchObject({ code: "FLEX_NOT_OFFERED" });
    expect(quote(named(["B3", "adult"]), { venue: { ...VENUE, kind: "live" } })).toMatchObject({ bookingFee: 2.75 });
  });

  it("opens wheelchair spaces and companion seats to everyone in the last hour, and not a minute before", () => {
    const companion = named(["A2", "adult"], ["A3", "adult"]);
    expect(quote(companion, { now: "2027-03-04T17:59:00Z" })).toMatchObject({ code: "COMPANION_SEAT" });
    expect(quote(companion, { now: "2027-03-04T18:00:00Z" })).toMatchObject({ seats: ["A2", "A3"] });
    expect(TICKETS_POLICY.accessReleaseHours).toBe(1);
  });

  it("prices in the band it is told the showing has moved to", () => {
    expect(quote(named(["B3", "adult"]), { band: "peak" })).toMatchObject({ band: "peak", ticketsTotal: 14 });
  });
});
