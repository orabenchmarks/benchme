import { describe, expect, it } from "vitest";
import { cujV2 } from "../../cuj-v2/index.js";
import { atClock, withOperation, withSold } from "./fixtures.js";
import { AirRefusal } from "./rules/clock.js";
import { NO_SALES, bucketSizes, capacityOf, fareBucket, salesOf, takenSeats } from "./rules/inventory.js";
import { itinerariesOn, itineraryById, itineraryId, parseItineraryId } from "./rules/itineraries.js";
import { priceItinerary } from "./rules/pricing.js";
import { priceTrip, type TripRequest } from "./rules/quote.js";
import { searchFlights } from "./rules/search.js";
import { seatMap } from "./rules/seats.js";
import type { AirRows, LoyaltyMember } from "./types.js";

/**
 * The price of a trip, one thing varied per case: the fare family, the kind of passenger, the number of flights,
 * the seats left, the tier. The worked example is the first Velmora to Ostrand flight of a Monday three weeks out,
 * with ten seats sold: every number in it is written out, so a formula that moves shows where.
 */
const seeded = cujV2.generate(4242).air;
const DATE = "2027-03-22";
/** The example flight with ten economy seats sold: the cheapest bucket, with room for any party. */
const rows = withSold(seeded, "TM101", DATE, 10);
const ID = itineraryId(["TM101"], DATE);
const ADULT = { name: "Ada Quill", birthDate: "1990-04-02" };
const CHILD = { name: "Bo Quill", birthDate: "2019-06-11" };
const INFANT = { name: "Cy Quill", birthDate: "2026-01-20" };
const GALE: LoyaltyMember = { email: "ada@inbox.example", memberNumber: "TW-100001", tier: "gale", since: 2021 };
const ctx = { sales: NO_SALES, member: null, creditBalance: 0 };
const one = { adults: 1, children: 0, infants: 0 };
const quote = (request: Partial<TripRequest>, on: AirRows = rows, c = ctx) => priceTrip(on, { outboundItineraryId: ID, fareFamily: "basic", passengers: [ADULT], ...request }, c);
const codeOf = (fn: () => unknown): string => {
  try {
    fn();
  } catch (err) {
    if (err instanceof AirRefusal) return err.code;
    throw err;
  }
  return "ok";
};
const lineSum = (lines: { code: string; amount: number }[], code: string) => Math.round(lines.filter((l) => l.code === code).reduce((s, l) => s + l.amount, 0) * 100) / 100;

describe("the worked example", () => {
  it("is the flight the numbers below are worked from", () => {
    expect(rows.flights.find((f) => f.flightNumber === "TM101")).toMatchObject({ origin: "VLM", destination: "OST", departs: "06:05", arrives: "07:00", aircraft: "C180", baseFare: { economy: 90, business: 216 } });
    expect(rows.airports.find((a) => a.code === "VLM")?.departureFee).toBe(18.4);
    expect(capacityOf(rows, "TM101", "economy")).toBe(147);
    expect(bucketSizes(rows, "economy", 147)).toEqual([44, 36, 36, 31]);
  });

  it("prices one adult on Basic: the base fare by the weekday and the hour, tax on the fare, the airport's fee and the security fee", () => {
    // $90 base × 1.00 (Monday) × 0.90 (before 07:30) × 1.00 (cheapest bucket) = $81; tax 8% = $6.48; Velmora $18.40; security $5.60.
    const price = priceItinerary(rows, itineraryById(rows, ID), "basic", one, NO_SALES);
    expect(price).toMatchObject({ fare: 81, taxes: 30.48, total: 111.48, perAdult: 81, seatsLeftAtPrice: 34 });
    expect(price.lines.map((l) => [l.code, l.amount])).toEqual([["fare", 81], ["tax", 6.48], ["airport-fee", 18.4], ["security-fee", 5.6]]);
  });

  it.each([
    ["basic", 81, 111.48],
    ["standard", 113, 146.04],
    ["flex", 166, 203.28],
  ] as const)("adds the fare family's markup to the fare, and taxes it: %s is %i dollars, %d with taxes and fees", (family, fare, total) => {
    expect(priceItinerary(rows, itineraryById(rows, ID), family, one, NO_SALES)).toMatchObject({ fare, total });
  });

  it("prices Business from its own base fare and its own cabin's seats", () => {
    // $216 × 0.90 = $194.40, rounded to $194; tax $15.52.
    expect(priceItinerary(rows, itineraryById(rows, ID), "business", one, NO_SALES)).toMatchObject({ fare: 194, taxes: 39.52, cabin: "business" });
  });
});

describe("the day and the hour", () => {
  it("move the fare by the weekday alone when the flight and the bucket are the same", () => {
    // The Friday of the same week: × 1.22.
    const friday = withSold(seeded, "TM101", "2027-03-26", 10);
    expect(priceItinerary(friday, itineraryById(friday, itineraryId(["TM101"], "2027-03-26")), "basic", one, NO_SALES).fare).toBe(Math.round(90 * 1.22 * 0.9));
  });

  it("move the fare by the hour alone on the same route and day", () => {
    // TM103 leaves at 08:20, in the morning peak: × 1.15 where TM101 has × 0.90.
    const peak = withSold(rows, "TM103", DATE, 10);
    expect(peak.flights.find((f) => f.flightNumber === "TM103")?.departs).toBe("08:20");
    expect(priceItinerary(peak, itineraryById(peak, itineraryId(["TM103"], DATE)), "basic", one, NO_SALES).fare).toBe(Math.round(90 * 1.15));
  });
});

describe("fare buckets", () => {
  it.each([
    [43, 1, 81, 1],
    [44, 1, 96, 36],
    [80, 1, 115, 36],
    [116, 1, 142, 31],
  ])("with %i seats sold, a party of %i pays %i dollars a seat, with %i left at that fare", (sold, party, fare, left) => {
    const on = withSold(seeded, "TM101", DATE, sold);
    const price = priceItinerary(on, itineraryById(on, ID), "basic", { adults: party, children: 0, infants: 0 }, NO_SALES);
    expect([price.perAdult, price.seatsLeftAtPrice]).toEqual([fare, left]);
  });

  it("prices a whole party at the fare of the last seat it needs: two left at a fare is that fare for two and the next for three", () => {
    const on = withSold(seeded, "TM101", DATE, 42);
    const price = (adults: number) => priceItinerary(on, itineraryById(on, ID), "basic", { adults, children: 0, infants: 0 }, NO_SALES);
    expect([price(1).perAdult, price(1).seatsLeftAtPrice]).toEqual([81, 2]);
    expect(price(2).perAdult).toBe(81);
    expect(price(3).perAdult).toBe(96);
    expect(price(3).fare).toBe(288);
  });

  it("counts the workspace's own trips and a taken fault's seats on top of the rows", () => {
    const on = withSold(seeded, "TM101", DATE, 42);
    const fault = { flightNumber: "TM101", date: DATE, cabin: "economy" as const, seats: 2 };
    expect(fareBucket(on, "TM101", DATE, "economy", 1, NO_SALES)).toMatchObject({ index: 0, seatsLeftAtPrice: 2 });
    expect(fareBucket(on, "TM101", DATE, "economy", 1, salesOf([], [fault]))).toMatchObject({ index: 1, seatsLeftAtPrice: 36 });
  });

  it("refuses a party the flight cannot seat: sold out, or fewer seats than passengers", () => {
    const full = withSold(seeded, "TM101", DATE, 147);
    expect(codeOf(() => priceItinerary(full, itineraryById(full, ID), "basic", one, NO_SALES))).toBe("SOLD_OUT");
    const nearly = withSold(seeded, "TM101", DATE, 145);
    expect(codeOf(() => priceItinerary(nearly, itineraryById(nearly, ID), "basic", { adults: 3, children: 0, infants: 0 }, NO_SALES))).toBe("NOT_ENOUGH_SEATS");
    expect(priceItinerary(nearly, itineraryById(nearly, ID), "basic", { adults: 2, children: 0, infants: 0 }, NO_SALES).seatsLeft).toBe(2);
  });
});

describe("passengers", () => {
  it("prices a child at the adult fare less a quarter, with the same taxes and fees as any seat", () => {
    const alone = quote({});
    const withChild = quote({ passengers: [ADULT, CHILD] });
    // Child fare $60.75; tax 8% of it $4.86; one more airport fee and security fee.
    expect(withChild.passengers.map((p) => p.type)).toEqual(["adult", "child"]);
    expect(Math.round((withChild.total - alone.total) * 100)).toBe(6075 + 486 + 1840 + 560);
  });

  it("prices a lap infant at the flat fee per flight, with no seat, no tax and no fees", () => {
    const alone = quote({});
    const withInfant = quote({ passengers: [ADULT, INFANT] });
    expect(withInfant.passengers[1]).toMatchObject({ type: "infant", lapOf: "p1" });
    expect(Math.round((withInfant.total - alone.total) * 100) / 100).toBe(25);
    expect(lineSum(withInfant.priceLines, "tax")).toBe(lineSum(alone.priceLines, "tax"));
  });

  it("decides the kind of passenger by their age on the day of travel", () => {
    const turnsTwoThatDay = { name: "Di Quill", birthDate: "2025-03-22" };
    const turnsTwoNextDay = { name: "Di Quill", birthDate: "2025-03-23" };
    const turnsTwelveThatDay = { name: "Ed Quill", birthDate: "2015-03-22" };
    expect(quote({ passengers: [ADULT, turnsTwoThatDay] }).passengers[1]?.type).toBe("child");
    expect(quote({ passengers: [ADULT, turnsTwoNextDay] }).passengers[1]?.type).toBe("infant");
    expect(quote({ passengers: [ADULT, turnsTwelveThatDay] }).passengers[1]?.type).toBe("adult");
  });

  it("refuses a party it does not book online", () => {
    const teen = { name: "Fi Quill", birthDate: "2012-01-05" };
    expect(codeOf(() => quote({ passengers: [teen] }))).toBe("UNACCOMPANIED_MINOR");
    expect(codeOf(() => quote({ passengers: [CHILD] }))).toBe("UNACCOMPANIED_MINOR");
    // A passenger of 16 can take a younger one along.
    expect(quote({ passengers: [{ name: "Gil Quill", birthDate: "2011-03-22" }, teen] }).passengers).toHaveLength(2);
    expect(codeOf(() => quote({ passengers: [ADULT, INFANT, { ...INFANT, name: "Hal Quill" }] }))).toBe("TOO_MANY_INFANTS");
    expect(codeOf(() => quote({ passengers: [ADULT, { ...INFANT, checkedBags: 1 }] }))).toBe("INFANT_HAS_NO_BAGS");
    const nine = Array.from({ length: 9 }, (_, i) => ({ ...ADULT, name: `Traveller ${i + 1}` }));
    expect(quote({ passengers: nine }).passengers).toHaveLength(9);
    expect(codeOf(() => quote({ passengers: [...nine, { ...ADULT, name: "Traveller 10" }] }))).toBe("TOO_MANY_PASSENGERS");
    expect(codeOf(() => quote({ passengers: [] }))).toBe("NO_PASSENGERS");
  });
});

describe("taxes and fees per flight", () => {
  it("charges a connection the tax, the airport fee and the security fee of each of its two flights", () => {
    const connection = itinerariesOn(rows, "OST", "QLH", DATE).find((it) => it.stops === 1)!;
    const [first, second] = connection.flights;
    const on = withSold(withSold(rows, first!.flightNumber, DATE, 10), second!.flightNumber, DATE, 10);
    const price = priceItinerary(on, itineraryById(on, connection.id), "basic", one, NO_SALES);
    const fares = price.segments.map((s) => s.adultFare);
    // Each flight: 8% of its own fare, its own departure airport's fee (Ostrand $12.60, then Velmora $18.40), and $5.60.
    const expected = fares.reduce((sum, fare) => sum + Math.round(fare * 8) / 100, 0) + 12.6 + 18.4 + 5.6 * 2;
    expect(price.taxes).toBe(Math.round(expected * 100) / 100);
    expect(price.fare).toBe(fares[0]! + fares[1]!);
    expect(price.lines.filter((l) => l.code === "airport-fee").map((l) => l.amount)).toEqual([12.6, 18.4]);
  });
});

describe("bags, seats and extras", () => {
  it.each([
    ["basic", 0, 0],
    ["basic", 1, 38],
    ["basic", 2, 88],
    ["basic", 3, 168],
    ["standard", 1, 0],
    ["standard", 2, 50],
    ["flex", 2, 0],
    ["flex", 3, 80],
  ] as const)("charges %s with %i checked bags %i dollars: the bags beyond the fare's own, each at its own price", (fareFamily, checkedBags, fee) => {
    expect(lineSum(quote({ fareFamily, passengers: [{ ...ADULT, checkedBags }] }).priceLines, "bag")).toBe(fee);
  });

  it("charges bags on each direction of a round trip", () => {
    const back = itinerariesOn(rows, "OST", "VLM", "2027-03-25").find((it) => it.stops === 0)!;
    const round = quote({ returnItineraryId: back.id, passengers: [{ ...ADULT, checkedBags: 1 }] });
    expect(round.priceLines.filter((l) => l.code === "bag").map((l) => [l.direction, l.amount])).toEqual([["outbound", 38], ["return", 38]]);
  });

  it("refuses more bags than a passenger may check", () => {
    expect(codeOf(() => quote({ passengers: [{ ...ADULT, checkedBags: 4 }] }))).toBe("TOO_MANY_BAGS");
  });

  it.each([
    ["basic", "20A", "standard", 14],
    ["basic", "7A", "extra-legroom", 32],
    ["basic", "16A", "exit", 32],
    ["standard", "20A", "standard", 0],
    ["standard", "7A", "extra-legroom", 24],
    ["standard", "16A", "exit", 24],
    ["flex", "7A", "extra-legroom", 0],
    ["flex", "16A", "exit", 0],
  ] as const)("charges %s for seat %s (%s) %i dollars", (fareFamily, seat, kind, fee) => {
    // Seat choices are made on a flight nobody else is on, so the seat asked for is always free.
    const empty = withSold(seeded, "TM101", DATE, 0);
    const q = quote({ fareFamily, passengers: [{ ...ADULT, seats: [{ flightNumber: "TM101", seat }] }] }, empty);
    expect(q.passengers[0]?.seats).toEqual([{ flightNumber: "TM101", date: DATE, seat, kind, fee }]);
    expect(lineSum(q.priceLines, "seat")).toBe(fee);
  });

  it("prices extras per passenger with a seat, each way or once, and never adds one that was not asked for", () => {
    expect(quote({}).extras).toEqual([]);
    expect(quote({}).priceLines.some((l) => ["extra", "seat", "bag"].includes(l.code))).toBe(false);
    const q = quote({ passengers: [ADULT, CHILD, INFANT], extras: ["priority", "lounge", "insurance"] });
    expect(q.priceLines.filter((l) => l.code === "extra").map((l) => [l.item, l.amount])).toEqual([["priority", 24], ["lounge", 78], ["insurance", 48]]);
    // The fare that includes priority boarding charges nothing for it.
    expect(quote({ fareFamily: "flex", extras: ["priority"] }).priceLines.find((l) => l.code === "extra")?.amount).toBe(0);
  });

  it("sells a lounge pass only where the trip leaves from an airport with a lounge", () => {
    const fromQuillhaven = itinerariesOn(rows, "QLH", "VLM", DATE)[0]!;
    expect(codeOf(() => quote({ outboundItineraryId: fromQuillhaven.id, extras: ["lounge"] }))).toBe("EXTRA_NOT_AVAILABLE");
  });
});

describe("the Gale tier", () => {
  const gale = { ...ctx, member: GALE };
  it("makes the first checked bag free on Basic, and changes nothing else about the price", () => {
    const [plain, tiered] = [quote({ passengers: [{ ...ADULT, checkedBags: 1 }] }), quote({ passengers: [{ ...ADULT, checkedBags: 1 }] }, rows, gale)];
    expect([lineSum(plain.priceLines, "bag"), lineSum(tiered.priceLines, "bag")]).toEqual([38, 0]);
    expect(Math.round((plain.total - tiered.total) * 100) / 100).toBe(38);
    expect(tiered.loyalty).toEqual({ memberNumber: "TW-100001", tier: "gale" });
  });

  it("makes a standard seat free on Basic, and leaves an extra-legroom seat at its fee", () => {
    const empty = withSold(seeded, "TM101", DATE, 0);
    const seat = (s: string, c: typeof ctx) => lineSum(quote({ passengers: [{ ...ADULT, seats: [{ flightNumber: "TM101", seat: s }] }] }, empty, c).priceLines, "seat");
    expect([seat("20A", ctx), seat("20A", gale)]).toEqual([14, 0]);
    expect([seat("7A", ctx), seat("7A", gale)]).toEqual([32, 32]);
  });

  it("charges the second bag as a second bag", () => {
    expect(lineSum(quote({ passengers: [{ ...ADULT, checkedBags: 2 }] }, rows, gale).priceLines, "bag")).toBe(50);
  });

  it("gives nothing at the Breeze tier", () => {
    const breeze = { ...ctx, member: { ...GALE, tier: "breeze" as const } };
    expect(quote({ passengers: [{ ...ADULT, checkedBags: 1 }] }, rows, breeze).total).toBe(quote({ passengers: [{ ...ADULT, checkedBags: 1 }] }).total);
  });
});

describe("travel credit", () => {
  it("is taken off what the card pays only when asked for, and never more than the trip costs", () => {
    const held = { ...ctx, creditBalance: 60 };
    expect(quote({}, rows, held)).toMatchObject({ total: 111.48, creditApplied: 0, due: 111.48 });
    expect(quote({ applyCredit: true }, rows, held)).toMatchObject({ total: 111.48, creditApplied: 60, due: 51.48 });
    expect(quote({ applyCredit: true }, rows, { ...ctx, creditBalance: 500 })).toMatchObject({ creditApplied: 111.48, due: 0 });
  });
});

describe("seat rules", () => {
  const empty = withSold(seeded, "TM101", DATE, 0);
  const seatFor = (who: number, seat: string, passengers: { name: string; birthDate: string; assistance?: boolean }[], fareFamily: "flex" | "business" = "flex") =>
    codeOf(() => quote({ fareFamily, passengers: passengers.map((p, i) => (i === who ? { ...p, seats: [{ flightNumber: "TM101", seat }] } : p)) }, empty));

  it("lets an adult who can help sit in an exit row", () => {
    expect(seatFor(0, "16C", [ADULT])).toBe("ok");
  });

  it.each([
    ["a child", 1, [ADULT, CHILD]],
    ["a passenger of 15", 1, [ADULT, { name: "Ida Quill", birthDate: "2011-03-23" }]],
    ["the adult a lap infant travels with", 0, [ADULT, INFANT]],
    ["a passenger who needs assistance", 0, [{ ...ADULT, assistance: true }]],
  ] as const)("keeps %s out of the exit row", (_who, index, party) => {
    expect(seatFor(index, "16C", [...party])).toBe("EXIT_ROW_NOT_ALLOWED");
  });

  it("lets the other adult of a party with an infant sit in the exit row", () => {
    expect(seatFor(1, "16C", [ADULT, { ...ADULT, name: "Jo Quill" }, INFANT])).toBe("ok");
  });

  it("keeps the bassinet row for an adult with a lap infant", () => {
    expect(seatFor(0, "6A", [ADULT])).toBe("BASSINET_ROW_RESERVED");
    expect(seatFor(0, "6A", [ADULT, INFANT])).toBe("ok");
  });

  it("refuses a seat that is taken, blocked, in another cabin, not on the aircraft, or asked for a lap infant", () => {
    const busy = withSold(seeded, "TM101", DATE, 60);
    const taken = [...takenSeats(busy, "TM101", DATE, NO_SALES).taken][0]!;
    expect(codeOf(() => quote({ fareFamily: "flex", passengers: [{ ...ADULT, seats: [{ flightNumber: "TM101", seat: taken }] }] }, busy))).toBe("SEAT_TAKEN");
    expect(seatFor(0, "30D", [ADULT])).toBe("SEAT_NOT_AVAILABLE");
    expect(seatFor(0, "1A", [ADULT])).toBe("WRONG_CABIN");
    expect(seatFor(0, "1A", [ADULT], "business")).toBe("ok");
    expect(seatFor(0, "44Z", [ADULT])).toBe("UNKNOWN_SEAT");
    expect(seatFor(1, "20A", [ADULT, INFANT])).toBe("INFANT_HAS_NO_SEAT");
    expect(codeOf(() => quote({ fareFamily: "flex", passengers: [ADULT, { ...ADULT, name: "Jo Quill" }].map((p) => ({ ...p, seats: [{ flightNumber: "TM101", seat: "20A" }] })) }, empty))).toBe("SEAT_TAKEN");
    expect(codeOf(() => quote({ passengers: [{ ...ADULT, seats: [{ flightNumber: "TM999", seat: "20A" }] }] }, empty))).toBe("FLIGHT_NOT_IN_TRIP");
  });

  it("shows a seat map with as many seats taken as the rows have sold, the seats that cost extra going last", () => {
    const busy = withSold(seeded, "TM101", DATE, 60);
    const economy = seatMap(busy, "TM101", DATE, NO_SALES)!.cabins.find((c) => c.cabin === "economy")!;
    const seats = economy.rows.flatMap((r) => r.seats);
    expect(seats.filter((s) => s.status === "taken")).toHaveLength(60);
    expect(seats.filter((s) => s.status === "blocked").map((s) => s.seat)).toEqual(["30D", "30E", "30F"]);
    expect(seats.filter((s) => s.status === "taken" && s.kind !== "standard")).toEqual([]);
    expect(economy.freeSeats).toBe(147 - 60);
    expect(seatMap(busy, "TM101", "2027-13-01", NO_SALES)).toBeNull();
  });
});

describe("connections and the schedule", () => {
  it("sells a connection only between the minimum and the maximum time at the hub", () => {
    const all = itinerariesOn(rows, "OST", "TSL", DATE).filter((it) => it.stops === 1);
    expect(all.length).toBeGreaterThan(5);
    for (const it of all) {
      expect(it.via).toBe("VLM");
      expect(it.layoverMinutes).toBeGreaterThanOrEqual(45);
      expect(it.layoverMinutes).toBeLessThanOrEqual(240);
    }
  });

  it("refuses a made-up itinerary whose connection is shorter than the minimum, and takes the one a minute over", () => {
    const toHub = rows.flights.filter((f) => f.origin === "OST" && f.destination === "VLM");
    const fromHub = rows.flights.filter((f) => f.origin === "VLM" && f.destination === "TSL");
    const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
    const pairs = toHub.flatMap((a) => fromHub.map((b) => ({ id: itineraryId([a.flightNumber, b.flightNumber], DATE), layover: minutes(b.departs) - minutes(a.arrives) })));
    const tooShort = pairs.find((p) => p.layover >= 0 && p.layover < 45)!;
    const legal = pairs.filter((p) => p.layover >= 45).sort((x, y) => x.layover - y.layover)[0]!;
    expect(codeOf(() => itineraryById(rows, tooShort.id))).toBe("CONNECTION_TOO_SHORT");
    expect(itineraryById(rows, legal.id).layoverMinutes).toBe(legal.layover);
    expect(codeOf(() => itineraryById(rows, pairs.find((p) => p.layover < 0)!.id))).toBe("CONNECTION_TOO_SHORT");
    expect(codeOf(() => itineraryById(rows, pairs.find((p) => p.layover > 240)!.id))).toBe("CONNECTION_TOO_LONG");
  });

  it("stops selling a connection that a delay to its first flight leaves too short, and sells it again when the second is as late", () => {
    const tight = itinerariesOn(rows, "OST", "TSL", DATE).filter((it) => it.stops === 1).sort((a, b) => a.layoverMinutes! - b.layoverMinutes!)[0]!;
    const [first, second] = tight.flights as [(typeof tight.flights)[0], (typeof tight.flights)[0]];
    const late = (flightNumber: string, on: AirRows, minutes: number) => withOperation(on, { flightNumber, date: DATE, status: "delayed", delayMinutes: minutes, reason: "Air traffic restrictions" });
    const spare = tight.layoverMinutes! - 45;
    const listed = (on: AirRows) => searchFlights(on, { origin: "OST", destination: "TSL", date: DATE }, NO_SALES).some((o) => o.itineraryId === tight.id);
    expect(listed(late(first.flightNumber, rows, spare))).toBe(true);
    expect(listed(late(first.flightNumber, rows, spare + 5))).toBe(false);
    expect(codeOf(() => quote({ outboundItineraryId: tight.id }, late(first.flightNumber, rows, spare + 5)))).toBe("CONNECTION_TOO_SHORT");
    expect(listed(late(second.flightNumber, late(first.flightNumber, rows, spare + 5), 5))).toBe(true);
  });

  it("refuses an itinerary id that names no flight, two flights that do not meet, or a day the flight does not run", () => {
    expect(parseItineraryId("it-tm101-20270322")).toEqual({ flightNumbers: ["TM101"], date: DATE });
    expect(codeOf(() => itineraryById(rows, "IT-TM999-20270322"))).toBe("UNKNOWN_ITINERARY");
    expect(codeOf(() => itineraryById(rows, "TM101"))).toBe("UNKNOWN_ITINERARY");
    expect(codeOf(() => itineraryById(rows, itineraryId(["TM101", "TM401"], DATE)))).toBe("UNKNOWN_ITINERARY");
    // Brenmoor has no flights on a Saturday.
    expect(codeOf(() => itineraryById(rows, itineraryId(["TM301"], "2027-03-20")))).toBe("UNKNOWN_ITINERARY");
    expect(itinerariesOn(rows, "VLM", "BNM", "2027-03-20")).toEqual([]);
    expect(itinerariesOn(rows, "VLM", "BNM", "2027-03-19").length).toBeGreaterThan(0);
  });

  it("closes booking an hour before a flight leaves, by the scenario's clock", () => {
    const today = seeded.clock.today;
    const flight = seeded.flights.filter((f) => f.origin === "VLM" && f.destination === "OST").find((f) => f.departs > "12:00")!;
    const id = itineraryId([flight.flightNumber], today);
    const minutesUntil = Number(flight.departs.slice(0, 2)) * 60 + Number(flight.departs.slice(3)) - 9 * 60;
    const at = (before: number) => withSold(atClock(seeded, minutesUntil - before), flight.flightNumber, today, 10);
    expect(codeOf(() => quote({ outboundItineraryId: id }, at(60)))).toBe("ok");
    expect(codeOf(() => quote({ outboundItineraryId: id }, at(59)))).toBe("BOOKING_CLOSED");
  });

  it("does not sell a cancelled flight, or a date outside the schedule", () => {
    const cancelled = withOperation(rows, { flightNumber: "TM101", date: DATE, status: "cancelled", delayMinutes: 0, reason: "Crew unavailable" });
    expect(codeOf(() => quote({}, cancelled))).toBe("FLIGHT_CANCELLED");
    expect(searchFlights(cancelled, { origin: "Velmora", destination: "Ostrand", date: DATE }, NO_SALES).some((o) => o.itineraryId === ID)).toBe(false);
    expect(codeOf(() => searchFlights(rows, { origin: "VLM", destination: "OST", date: "2027-06-29" }, NO_SALES))).toBe("OUTSIDE_SCHEDULE");
    expect(codeOf(() => searchFlights(rows, { origin: "VLM", destination: "OST", date: "2027-06-28" }, NO_SALES))).toBe("ok");
    expect(codeOf(() => searchFlights(rows, { origin: "VLM", destination: "Narnia", date: DATE }, NO_SALES))).toBe("UNKNOWN_AIRPORT");
    expect(codeOf(() => searchFlights(rows, { origin: "VLM", destination: "velmora", date: DATE }, NO_SALES))).toBe("SAME_AIRPORT");
  });
});

describe("a round trip", () => {
  it("is the two directions' prices together, and refuses a return that is not the way back or leaves too early", () => {
    const back = itinerariesOn(rows, "OST", "VLM", "2027-03-25").find((it) => it.stops === 0)!;
    const on = withSold(rows, back.flights[0]!.flightNumber, "2027-03-25", 10);
    const round = quote({ returnItineraryId: back.id }, on);
    const backAlone = priceItinerary(on, itineraryById(on, back.id), "basic", one, NO_SALES);
    expect(round.total).toBe(Math.round((111.48 + backAlone.total) * 100) / 100);
    expect(round.itineraries.map((it) => it.direction)).toEqual(["outbound", "return"]);
    const elsewhere = itinerariesOn(rows, "OST", "QLH", "2027-03-25")[0]!;
    expect(codeOf(() => quote({ returnItineraryId: elsewhere.id }, on))).toBe("RETURN_MISMATCH");
    const sameMorning = itinerariesOn(rows, "OST", "VLM", DATE).find((it) => it.departs < "07:00");
    if (sameMorning) expect(codeOf(() => quote({ returnItineraryId: sameMorning.id }, on))).toBe("RETURN_BEFORE_OUTBOUND");
  });
});
