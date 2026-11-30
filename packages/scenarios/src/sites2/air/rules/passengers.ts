import type { AirPolicy } from "../policy.js";
import type { AirRows, PassengerType, TripPassenger } from "../types.js";
import { AirRefusal, ageOn, cents, isDate, share } from "./clock.js";

/** A passenger as a booking is asked for: who, when they were born, and what they bring and choose. */
export interface PassengerInput {
  name: string;
  birthDate: string;
  assistance?: boolean | undefined;
  /** Checked bags on each direction. */
  checkedBags?: number | undefined;
  seats?: readonly { flightNumber: string; seat: string }[] | undefined;
}

export interface PartyCounts {
  adults: number;
  children: number;
  infants: number;
}

/**
 * A kind of passenger: what they pay and whether they take a seat. Registry, not a switch: the price asks the kind,
 * and a kind added here (a youth fare, a senior fare) is priced everywhere.
 */
export interface PassengerKind {
  readonly id: PassengerType;
  readonly label: string;
  /** Takes a seat of the cabin, and with it the taxes and fees charged per seat. */
  readonly seated: boolean;
  /** The fare for one flight, in cents, from the adult fare for it. */
  fare(adultFare: number, policy: AirPolicy): number;
}

export const PASSENGER_KINDS: Readonly<Record<PassengerType, PassengerKind>> = {
  adult: { id: "adult", label: "Adult", seated: true, fare: (adultFare) => adultFare },
  child: { id: "child", label: "Child", seated: true, fare: (adultFare, policy) => adultFare - share(adultFare, policy.childDiscount) },
  infant: { id: "infant", label: "Lap infant", seated: false, fare: (_adultFare, policy) => cents(policy.infantFee) },
};

/** Which kind of passenger someone is on the day they travel: under two an infant, under twelve a child. */
export function passengerTypeOn(policy: AirPolicy, birthDate: string, travelDate: string): PassengerType {
  const age = ageOn(birthDate, travelDate);
  return age < policy.childMinAge ? "infant" : age < policy.adultMinAge ? "child" : "adult";
}

export const countsOf = (passengers: readonly Pick<TripPassenger, "type">[]): PartyCounts => ({
  adults: passengers.filter((p) => p.type === "adult").length,
  children: passengers.filter((p) => p.type === "child").length,
  infants: passengers.filter((p) => p.type === "infant").length,
});

export const seatedOf = (counts: PartyCounts): number => counts.adults + counts.children;

/** Refuses a party by its size alone, before anyone is named: what a search can already tell. */
export function assertPartySize(policy: AirPolicy, counts: PartyCounts): void {
  const size = counts.adults + counts.children + counts.infants;
  if (size < 1 || seatedOf(counts) < 1) throw new AirRefusal("NO_PASSENGERS", "a booking needs at least one passenger with a seat");
  if (size > policy.maxPassengers) throw new AirRefusal("TOO_MANY_PASSENGERS", `a booking takes up to ${policy.maxPassengers} passengers online: larger groups are booked by phone`);
  if (counts.infants > counts.adults) throw new AirRefusal("TOO_MANY_INFANTS", "each lap infant travels with an adult of their own");
}

/**
 * The passengers of a booking, from what was asked: each one's kind on the day of travel, and each lap infant given
 * to a grown-up of its own. Refuses a party the airline does not book online: nobody old enough to accompany the
 * others (an unaccompanied minor), more infants than grown-ups, more than the most a booking takes.
 */
export function buildParty(rows: AirRows, inputs: readonly PassengerInput[], travelDate: string): TripPassenger[] {
  const { policy } = rows;
  if (inputs.length < 1) throw new AirRefusal("NO_PASSENGERS", "a booking needs at least one passenger");
  if (inputs.length > policy.maxPassengers) throw new AirRefusal("TOO_MANY_PASSENGERS", `a booking takes up to ${policy.maxPassengers} passengers online: larger groups are booked by phone`);
  const party = inputs.map((p, i): TripPassenger => {
    const name = p.name.trim().replace(/\s+/g, " ");
    if (!name) throw new AirRefusal("BAD_PASSENGER", `passenger ${i + 1} needs a name`);
    if (!isDate(p.birthDate) || p.birthDate > travelDate) throw new AirRefusal("BAD_BIRTH_DATE", `passenger ${i + 1} (${name}) needs a date of birth as YYYY-MM-DD, on or before the day of travel`);
    const bags = p.checkedBags ?? 0;
    if (!Number.isInteger(bags) || bags < 0 || bags > policy.maxCheckedBags) throw new AirRefusal("TOO_MANY_BAGS", `a passenger checks up to ${policy.maxCheckedBags} bags`);
    const type = passengerTypeOn(policy, p.birthDate, travelDate);
    if (type === "infant" && bags > 0) throw new AirRefusal("INFANT_HAS_NO_BAGS", `${name} travels on a lap and has no checked bag allowance: add the bag to an adult`);
    return { id: `p${i + 1}`, name, birthDate: p.birthDate, type, assistance: p.assistance ?? false, lapOf: null, seats: [], checkedBags: bags };
  });
  const grownUps = party.filter((p) => ageOn(p.birthDate, travelDate) >= policy.accompanyingAge);
  if (grownUps.length === 0) throw new AirRefusal("UNACCOMPANIED_MINOR", `anyone under ${policy.accompanyingAge} travels with someone ${policy.accompanyingAge} or older on the same booking: an unaccompanied minor is booked by phone`);
  const infants = party.filter((p) => p.type === "infant");
  if (infants.length > grownUps.length) throw new AirRefusal("TOO_MANY_INFANTS", `each lap infant travels with a passenger of ${policy.accompanyingAge} or older of their own: ${infants.length} infants, ${grownUps.length} to hold them`);
  for (const [i, infant] of infants.entries()) infant.lapOf = grownUps[i]!.id;
  return party;
}

/** How many characters have to change to turn one name into the other (Levenshtein), case and spacing aside. */
export function nameEdits(from: string, to: string): number {
  const [a, b] = [from, to].map((s) => s.trim().replace(/\s+/g, " ").toLowerCase()) as [string, string];
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next.push(Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)));
    row = next;
  }
  return row[b.length]!;
}
