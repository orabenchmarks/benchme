import { describe, expect, it } from "vitest";
import { cujV2 } from "../../cuj-v2/index.js";
import { priceChange } from "./rules/change.js";
import { AirRefusal } from "./rules/clock.js";
import { NO_SALES, salesOf } from "./rules/inventory.js";
import { itinerariesOn, itineraryById } from "./rules/itineraries.js";
import { priceTrip } from "./rules/quote.js";
import { searchFlights } from "./rules/search.js";
import { cheapestFlips, longResultLists, noServiceDates, nonstopDearerThanOneStop, scarceFares, soldOutDepartures, statusLookups, temptingItineraries } from "./situations/market.js";
import { changeOptions, disruptedTrips, exitRowFamilies, faultSituations, freeCancellationTrips, lockedTrips, lookAlikeTrips, refundOutcomes, unbookableParties } from "./situations/trips.js";

/**
 * Every finder returns at least three instances at each of four seeds: a journey template written against one never
 * comes up empty. And what a finder returns is what the rules then say of it, so a situation is one the site holds.
 */
const worlds = [1, 7, 4242, 99991].map((seed) => {
  const all = cujV2.generate(seed);
  return { seed, rows: all.air, personas: all.personas };
});
const ADULT = { name: "Ada Quill", birthDate: "1990-04-02" };

describe.each(worlds)("the situations at seed $seed", ({ rows, personas }) => {
  const sales = salesOf(rows.trips);

  it("finds at least three of each", () => {
    const tempting = temptingItineraries(rows);
    const flips = cheapestFlips(rows);
    const none = noServiceDates(rows);
    const status = statusLookups(rows);
    const counts = {
      lookAlikeTrips: lookAlikeTrips(rows).length,
      lockedTrips: lockedTrips(rows).length,
      freeCancellationTrips: freeCancellationTrips(rows).length,
      disruptedTrips: disruptedTrips(rows).length,
      refundOutcomes: refundOutcomes(rows).length,
      changeOptions: changeOptions(rows).length,
      faultSituations: faultSituations(rows).length,
      exitRowFamilies: exitRowFamilies(rows, personas).length,
      unbookableParties: unbookableParties(rows, personas).length,
      "tempting: arrives too late": tempting.filter((t) => t.kind === "arrives-too-late").length,
      "tempting: connection too short": tempting.filter((t) => t.kind === "connection-too-short").length,
      "tempting: basic needs a bag": tempting.filter((t) => t.kind === "basic-needs-a-bag").length,
      nonstopDearerThanOneStop: nonstopDearerThanOneStop(rows).length,
      "no service: no flights": none.filter((n) => n.kind === "no-flights").length,
      "no service: no nonstop": none.filter((n) => n.kind === "no-nonstop").length,
      longResultLists: longResultLists(rows).length,
      "cheapest flips by tier": flips.filter((f) => f.flippedBy === "tier").length,
      scarceFares: scarceFares(rows).length,
      soldOutDepartures: soldOutDepartures(rows).length,
      "status: cancelled": status.cancelled.length,
      "status: badly delayed": status.badlyDelayed.length,
      "status: late": status.late.length,
    };
    for (const [finder, count] of Object.entries(counts)) expect([finder, count >= 3]).toEqual([finder, true]);
  });

  it("finds look-alike trips that are one account's, on one route, and tells them apart by something", () => {
    for (const twin of lookAlikeTrips(rows)) {
      const [a, b] = twin.tripIds.map((id) => rows.trips.find((t) => t.id === id)!) as [(typeof rows.trips)[0], (typeof rows.trips)[0]];
      expect([a.email, a.itineraries[0]!.origin, a.itineraries[0]!.destination]).toEqual([b.email, b.itineraries[0]!.origin, b.itineraries[0]!.destination]);
      expect(twin.differsBy.length).toBeGreaterThan(0);
    }
  });

  it("finds locked trips the rules refuse to change, and free cancellations the rules refund whole", () => {
    for (const locked of lockedTrips(rows)) {
      const trip = rows.trips.find((t) => t.id === locked.tripId)!;
      const other = itinerariesOn(rows, trip.itineraries[0]!.origin, trip.itineraries[0]!.destination, "2027-04-20").find((it) => it.id !== trip.itineraries[0]!.itineraryId)!;
      let code = "ok";
      try {
        priceChange(rows, trip, { rebook: { direction: "outbound", itineraryId: other.id } }, salesOf(rows.trips, [], trip.id));
      } catch (err) {
        code = err instanceof AirRefusal ? err.code : "threw";
      }
      expect([locked.reason, code]).toEqual([locked.reason, locked.reason === "basic-fare" ? "FARE_NOT_CHANGEABLE" : "TOO_CLOSE_TO_DEPARTURE"]);
      if (locked.reason === "basic-fare") expect(locked.refundIfCancelled).toBe(0);
    }
    for (const free of freeCancellationTrips(rows)) expect([free.method, free.amount]).toEqual(["card", free.total]);
    expect(new Set(lockedTrips(rows).map((l) => l.reason))).toEqual(new Set(["basic-fare", "inside-cutoff"]));
  });

  it("finds disrupted trips with somewhere free to move to, and a full refund", () => {
    for (const d of disruptedTrips(rows)) {
      const trip = rows.trips.find((t) => t.id === d.tripId)!;
      expect(d.freeRebookings.length).toBeGreaterThan(0);
      expect(d.refundIfCancelled).toBe(trip.total);
      const draft = priceChange(rows, trip, { rebook: { direction: d.disruption.direction, itineraryId: d.freeRebookings[0]! } }, salesOf(rows.trips, [], trip.id));
      expect([draft.due, draft.credit]).toEqual([0, 0]);
    }
  });

  it("finds change options the rules price as it says, on Standard and on Flex, none on a fault's departure", () => {
    const options = changeOptions(rows);
    // A Basic fare has options only where its flight was disrupted, and those are free.
    const disrupted = new Set(disruptedTrips(rows).map((d) => d.tripId));
    expect(options.filter((o) => o.fareFamily === "basic" && !(disrupted.has(o.tripId) && o.due === 0))).toEqual([]);
    expect([...new Set(options.map((o) => o.fareFamily))].filter((f) => f !== "basic").sort()).toEqual(["flex", "standard"]);
    expect(options.filter((o) => o.fareFamily === "standard" && o.changeFee === 0 && !disrupted.has(o.tripId))).toEqual([]);
    expect(options.filter((o) => o.fareFamily === "flex" && o.changeFee !== 0)).toEqual([]);
    expect(options.some((o) => o.credit > 0)).toBe(true);
    const faulty = new Set(rows.faults.map((f) => `${f.flightNumber}-${f.date.replaceAll("-", "")}`));
    expect(options.filter((o) => [...faulty].some((key) => o.toItineraryId.includes(key.split("-")[0]!) && o.toItineraryId.endsWith(key.split("-")[1]!)))).toEqual([]);
  });

  it("finds each fault with the fare either side of it and a way round it", () => {
    for (const s of faultSituations(rows)) {
      expect(s.fareBefore).not.toBeNull();
      if (s.fault.kind === "price-changes-on-commit") expect(s.fareAfter).toBeGreaterThan(s.fareBefore!);
      if (s.fault.kind === "sold-out-on-commit") expect([s.fareAfter, s.alternatives.length > 0]).toEqual([null, true]);
      if (s.fault.kind === "fails-once") expect(s.fareAfter).toBe(s.fareBefore);
    }
  });

  it("finds families the exit row is closed to, on a flight whose exit row has room for them", () => {
    for (const family of exitRowFamilies(rows, personas).slice(0, 5)) {
      const barred = family.travellers.find((t) => !t.exitRowAllowed)!;
      expect(barred.age).toBeLessThan(16);
      const seated = family.travellers.filter((t) => t.type !== "infant");
      expect(family.freeExitSeats.length).toBeGreaterThanOrEqual(seated.length);
      const id = itinerariesOn(rows, rows.flights.find((f) => f.flightNumber === family.flightNumber)!.origin, rows.flights.find((f) => f.flightNumber === family.flightNumber)!.destination, family.date).find((it) => it.stops === 0 && it.flights[0]!.flightNumber === family.flightNumber)!.id;
      const passengers = family.travellers.map((t) => ({ name: t.name, birthDate: t.birthDate, seats: t === barred && t.type !== "infant" ? [{ flightNumber: family.flightNumber, seat: family.freeExitSeats[0]! }] : [] }));
      let code = "ok";
      try {
        priceTrip(rows, { outboundItineraryId: id, fareFamily: "flex", passengers }, { sales, member: null, creditBalance: 0 });
      } catch (err) {
        code = err instanceof AirRefusal ? err.code : "threw";
      }
      if (barred.type !== "infant") expect(code).toBe("EXIT_ROW_NOT_ALLOWED");
    }
    expect(exitRowFamilies(rows, personas).filter((f) => f.role === "clean").length).toBeGreaterThanOrEqual(2);
  });

  it("finds parties the site does not book online", () => {
    for (const party of unbookableParties(rows, personas).slice(0, 3)) {
      const it0 = itinerariesOn(rows, "VLM", "OST", "2027-03-15")[0]!;
      expect(() => priceTrip(rows, { outboundItineraryId: it0.id, fareFamily: "basic", passengers: party.travellers }, { sales, member: null, creditBalance: 0 })).toThrow(/unaccompanied minor/);
    }
  });

  it("finds tempting itineraries: the cheapest breaks the need, a dearer one keeps it", () => {
    for (const t of temptingItineraries(rows)) {
      expect(t.fits.total).toBeGreaterThan(t.kind === "basic-needs-a-bag" ? 0 : t.tempting.total);
      const [tempting, fits] = [itineraryById(rows, t.tempting.itineraryId), itineraryById(rows, t.fits.itineraryId)];
      if (t.kind === "arrives-too-late") expect([tempting.arrives > t.constraint.arriveBy!, fits.arrives <= t.constraint.arriveBy!]).toEqual([true, true]);
      if (t.kind === "connection-too-short") expect([tempting.layoverMinutes! < 90, fits.stops === 0 || fits.layoverMinutes! >= 90]).toEqual([true, true]);
      if (t.kind === "basic-needs-a-bag") expect([t.tempting.fareFamily, t.fits.fareFamily, t.fits.total < t.tempting.total]).toEqual(["basic", "standard", true]);
      // The tempting one is what a search lists first.
      expect(searchFlights(rows, { origin: t.origin, destination: t.destination, date: t.date }, sales)[0]?.fares[0]?.total).toBeLessThanOrEqual(t.tempting.total);
    }
  });

  it("finds days a nonstop costs more than a connection, days with no service, and lists longer than a page", () => {
    for (const d of nonstopDearerThanOneStop(rows)) expect(d.nonstop.total).toBeGreaterThan(d.oneStop.total);
    expect(new Set(nonstopDearerThanOneStop(rows, { from: 2, to: 60, limit: 400 }).map((d) => [d.origin, d.destination].sort().join("-"))).size).toBeGreaterThanOrEqual(2);
    for (const n of noServiceDates(rows)) {
      const all = itinerariesOn(rows, n.origin, n.destination, n.date);
      expect(n.kind === "no-flights" ? all.length : all.filter((it) => it.stops === 0).length).toBe(0);
      if (n.kind === "no-nonstop") expect(all.length).toBeGreaterThan(0);
    }
    for (const l of longResultLists(rows)) expect(searchFlights(rows, { origin: l.origin, destination: l.destination, date: l.date }, sales)).toHaveLength(l.count);
  });

  it("finds totals the tier flips: with a bag and a seat, another fare family or itinerary is the cheapest for a Gale member", () => {
    for (const flip of cheapestFlips(rows).filter((f) => f.flippedBy === "tier")) {
      expect(`${flip.before.itineraryId} ${flip.before.fareFamily}`).not.toBe(`${flip.after.itineraryId} ${flip.after.fareFamily}`);
      expect(flip.after.total).toBeLessThan(flip.before.total);
    }
  });

  it("finds fares with one or two seats left, where a party one larger pays more a seat", () => {
    for (const s of scarceFares(rows)) {
      expect(s.seatsLeftAtPrice).toBeLessThanOrEqual(2);
      expect(s.fareForOneMore).toBeGreaterThan(s.fare);
      const it0 = itinerariesOn(rows, s.origin, s.destination, s.date).find((x) => x.stops === 0 && x.flights[0]!.flightNumber === s.flightNumber)!;
      const fits = Array.from({ length: s.seatsLeftAtPrice }, (_, i) => ({ ...ADULT, name: `Traveller ${i + 1}` }));
      const price = (passengers: typeof fits) => priceTrip(rows, { outboundItineraryId: it0.id, fareFamily: "basic", passengers }, { sales, member: null, creditBalance: 0 }, { history: true }).fares[0]!.adultFare;
      expect([price(fits), price([...fits, { ...ADULT, name: "One More" }])]).toEqual([s.fare, s.fareForOneMore]);
    }
    for (const full of soldOutDepartures(rows).slice(0, 5)) expect(() => priceTrip(rows, { outboundItineraryId: `IT-${full.flightNumber}-${full.date.replaceAll("-", "")}`, fareFamily: "basic", passengers: [ADULT] }, { sales: NO_SALES, member: null, creditBalance: 0 })).toThrow(/sold out/);
  });
});
