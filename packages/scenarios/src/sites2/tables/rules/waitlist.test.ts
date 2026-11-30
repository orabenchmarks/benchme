import { describe, expect, it } from "vitest";
import { EMPTY, QUIET, block, fixtureRestaurant } from "../testing.js";
import type { WaitlistEntry } from "../types.js";
import type { DayState } from "./offer.js";
import { matchesQuery, searchRestaurants } from "./search.js";
import { lineFor, positionOf, privateDiningProblem, waitlistProblem, type PartyAsk } from "./waitlist.js";

const r = fixtureRestaurant();
const ME = "me@inbox.example";
const slot: PartyAsk = { date: QUIET, time: "19:00", partySize: 2, children: 0 };
/** Every table of every area taken all evening. */
const FULL: DayState = { blocks: r.areas.flatMap((a) => a.tables.map((g) => block({ area: a.kind, seats: g.seats, count: g.count }))), reservations: [] };
const entry = (seq: number, over: Partial<WaitlistEntry> = {}): WaitlistEntry => ({ id: `WL-${seq}`, restaurantId: r.id, email: null, date: QUIET, time: "19:00", partySize: 2, status: "waiting", seq, joinedAt: "2027-03-01T08:00:00Z", ...over });
const why = (ask: Partial<PartyAsk>, day = FULL, line: WaitlistEntry[] = []) => waitlistProblem(r, { ...slot, ...ask }, ME, day, line)?.code ?? "JOINED";

describe("the waitlist", () => {
  it("is joined for a slot that is full", () => {
    expect(why({})).toBe("JOINED");
  });

  it("is not there to join when any area has a table: one two-top free, at the bar", () => {
    const oneFree: DayState = { blocks: FULL.blocks.map((b) => (b.area === "bar" ? { ...b, count: 1 } : b)), reservations: [] };
    expect(why({}, oneFree)).toBe("TABLE_AVAILABLE");
    expect(why({}, EMPTY)).toBe("TABLE_AVAILABLE");
  });

  it("is joined by a party with a child when the only table is where a child is not seated", () => {
    const barOnly: DayState = { blocks: FULL.blocks.map((b) => (b.area === "bar" ? { ...b, count: 1 } : b)), reservations: [] };
    expect([why({}, barOnly), why({ children: 1, time: "18:00" }, barOnly)]).toEqual(["TABLE_AVAILABLE", "JOINED"]);
  });

  it("is refused for what no free table would fix: a closed day, a time it does not seat, a party over the limit", () => {
    expect(why({ date: "2027-03-15" })).toBe("RESTAURANT_CLOSED");
    expect(why({ time: "17:00" })).toBe("NOT_A_SEATING_TIME");
    expect(why({ partySize: 9 })).toBe("PARTY_TOO_LARGE");
    expect(why({ date: "2027-02-20" })).toBe("IN_THE_PAST");
    expect(why({ date: "2027-05-20" })).toBe("OUTSIDE_BOOKING_WINDOW");
  });

  it("is joined once: a second time by the same account for the same slot is refused, another slot is not", () => {
    const line = [entry(1, { email: ME })];
    expect(why({}, FULL, line)).toBe("ALREADY_WAITING");
    expect(why({ time: "19:30" }, FULL, line)).toBe("JOINED");
    expect(why({}, FULL, [entry(1, { email: ME, status: "cancelled" })])).toBe("JOINED");
  });

  it("gives a place in line by the order joined, among those still waiting for that slot", () => {
    const mine = entry(4, { email: ME });
    const line = [entry(1), entry(2, { status: "cancelled" }), entry(3, { time: "20:00" }), mine, entry(5)];
    expect(positionOf(line, mine)).toBe(2);
    expect(lineFor(line, mine).map((e) => e.id)).toEqual(["WL-1", "WL-4", "WL-5"]);
    // The one ahead leaves: next in line.
    expect(positionOf([{ ...entry(1), status: "cancelled" }, mine], mine)).toBe(1);
    expect(positionOf(line, { ...mine, status: "cancelled" })).toBeNull();
  });
});

describe("private dining", () => {
  const pd = (partySize: number, restaurant = r) => privateDiningProblem(restaurant, { ...slot, partySize })?.code ?? "REQUESTED";

  it("is for parties over the online limit, up to the private limit", () => {
    expect([pd(8), pd(9), pd(16), pd(17)]).toEqual(["BOOK_ONLINE", "REQUESTED", "REQUESTED", "PARTY_TOO_LARGE"]);
  });

  it("is not offered where the restaurant takes none", () => {
    expect(pd(9, fixtureRestaurant({ policy: { ...r.policy, privateDining: null } }))).toBe("NO_PRIVATE_DINING");
  });

  it("is asked for a day and a time the restaurant serves", () => {
    expect(privateDiningProblem(r, { ...slot, partySize: 12, date: "2027-03-15" })?.code).toBe("RESTAURANT_CLOSED");
    expect(privateDiningProblem(r, { ...slot, partySize: 12, time: "16:00" })?.code).toBe("NOT_A_SEATING_TIME");
  });
});

describe("searching restaurants", () => {
  const other = fixtureRestaurant({ id: "r-fix-02", name: "Bodega Fixture", cuisine: "spanish", priceBand: 2, rating: 4.8, neighbourhood: "Harbourside", features: ["waterfront"], dietary: ["vegan-menu", "vegetarian-menu"], description: "A tiled Spanish bodega right on the water in Harbourside." });
  const both = [r, other];
  const ids = (q: Parameters<typeof searchRestaurants>[1]) => searchRestaurants(both, q, () => EMPTY).map((c) => c.id);

  it("filters by each thing asked, and by all of them together", () => {
    expect(ids({})).toEqual(["r-fix-02", "r-fix-01"]);
    expect(ids({ cuisine: "italian" })).toEqual(["r-fix-01"]);
    expect(ids({ maxPriceBand: 2 })).toEqual(["r-fix-02"]);
    expect(ids({ neighbourhood: "saltmarket" })).toEqual(["r-fix-01"]);
    expect(ids({ features: ["step-free"] })).toEqual(["r-fix-01"]);
    expect(ids({ dietary: ["vegetarian-menu"] })).toEqual(["r-fix-02", "r-fix-01"]);
    expect(ids({ dietary: ["vegetarian-menu", "vegan-menu"] })).toEqual(["r-fix-02"]);
    // Every word must be there, in the name, the cuisine, the place or the description.
    expect([ids({ q: "wood-fired" }), ids({ q: "Harbourside water" }), ids({ q: "wood-fired water" }), ids({ q: "OSTRAND" })]).toEqual([["r-fix-01"], ["r-fix-02"], [], ["r-fix-02", "r-fix-01"]]);
    expect(matchesQuery(other, { q: "spanish" })).toBe(true);
    expect(ids({ city: "Velmora" })).toEqual([]);
  });

  it("orders by rating unless told otherwise", () => {
    expect(ids({ sort: "price-low" })).toEqual(["r-fix-02", "r-fix-01"]);
    expect(ids({ sort: "price-high" })).toEqual(["r-fix-01", "r-fix-02"]);
    expect(ids({ sort: "name" })).toEqual(["r-fix-02", "r-fix-01"]);
  });

  it("says, with a date, whether each opens that day, and with a time and a party, which seating times are free", () => {
    const cards = searchRestaurants([r], { date: QUIET, time: "20:00", partySize: 2 }, () => EMPTY);
    expect(cards[0]).toMatchObject({ open: true, times: ["19:00", "19:30", "20:00", "20:30", "21:00"] });
    expect(searchRestaurants([r], { date: "2027-03-15", time: "20:00", partySize: 2 }, () => EMPTY)[0]).toMatchObject({ open: false, times: [] });
    expect(searchRestaurants([r], { date: QUIET }, () => EMPTY)[0]).not.toHaveProperty("times");
  });

  it("leaves out restaurants with no table near the time only when asked to", () => {
    const q = { date: QUIET, time: "19:00", partySize: 2 };
    expect(searchRestaurants([r], q, () => FULL).map((c) => c.times)).toEqual([[]]);
    expect(searchRestaurants([r], { ...q, availableOnly: true }, () => FULL)).toEqual([]);
  });
});
