import { air } from "@benchme/scenarios";
import { DomainError, paginate, type Faults } from "@benchme/site-kit";
import type { AirCatalog, LowestFare, LowestFareRequest, PolicySummary, SearchPage, SearchRequest, SeatMapView } from "./ports.js";
import { ruled, salesOf, type Situations } from "./situation.js";

/** What the airline offers, read from the workspace's rows and what the workspace has sold: searches, itineraries, seat maps, flight status and the policy pages. */
export class Catalog implements AirCatalog {
  constructor(
    private readonly situations: Situations,
    private readonly faults: Faults,
  ) {}

  async listAirports(ws: string): Promise<air.Airport[]> {
    return (await this.situations.world(ws)).rows.airports;
  }

  async listAircraft(ws: string): Promise<{ type: string; name: string }[]> {
    return (await this.situations.world(ws)).rows.aircraft.map(({ type, name }) => ({ type, name }));
  }

  async listRoutes(ws: string): Promise<{ a: string; b: string }[]> {
    const pairs = (await this.situations.world(ws)).rows.flights.map((f) => [f.origin, f.destination].sort().join("-"));
    return [...new Set(pairs)].sort().map((p) => ({ a: p.slice(0, 3), b: p.slice(4) }));
  }

  async search(ws: string, request: SearchRequest): Promise<SearchPage> {
    const s = await this.situations.of(ws);
    const { limit, cursor, ...query } = request;
    const offers = ruled(() => air.searchFlights(s.rows, query, salesOf(s)));
    return { ...paginate(offers, { limit, cursor }), total: offers.length };
  }

  async getItinerary(ws: string, id: string, party: air.PartyCounts): Promise<air.ItineraryDetail> {
    const s = await this.situations.of(ws);
    return ruled(() => air.itineraryDetail(s.rows, id, party, salesOf(s)));
  }

  async getSeatMap(ws: string, flightNumber: string, date: string): Promise<SeatMapView | null> {
    const s = await this.situations.of(ws);
    const flight = flightNumber.trim().toUpperCase();
    // A declared fault: this departure's seat map does not load the first time it is asked for.
    for (const fault of s.rows.faults) {
      if (fault.at === "seat-map" && fault.flightNumber === flight && fault.date === date && (await this.faults.take(ws, fault.key))) {
        throw new DomainError(fault.code, `the seat map for ${flight} on ${date} could not be loaded: try again`, 503, true);
      }
    }
    const map = air.seatMap(s.rows, flight, date, salesOf(s));
    if (!map) return null;
    const { seatFees } = s.rows.policy;
    const fee = (family: air.FareFamilyId, kind: air.SeatKind) => seatFees[family][kind] ?? 0;
    const kinds = (Object.keys(air.SEAT_RULES) as air.SeatKind[]).filter((kind) => kind !== "business");
    return { ...map, seatFees: kinds.map((kind) => ({ kind, label: air.SEAT_RULES[kind].label, basic: fee("basic", kind), standard: fee("standard", kind), flex: fee("flex", kind), business: 0 })) };
  }

  async getFlightStatus(ws: string, flightNumber: string, date: string): Promise<air.FlightStatus | null> {
    return air.flightStatus((await this.situations.world(ws)).rows, flightNumber.trim().toUpperCase(), date);
  }

  async listPolicies(ws: string): Promise<PolicySummary[]> {
    return (await this.situations.world(ws)).rows.articles.map(({ id, title, summary }) => ({ id, title, summary }));
  }

  async getPolicy(ws: string, id: string): Promise<air.PolicyArticle | null> {
    return (await this.situations.world(ws)).rows.articles.find((a) => a.id === id.trim().toLowerCase()) ?? null;
  }

  async lowestFares(ws: string, request: LowestFareRequest): Promise<LowestFare[]> {
    const s = await this.situations.of(ws);
    const sales = salesOf(s);
    const { routes, dates, cabin, ...party } = request;
    return routes.flatMap(({ origin, destination }) =>
      dates.map((date): LowestFare => {
        try {
          const offers = air.searchFlights(s.rows, { origin, destination, date, cabin, ...party, sort: "price" }, sales);
          return { origin, destination, date, from: offers[0]?.fares[0]?.total ?? null, itineraries: offers.length };
        } catch (err) {
          // A date outside the schedule, or a route the airline does not fly, has no price to show: that is all a strip needs to know.
          if (err instanceof air.AirRefusal) return { origin, destination, date, from: null, itineraries: 0 };
          throw err;
        }
      }),
    );
  }

  async flightBoard(ws: string, request: { origin: string; destination: string; date: string }): Promise<air.FlightStatus[]> {
    const { rows } = await this.situations.world(ws);
    const [from, to] = [air.airportOf(rows, request.origin), air.airportOf(rows, request.destination)];
    if (!from || !to) return [];
    return rows.flights
      .filter((f) => f.origin === from.code && f.destination === to.code)
      .map((f) => air.flightStatus(rows, f.flightNumber, request.date))
      .filter((s): s is air.FlightStatus => s !== null)
      .sort((a, b) => a.scheduledDeparture.localeCompare(b.scheduledDeparture));
  }
}
