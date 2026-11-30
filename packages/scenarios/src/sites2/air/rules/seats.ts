import type { AirPolicy } from "../policy.js";
import type { AirRows, Cabin, FareFamilyId, SeatAssignment, SeatKind, SeatPosition, TierId, TripPassenger } from "../types.js";
import { AirRefusal, ageOn, cents } from "./clock.js";
import { tierBenefits } from "./families.js";
import { departureKey, indexOf } from "./index-of.js";
import { takenSeats, type Sales } from "./inventory.js";

/** Who is asking for a seat, as a seat's rule needs to know them. */
export interface Seating {
  passenger: Pick<TripPassenger, "id" | "name" | "birthDate" | "type" | "assistance">;
  /** Whether a lap infant travels on this passenger's lap. */
  holdsInfant: boolean;
  travelDate: string;
}

/**
 * A kind of seat: who may not sit there, and why. Registry, not a switch: the seat map names a seat's kind and the
 * choice of a seat asks the kind's rule, so a kind added here is enforced wherever a seat is chosen.
 */
export interface SeatRule {
  readonly kind: SeatKind;
  readonly label: string;
  /** Why this passenger may not have a seat of this kind, or null. */
  barred(seating: Seating, policy: AirPolicy): AirRefusal | null;
}

const open = (kind: SeatKind, label: string): SeatRule => ({ kind, label, barred: () => null });

export const SEAT_RULES: Readonly<Record<SeatKind, SeatRule>> = {
  standard: open("standard", "Standard"),
  "extra-legroom": open("extra-legroom", "Extra legroom"),
  business: open("business", "Business"),
  exit: {
    kind: "exit",
    label: "Exit row",
    // Whoever sits by an exit has to be able to open it and help others out.
    barred({ passenger, holdsInfant, travelDate }, policy) {
      const no = (why: string) => new AirRefusal("EXIT_ROW_NOT_ALLOWED", `${passenger.name} cannot sit in an exit row: ${why}`);
      if (ageOn(passenger.birthDate, travelDate) < policy.accompanyingAge) return no(`exit row passengers are ${policy.accompanyingAge} or older`);
      if (holdsInfant) return no("an adult with a lap infant does not sit by an exit");
      if (passenger.assistance) return no("a passenger who needs assistance does not sit by an exit");
      return null;
    },
  },
  bassinet: {
    kind: "bassinet",
    label: "Bassinet row",
    barred: ({ passenger, holdsInfant }) => (holdsInfant ? null : new AirRefusal("BASSINET_ROW_RESERVED", `${passenger.name} cannot sit in the bassinet row: it is kept for an adult travelling with a lap infant`)),
  },
};

/** What a seat of a kind costs on one flight, in dollars: the fare family's price list, and nothing for a standard seat where the tier gives those free. */
export function seatFee(policy: AirPolicy, family: FareFamilyId, kind: SeatKind, tier: TierId | null | undefined): number {
  if (tierBenefits(policy, tier).freeStandardSeats && (kind === "standard" || kind === "bassinet")) return 0;
  return policy.seatFees[family][kind] ?? 0;
}

export interface SeatMapSeat {
  seat: string;
  kind: SeatKind;
  position: SeatPosition;
  /** "free": can be chosen; "taken": somebody has it; "blocked": never sold. */
  status: "free" | "taken" | "blocked";
}

export interface SeatMap {
  flightNumber: string;
  date: string;
  aircraft: { type: string; name: string };
  cabins: { cabin: Cabin; freeSeats: number; rows: { row: number; seats: SeatMapSeat[] }[] }[];
}

/** A departure's seat map: every seat of the aircraft with its kind and whether it is free. Null when the flight does not run that day. */
export function seatMap(rows: AirRows, flightNumber: string, date: string, sales: Sales): SeatMap | null {
  const ix = indexOf(rows);
  const flight = ix.flight.get(flightNumber);
  const aircraft = flight ? ix.aircraft.get(flight.aircraft) : undefined;
  if (!flight || !aircraft || !ix.departure.has(departureKey(flightNumber, date))) return null;
  const { taken, held } = takenSeats(rows, flightNumber, date, sales);
  const cabins = (["business", "economy"] as const).map((cabin) => {
    const byRow = new Map<number, SeatMapSeat[]>();
    for (const s of aircraft.seats.filter((x) => x.cabin === cabin)) {
      const status = s.blocked ? "blocked" : taken.has(s.seat) || held.has(s.seat) ? "taken" : "free";
      byRow.set(s.row, [...(byRow.get(s.row) ?? []), { seat: s.seat, kind: s.kind, position: s.position, status }]);
    }
    const list = [...byRow].sort((a, b) => a[0] - b[0]).map(([row, seats]) => ({ row, seats }));
    return { cabin, freeSeats: list.flatMap((r) => r.seats).filter((s) => s.status === "free").length, rows: list };
  });
  return { flightNumber, date, aircraft: { type: aircraft.type, name: aircraft.name }, cabins };
}

export interface SeatChoice {
  passenger: TripPassenger;
  flightNumber: string;
  date: string;
  seat: string;
}

/**
 * A seat chosen for a passenger on a flight, held to the map and the rules: it exists, in the trip's cabin, is not
 * blocked or taken (by anyone else, or by `alsoTaken`: the others on the same booking), and its kind lets this
 * passenger sit there. The fee is the fare family's, with the tier's waiver.
 */
export function chooseSeat(rows: AirRows, choice: SeatChoice, ctx: { cabin: Cabin; family: FareFamilyId; tier: TierId | null; sales: Sales; party: readonly TripPassenger[]; alsoTaken: ReadonlySet<string> }): SeatAssignment {
  const { passenger, flightNumber, date } = choice;
  const ix = indexOf(rows);
  const flight = ix.flight.get(flightNumber);
  const seatName = choice.seat.trim().toUpperCase();
  const seat = flight ? ix.seat.get(`${flight.aircraft} ${seatName}`) : undefined;
  if (!flight || !seat) throw new AirRefusal("UNKNOWN_SEAT", `no seat ${seatName} on ${flightNumber}`, 404);
  if (passenger.type === "infant") throw new AirRefusal("INFANT_HAS_NO_SEAT", `${passenger.name} travels on a lap and has no seat to choose`);
  if (seat.cabin !== ctx.cabin) throw new AirRefusal("WRONG_CABIN", `seat ${seat.seat} is in ${seat.cabin}, and this trip is in ${ctx.cabin}`);
  const { taken, held } = takenSeats(rows, flightNumber, date, ctx.sales);
  if (seat.blocked) throw new AirRefusal("SEAT_NOT_AVAILABLE", `seat ${seat.seat} on ${flightNumber} is not for sale`, 409);
  if (taken.has(seat.seat) || held.has(seat.seat) || ctx.alsoTaken.has(seat.seat)) throw new AirRefusal("SEAT_TAKEN", `seat ${seat.seat} on ${flightNumber} on ${date} is taken`, 409);
  const barred = SEAT_RULES[seat.kind].barred({ passenger, holdsInfant: ctx.party.some((p) => p.lapOf === passenger.id), travelDate: date }, rows.policy);
  if (barred) throw barred;
  return { flightNumber, date, seat: seat.seat, kind: seat.kind, fee: seatFee(rows.policy, ctx.family, seat.kind, ctx.tier) };
}

/** Whether the seats a party chose are all still free: what a commit checks of a quote, since a seat can go between the two. */
export function assertSeatsFree(rows: AirRows, passengers: readonly TripPassenger[], sales: Sales): void {
  for (const p of passengers) {
    for (const a of p.seats) {
      const { taken, held } = takenSeats(rows, a.flightNumber, a.date, sales);
      if (taken.has(a.seat) || held.has(a.seat)) throw new AirRefusal("SEAT_TAKEN", `seat ${a.seat} on ${a.flightNumber} on ${a.date} has been taken: choose another`, 409);
    }
  }
}

export const seatFeeCents = (assignment: SeatAssignment): number => cents(assignment.fee);
