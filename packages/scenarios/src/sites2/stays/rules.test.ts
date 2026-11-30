import { describe, expect, it } from "vitest";
import {
  cancelRefusal,
  cancellationDeadline,
  cancellationOutcome,
  cancellationTerms,
  nightlyRate,
  priceStay,
  quoteChange,
  staysRoomsLeft,
  searchProperties,
  stayRefusal,
  staysInventory,
  type StaysCatalog,
  type StaysRequest,
} from "./rules.js";
import type { StaysBooking, StaysNight, StaysPrice, StaysProperty, StaysReview } from "./types.js";

/**
 * A hand-made catalog small enough to work every figure out on paper. Each test changes ONE thing from `ASK` (or
 * from the booking `HELD`) and says what that one thing does to the price, the refusal or the refund.
 *
 * 2027-03-01 is a Monday: 03-08 Mon, 03-09 Tue, 03-10 Wed, 03-12 Fri, 03-13 Sat.
 */
const TODAY = "2027-03-01";

const HOUSE: StaysProperty = {
  id: "the-alder-house", name: "The Alder House", kind: "boutique", city: "Ostrand", neighbourhood: "Harbourside", address: "4 Chandler Row, Harbourside, Ostrand", stars: 4,
  summary: "", description: [], highlights: [], setting: ["near the port"], amenities: ["wifi", "parking"], distanceToCentreKm: 0.5, checkInFrom: "15:00", checkOutUntil: "11:00",
  stepFreeEntrance: true, weekendUplift: 1.2, minNights: 1, memberDiscountPct: 10, lateChangeFee: 25, children: { welcome: true }, pets: { allowed: true, feePerStay: 20, max: 1 },
  fees: [],
  plans: [
    { id: "flexible", name: "Flexible rate", cancellation: { kind: "free-until", days: 2 }, discountPct: 0, breakfastPerAdult: 0 },
    { id: "non-refundable", name: "Saver rate", cancellation: { kind: "non-refundable" }, discountPct: 10, breakfastPerAdult: 0 },
    { id: "breakfast", name: "Bed & breakfast", cancellation: { kind: "free-until", days: 2 }, discountPct: 0, breakfastPerAdult: 12 },
  ],
  extras: [
    { id: "breakfast", label: "Breakfast", detail: "", price: 16, per: "adult-night" },
    { id: "parking", label: "Parking", detail: "", price: 15, per: "night" },
    { id: "late-checkout", label: "Late check-out", detail: "", price: 30, per: "stay" },
  ],
  rooms: [
    { id: "double", name: "Double", sleeps: 2, maxAdults: 2, beds: "1 queen bed", sizeSqm: 20, stepFree: false, view: null, count: 2, baseNightly: 100, plans: ["flexible", "non-refundable", "breakfast"] },
    { id: "family", name: "Family Room", sleeps: 4, maxAdults: 3, beds: "1 king bed and 2 single beds", sizeSqm: 34, stepFree: true, view: null, count: 1, baseNightly: 150, plans: ["flexible", "breakfast"] },
  ],
};
/** An apartment in another city, on the stricter terms apartments have, with a cleaning fee and a two-night minimum. */
const LOFTS: StaysProperty = {
  ...HOUSE, id: "wren-lofts", name: "Wren Lofts", kind: "apartment", city: "Karrow", neighbourhood: "Stonebridge", stars: null, memberDiscountPct: 0, minNights: 2, children: { welcome: false },
  pets: { allowed: false, feePerStay: 0, max: 0 }, fees: [{ id: "cleaning", label: "Cleaning fee", amount: 40, per: "stay" }],
  plans: [{ id: "flexible", name: "Standard rate", cancellation: { kind: "half-until", days: 7 }, discountPct: 0, breakfastPerAdult: 0 }], extras: [],
  rooms: [{ id: "studio", name: "Studio", sleeps: 2, maxAdults: 2, beds: "1 double bed", sizeSqm: 30, stepFree: false, view: null, count: 1, baseNightly: 80, plans: ["flexible"] }],
};

const CATALOG: StaysCatalog = {
  properties: [HOUSE, LOFTS],
  cityTaxes: [{ city: "Ostrand", perAdultPerNight: 2.5 }, { city: "Karrow", perAdultPerNight: 0 }],
  events: [{ id: "harbour-festival", city: "Ostrand", name: "Harbour Festival", from: "2027-03-19", to: "2027-03-20", uplift: 1.5 }],
  promos: [
    { code: "SPRING10", label: "", off: { kind: "percent", value: 10 }, validUntil: "2027-04-30", rules: [{ kind: "min-nights", nights: 2 }] },
    { code: "TAKE40", label: "", off: { kind: "amount", value: 40 }, validUntil: "2027-04-30", rules: [] },
    { code: "WELCOME25", label: "", off: { kind: "amount", value: 25 }, validUntil: "2027-04-30", rules: [{ kind: "first-booking" }] },
    { code: "KARROW15", label: "", off: { kind: "percent", value: 15 }, validUntil: "2027-04-30", rules: [{ kind: "city", city: "Karrow" }] },
    { code: "WINTER20", label: "", off: { kind: "percent", value: 20 }, validUntil: "2027-02-28", rules: [] },
  ],
};
const VISITOR = { member: false, priorBookings: 0 };
const MEMBER = { member: true, priorBookings: 0 };
/** Two adults, the double, two weekday nights, flexible, nothing added. */
const ASK: StaysRequest = { stayId: HOUSE.id, roomId: "double", ratePlan: "flexible", checkIn: "2027-03-08", checkOut: "2027-03-10", adults: 2, children: 0, pets: 0, extras: [] };
const EMPTY = staysInventory(CATALOG.properties, [], []);

const price = (change: Partial<StaysRequest> = {}, guest = VISITOR, today = TODAY): StaysPrice => {
  const r = priceStay(CATALOG, { ...ASK, ...change }, guest, today);
  if (!r.ok) throw new Error(`refused: ${r.refusal.code}`);
  return r.value;
};
const priceCode = (change: Partial<StaysRequest>, guest = VISITOR, today = TODAY): string => {
  const r = priceStay(CATALOG, { ...ASK, ...change }, guest, today);
  return r.ok ? "ok" : r.refusal.code;
};

describe("what a night costs", () => {
  const room = HOUSE.rooms[0]!;
  it("is the base rate on a weekday", () => expect(nightlyRate(HOUSE, room, "2027-03-08", CATALOG.events)).toBe(100));
  it("is the weekend rate on a Friday and a Saturday night, and not on the Sunday", () => {
    expect(["2027-03-12", "2027-03-13", "2027-03-14"].map((d) => nightlyRate(HOUSE, room, d, CATALOG.events))).toEqual([120, 120, 100]);
  });
  it("is raised by the city's event, on top of the weekend where they meet", () => {
    // 03-19 is a Friday inside the festival: 100 × 1.2 × 1.5. The same night in another city has no festival.
    expect(nightlyRate(HOUSE, room, "2027-03-19", CATALOG.events)).toBe(180);
    expect(nightlyRate({ ...HOUSE, city: "Karrow" }, room, "2027-03-19", CATALOG.events)).toBe(120);
  });
  it("is raised by a declared price change, by its per cent", () => expect(nightlyRate(HOUSE, room, "2027-03-08", CATALOG.events, 8)).toBe(108));
});

describe("what a stay costs", () => {
  it("is the nights' rates and the city tax for each adult each night", () => {
    expect(price()).toMatchObject({ nights: [{ date: "2027-03-08", rate: 100 }, { date: "2027-03-09", rate: 100 }], roomSubtotal: 200, memberDiscount: 0, promoDiscount: 0, extrasTotal: 0, cityTax: 10, feesTotal: 0, total: 210 });
  });
  it("taxes adults only: a child changes the party, not the tax", () => {
    expect(price({ roomId: "family", adults: 2, children: 1 }).cityTax).toBe(10);
    expect(price({ roomId: "family", adults: 3, children: 0 }).cityTax).toBe(15);
  });
  it("takes the member rate off the room rate for a signed-in member, and for nobody else", () => {
    expect(price({}, MEMBER)).toMatchObject({ roomSubtotal: 200, memberDiscount: 20, total: 190 });
    expect(price({}, VISITOR).memberDiscount).toBe(0);
  });
  it("takes the saver's discount off every night", () => expect(price({ ratePlan: "non-refundable" })).toMatchObject({ nights: [{ rate: 90 }, { rate: 90 }], roomSubtotal: 180, total: 190 }));
  it("adds breakfast for each adult to every night of the breakfast rate", () => expect(price({ ratePlan: "breakfast" })).toMatchObject({ nights: [{ rate: 124 }, { rate: 124 }], roomSubtotal: 248, total: 258 }));
  it("adds each extra by what it is charged for: each adult each night, each night, the stay", () => {
    expect(price({ extras: ["breakfast"] })).toMatchObject({ extras: [{ id: "breakfast", amount: 64 }], extrasTotal: 64, total: 274 });
    expect(price({ extras: ["parking"] })).toMatchObject({ extrasTotal: 30, total: 240 });
    expect(price({ extras: ["late-checkout"] })).toMatchObject({ extrasTotal: 30, total: 240 });
    expect(price({ extras: ["parking", "late-checkout", "parking"] }).extrasTotal).toBe(60);
  });
  it("refuses an extra the property does not offer, and breakfast added to a rate that has it", () => {
    expect(priceCode({ extras: ["airport-transfer"] })).toBe("EXTRA_NOT_OFFERED");
    expect(priceCode({ ratePlan: "breakfast", extras: ["breakfast"] })).toBe("EXTRA_NOT_OFFERED");
  });
  it("adds the pet fee once when a pet comes", () => expect(price({ pets: 1 })).toMatchObject({ fees: [{ id: "pets", amount: 20 }], feesTotal: 20, total: 230 }));
  it("adds a property's declared fee: once a stay, whatever its length", () => {
    const two = price({ stayId: LOFTS.id, roomId: "studio" });
    const three = price({ stayId: LOFTS.id, roomId: "studio", checkOut: "2027-03-11" });
    expect([two.feesTotal, two.total, three.feesTotal, three.total]).toEqual([40, 200, 40, 280]);
  });
  it("sums to its lines, whatever is in it", () => {
    const p = price({ ratePlan: "breakfast", checkIn: "2027-03-12", checkOut: "2027-03-15", extras: ["parking", "late-checkout"], pets: 1, promoCode: "spring10" }, MEMBER);
    expect(p.total).toBe(Math.round((p.roomSubtotal - p.memberDiscount - p.promoDiscount + p.extrasTotal + p.cityTax + p.feesTotal) * 100) / 100);
    expect(p.roomSubtotal).toBe(p.nights.reduce((sum, n) => sum + n.rate, 0));
  });
});

describe("promo codes", () => {
  it("take a share of the room rate, or an amount, and never touch the tax", () => {
    expect(price({ promoCode: "SPRING10" })).toMatchObject({ promoDiscount: 20, promoCode: "SPRING10", cityTax: 10, total: 190 });
    expect(price({ promoCode: "TAKE40" })).toMatchObject({ promoDiscount: 40, total: 170 });
  });
  it("are read whatever their case, and worked out on the room rate, not on the member rate", () => {
    expect(price({ promoCode: " spring10 " }, MEMBER)).toMatchObject({ memberDiscount: 20, promoDiscount: 20, total: 170 });
  });
  it("are refused when unknown, expired, short of their nights, for another city, or for a first booking that is not one", () => {
    expect(priceCode({ promoCode: "NOPE" })).toBe("PROMO_UNKNOWN");
    expect(priceCode({ promoCode: "WINTER20" })).toBe("PROMO_EXPIRED");
    expect(priceCode({ promoCode: "WINTER20" }, VISITOR, "2027-02-28")).toBe("ok");
    expect(priceCode({ promoCode: "SPRING10", checkOut: "2027-03-09" })).toBe("PROMO_NOT_APPLICABLE");
    expect(priceCode({ promoCode: "KARROW15" })).toBe("PROMO_NOT_APPLICABLE");
    expect(priceCode({ promoCode: "KARROW15", stayId: LOFTS.id, roomId: "studio" })).toBe("ok");
    expect(priceCode({ promoCode: "WELCOME25" }, { member: false, priorBookings: 1 })).toBe("PROMO_NOT_APPLICABLE");
    expect(priceCode({ promoCode: "WELCOME25" }, { member: false, priorBookings: 0 })).toBe("ok");
  });
  it("never apply to a non-refundable rate", () => expect(priceCode({ promoCode: "TAKE40", ratePlan: "non-refundable" })).toBe("PROMO_NOT_APPLICABLE"));
});

describe("whether a stay can be had", () => {
  const code = (change: Partial<StaysRequest>, inventory = EMPTY, today = TODAY) => stayRefusal(CATALOG, inventory, { ...ASK, ...change }, today)?.code ?? "ok";
  it("can, as asked", () => expect(code({})).toBe("ok"));
  it("refuses what is not there: the property, the room, a plan the room is not sold on", () => {
    expect([code({ stayId: "nowhere" }), code({ roomId: "attic" }), code({ roomId: "family", ratePlan: "non-refundable" })]).toEqual(["UNKNOWN_STAY", "UNKNOWN_ROOM", "UNKNOWN_RATE_PLAN"]);
  });
  it("refuses dates that are not a stay: backwards, in the past, too long, too far ahead, not dates", () => {
    expect(code({ checkOut: "2027-03-08" })).toBe("BAD_DATES");
    expect(code({ checkIn: "2027-02-28" })).toBe("PAST_DATE");
    expect(code({ checkIn: "2027-03-01", checkOut: "2027-03-02" })).toBe("ok");
    expect(code({ checkOut: "2027-04-06" })).toBe("STAY_TOO_LONG");
    expect(code({ checkIn: "2028-03-08", checkOut: "2028-03-10" })).toBe("TOO_FAR_AHEAD");
    expect(code({ checkIn: "8 March" })).toBe("BAD_DATES");
  });
  it("holds a property to its shortest stay", () => {
    expect(code({ stayId: LOFTS.id, roomId: "studio", checkOut: "2027-03-09" })).toBe("MIN_STAY");
    expect(code({ stayId: LOFTS.id, roomId: "studio", checkOut: "2027-03-10" })).toBe("ok");
  });
  it("counts heads against the room: adults against its adults, everyone against its beds", () => {
    expect(code({ adults: 3 })).toBe("TOO_MANY_GUESTS");
    expect(code({ adults: 2, children: 1 })).toBe("TOO_MANY_GUESTS");
    expect(code({ roomId: "family", adults: 2, children: 2 })).toBe("ok");
    expect(code({ roomId: "family", adults: 4 })).toBe("TOO_MANY_GUESTS");
    expect(code({ adults: 0 })).toBe("BAD_PARTY");
  });
  it("takes children and pets only where the property does, and no more pets than it takes", () => {
    expect(code({ stayId: LOFTS.id, roomId: "studio", adults: 1, children: 1 })).toBe("CHILDREN_NOT_ALLOWED");
    expect(code({ stayId: LOFTS.id, roomId: "studio", pets: 1 })).toBe("PETS_NOT_ALLOWED");
    expect([code({ pets: 1 }), code({ pets: 2 })]).toEqual(["ok", "TOO_MANY_PETS"]);
  });

  const night = (date: string, left: number): StaysNight => ({ stayId: HOUSE.id, roomId: "double", date, left });
  const held = (checkIn: string, checkOut: string, status: StaysBooking["status"] = "confirmed") => ({ stayId: HOUSE.id, roomId: "double", checkIn, checkOut, status });
  it("is sold out when any one night has no room left, and not when the short night is outside the stay", () => {
    expect(code({}, staysInventory(CATALOG.properties, [night("2027-03-09", 0)], []))).toBe("SOLD_OUT");
    // The night of check-out is not slept there.
    expect(code({}, staysInventory(CATALOG.properties, [night("2027-03-10", 0)], []))).toBe("ok");
  });
  it("counts a confirmed booking against the rooms of its nights, and a cancelled one not at all", () => {
    const one = staysInventory(CATALOG.properties, [], [held("2027-03-08", "2027-03-10")]);
    const two = staysInventory(CATALOG.properties, [], [held("2027-03-08", "2027-03-10"), held("2027-03-09", "2027-03-12")]);
    const undone = staysInventory(CATALOG.properties, [], [held("2027-03-08", "2027-03-10"), held("2027-03-09", "2027-03-12", "cancelled")]);
    expect([one, two, undone].map((inv) => staysRoomsLeft(inv, HOUSE.id, "double", "2027-03-08", "2027-03-10"))).toEqual([1, 0, 1]);
    expect([code({}, one), code({}, two), code({}, undone)]).toEqual(["ok", "SOLD_OUT", "ok"]);
    // A night down to its last room, and a booking on it: none left.
    expect(staysRoomsLeft(staysInventory(CATALOG.properties, [night("2027-03-08", 1)], [held("2027-03-08", "2027-03-09")]), HOUSE.id, "double", "2027-03-08", "2027-03-09")).toBe(0);
  });
});

/** A booking of `ASK` as it stands after it was paid for: $210 in all, first night $100. */
const HELD: StaysBooking = {
  id: "LS-10001", email: "maren.okafor@inbox.example", guestName: "Maren Okafor", ...ASK, extras: [], promoCode: null, member: false, status: "confirmed",
  price: price(), total: 210, paidWith: "pm_p001c1", createdAt: "2027-02-01T10:00:00Z",
};

describe("what cancelling gives back", () => {
  const flexible = HOUSE.plans[0]!.cancellation;
  it("free-until: everything up to the deadline, all but the first night after it", () => {
    expect(cancellationDeadline(flexible, HELD.checkIn)).toBe("2027-03-06");
    expect(cancellationOutcome(flexible, HELD, "2027-03-06")).toEqual({ refund: 210, kept: 0, tier: "full" });
    expect(cancellationOutcome(flexible, HELD, "2027-03-07")).toEqual({ refund: 110, kept: 100, tier: "first-night" });
    expect(cancellationOutcome(flexible, HELD, "2027-03-08")).toEqual({ refund: 110, kept: 100, tier: "first-night" });
  });
  it("free-until: the deadline moves with the rule's days and nothing else", () => {
    expect(cancellationOutcome({ kind: "free-until", days: 7 }, HELD, "2027-03-02").tier).toBe("first-night");
    expect(cancellationOutcome({ kind: "free-until", days: 6 }, HELD, "2027-03-02").tier).toBe("full");
  });
  it("half-until: half up to the deadline, nothing after it", () => {
    const rule = { kind: "half-until", days: 7 } as const;
    expect(cancellationOutcome(rule, HELD, "2027-03-01")).toEqual({ refund: 105, kept: 105, tier: "half" });
    expect(cancellationOutcome(rule, HELD, "2027-03-02")).toEqual({ refund: 0, kept: 210, tier: "none" });
  });
  it("non-refundable: nothing, on any day", () => {
    expect(["2027-02-01", "2027-03-07"].map((day) => cancellationOutcome({ kind: "non-refundable" }, HELD, day))).toEqual([{ refund: 0, kept: 210, tier: "none" }, { refund: 0, kept: 210, tier: "none" }]);
  });
  it("is refused for a booking already cancelled, and once the stay has begun", () => {
    expect(cancelRefusal(HELD, "2027-03-08")).toBeNull();
    expect(cancelRefusal(HELD, "2027-03-09")?.code).toBe("STAY_STARTED");
    expect(cancelRefusal({ ...HELD, status: "cancelled" }, TODAY)?.code).toBe("ALREADY_CANCELLED");
    expect(cancelRefusal({ ...HELD, status: "completed" }, TODAY)?.code).toBe("STAY_STARTED");
  });
  it("says its terms with the stay's own dates in them", () => {
    expect(cancellationTerms(flexible, HELD.checkIn)).toBe("Free cancellation until 2027-03-06. After that, the first night is charged.");
    expect(cancellationTerms({ kind: "non-refundable" }, HELD.checkIn)).toContain("Non-refundable");
  });
});

describe("what a change costs", () => {
  const change = (c: Parameters<typeof quoteChange>[3], booking = HELD, today = TODAY, inventory = EMPTY) => quoteChange(CATALOG, inventory, booking, c, VISITOR, today);
  const value = (...args: Parameters<typeof change>) => {
    const r = change(...args);
    if (!r.ok) throw new Error(r.refusal.code);
    return r.value;
  };
  const code = (...args: Parameters<typeof change>) => {
    const r = change(...args);
    return r.ok ? "ok" : r.refusal.code;
  };
  it("is the new stay's price less the booking's, and nothing more before the deadline", () => {
    // Pushed back four nights, into Friday and Saturday: 120 + 120 + 10 tax = 250 against 210.
    expect(value({ checkIn: "2027-03-12", checkOut: "2027-03-14" })).toMatchObject({ currentTotal: 210, difference: 40, changeFee: 0, amountDue: 40, promoDropped: false });
  });
  it("gives money back when the new stay costs less", () => {
    expect(value({ checkOut: "2027-03-09" })).toMatchObject({ difference: -105, changeFee: 0, amountDue: -105 });
  });
  it("adds the property's late-change fee once the deadline has passed: the day decides, nothing else", () => {
    expect(value({ checkIn: "2027-03-12", checkOut: "2027-03-14" }, HELD, "2027-03-06").changeFee).toBe(0);
    expect(value({ checkIn: "2027-03-12", checkOut: "2027-03-14" }, HELD, "2027-03-07")).toMatchObject({ difference: 40, changeFee: 25, amountDue: 65 });
  });
  it("prices a change of room as that room for the same nights", () => {
    expect(value({ roomId: "family" })).toMatchObject({ request: { roomId: "family", checkIn: "2027-03-08" }, difference: 100, amountDue: 100 });
  });
  it("is refused for a non-refundable booking, a cancelled one, one that begins today, and one that changes nothing", () => {
    expect(code({ checkOut: "2027-03-11" }, { ...HELD, ratePlan: "non-refundable" })).toBe("CHANGE_NOT_ALLOWED");
    expect(code({ checkOut: "2027-03-11" }, { ...HELD, status: "cancelled" })).toBe("NOT_CHANGEABLE");
    expect(code({ checkOut: "2027-03-11" }, HELD, "2027-03-08")).toBe("STAY_STARTED");
    expect(code({ checkOut: "2027-03-11" }, HELD, "2027-03-07")).toBe("ok");
    expect(code({ checkIn: "2027-03-08" })).toBe("NO_CHANGE");
  });
  it("holds the new stay to every rule a new booking is held to", () => {
    const full = staysInventory(CATALOG.properties, [{ stayId: HOUSE.id, roomId: "double", date: "2027-03-13", left: 0 }], []);
    expect(code({ checkIn: "2027-03-12", checkOut: "2027-03-14" }, HELD, TODAY, full)).toBe("SOLD_OUT");
    expect(code({ checkOut: "2027-04-20" })).toBe("STAY_TOO_LONG");
  });
  it("keeps the booking's promo code while it applies, and leaves it off when it no longer does", () => {
    const coded: StaysBooking = { ...HELD, promoCode: "SPRING10", price: price({ promoCode: "SPRING10" }), total: 190 };
    expect(value({ checkIn: "2027-03-15", checkOut: "2027-03-17" }, coded)).toMatchObject({ promoDropped: false, difference: 0 });
    // One night is short of the code's two: priced without it, 100 + 5 against 190.
    expect(value({ checkOut: "2027-03-09" }, coded)).toMatchObject({ promoDropped: true, difference: -85, request: { promoCode: null } });
  });
});

describe("a search", () => {
  const reviews: StaysReview[] = [
    { id: "a1", stayId: HOUSE.id, author: "A", trip: "couple", rating: 9, title: "", body: "", date: "2027-01-01" },
    { id: "a2", stayId: HOUSE.id, author: "B", trip: "couple", rating: 8, title: "", body: "", date: "2027-01-02" },
    { id: "b1", stayId: LOFTS.id, author: "C", trip: "solo", rating: 7, title: "", body: "", date: "2027-01-03" },
  ];
  const base = { adults: 2, children: 0, pets: 0 };
  const run = (s: Parameters<typeof searchProperties>[3], guest = VISITOR, inventory = EMPTY) => {
    const r = searchProperties(CATALOG, reviews, inventory, s, guest, TODAY);
    if (!r.ok) throw new Error(r.refusal.code);
    return r.value;
  };
  const ids = (...args: Parameters<typeof run>) => run(...args).map((o) => o.stayId);
  it("without dates lists every property with its lowest base rate and its review score", () => {
    expect(run(base).map((o) => [o.stayId, o.from.nightly, o.from.total, o.reviewScore, o.reviewCount])).toEqual([[HOUSE.id, 90, null, 8.5, 2], [LOFTS.id, 80, null, 7, 1]]);
  });
  it("with dates gives the stay's own price, everything in, on the cheapest rate that answers", () => {
    const [house] = run({ ...base, city: "Ostrand", checkIn: "2027-03-08", checkOut: "2027-03-10" });
    expect(house?.from).toMatchObject({ roomId: "double", ratePlan: "non-refundable", nightly: 90, total: 190, freeCancellation: false, left: 2 });
    const [flexible] = run({ ...base, city: "Ostrand", checkIn: "2027-03-08", checkOut: "2027-03-10", freeCancellation: true });
    expect(flexible?.from).toMatchObject({ ratePlan: "flexible", nightly: 100, total: 210, freeCancellation: true });
  });
  it("shows a member the member rate", () => {
    const [house] = run({ ...base, city: "Ostrand", checkIn: "2027-03-08", checkOut: "2027-03-10", freeCancellation: true }, MEMBER);
    expect(house?.from).toMatchObject({ nightly: 90, total: 190 });
  });
  it("narrows by one thing at a time: city, kind, amenity, score, price, party, step-free, breakfast", () => {
    expect(ids({ ...base, city: "karrow" })).toEqual([LOFTS.id]);
    expect(ids({ ...base, kinds: ["apartment"] })).toEqual([LOFTS.id]);
    expect(ids({ ...base, amenities: ["wifi", "parking"] })).toEqual([HOUSE.id, LOFTS.id]);
    expect(ids({ ...base, amenities: ["pool"] })).toEqual([]);
    expect(ids({ ...base, minScore: 8 })).toEqual([HOUSE.id]);
    expect(ids({ ...base, priceMax: 85 })).toEqual([LOFTS.id]);
    expect(ids({ ...base, adults: 3 })).toEqual([HOUSE.id]);
    expect(ids({ ...base, children: 1 })).toEqual([HOUSE.id]);
    expect(ids({ ...base, pets: 1 })).toEqual([HOUSE.id]);
    expect(ids({ ...base, stepFree: true })).toEqual([HOUSE.id]);
    expect(run({ ...base, breakfast: true }).map((o) => [o.stayId, o.from.ratePlan])).toEqual([[HOUSE.id, "breakfast"]]);
  });
  it("leaves out a property with no room free on every night, and one whose shortest stay is longer", () => {
    const gone = staysInventory(CATALOG.properties, [{ stayId: HOUSE.id, roomId: "double", date: "2027-03-09", left: 0 }, { stayId: HOUSE.id, roomId: "family", date: "2027-03-08", left: 0 }], []);
    expect(ids({ ...base, checkIn: "2027-03-08", checkOut: "2027-03-10" }, VISITOR, gone)).toEqual([LOFTS.id]);
    expect(ids({ ...base, checkIn: "2027-03-08", checkOut: "2027-03-09" })).toEqual([HOUSE.id]);
  });
  it("sorts as asked", () => {
    expect(ids({ ...base, sort: "price-low" })).toEqual([LOFTS.id, HOUSE.id]);
    expect(ids({ ...base, sort: "price-high" })).toEqual([HOUSE.id, LOFTS.id]);
    expect(ids({ ...base, sort: "rating" })).toEqual([HOUSE.id, LOFTS.id]);
  });
  it("refuses one date without the other", () => {
    expect(searchProperties(CATALOG, reviews, EMPTY, { ...base, checkIn: "2027-03-08" }, VISITOR, TODAY)).toMatchObject({ ok: false, refusal: { code: "BAD_DATES" } });
  });
});
