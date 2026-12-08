import type { air } from "@benchme/scenarios";
import { DomainError, type Account } from "@benchme/site-kit";
import type { FlightOffer } from "./offer-id.js";

/**
 * Who travels, by name. The catalog's tools name passengers and never describe them: a reservation is for people the
 * account already holds (its holder, and the people they live with), each with the date of birth the airline prices
 * and seats them by. Someone the account does not hold is booked on the site's own pages, where a person types who
 * they are.
 */
export type Traveller = { name: string; birthDate: string };

const plain = (name: string): string => name.trim().replace(/\s+/g, " ").toLowerCase();
const same = (a: string, b: string): boolean => plain(a) === plain(b);

/** The people an account can book by name: its holder first, then the people they live with. */
export function savedTravellers(account: Account): Traveller[] {
  return [...(account.birthDate ? [{ name: account.name, birthDate: account.birthDate }] : []), ...(account.household ?? []).map((member) => ({ name: member.name, birthDate: member.birthDate }))];
}

/** The travellers `names` names, in that order; the account holder alone when none are named. Refuses (UNKNOWN_TRAVELLER) a name the account does not hold. */
export function travellersNamed(account: Account, names: readonly string[] | undefined): Traveller[] {
  const saved = savedTravellers(account);
  const unknown = (who: string) => new DomainError("UNKNOWN_TRAVELLER", `${who} is not a traveller this account holds: it holds ${saved.map((t) => t.name).join(", ") || "nobody with a date of birth"} (get_account). Anyone else is booked on the site's own pages.`, 422);
  return (names ?? [account.name]).map((name) => {
    const found = saved.find((t) => same(t.name, name));
    if (!found) throw unknown(name);
    return found;
  });
}

type Choices = {
  seats?: readonly { passengerName: string; flightNumber: string; seatNumber: string }[] | undefined;
  checkedBags?: readonly { passengerName: string; numBags: number }[] | undefined;
  extraIds?: readonly air.ExtraId[] | undefined;
  useTravelCredit?: boolean | undefined;
};

/**
 * The trip the airline's rules are asked to price: the offer's flights and fare (and the flights back, of a round
 * trip), the travellers with what each of them chose, the extras and the travel credit. A seat or a bag for someone
 * who is not travelling is refused here (UNKNOWN_PASSENGER): the rules are handed passengers, and would not see it.
 */
export function tripRequestOf(offer: FlightOffer, back: FlightOffer | null, travellers: readonly Traveller[], a: Choices): air.TripRequest {
  for (const choice of [...(a.seats ?? []), ...(a.checkedBags ?? [])]) {
    if (!travellers.some((t) => same(t.name, choice.passengerName))) throw new DomainError("UNKNOWN_PASSENGER", `${choice.passengerName} is not travelling: the travellers are ${travellers.map((t) => t.name).join(", ")}`, 404);
  }
  return {
    outboundItineraryId: offer.itineraryId,
    ...(back ? { returnItineraryId: back.itineraryId } : {}),
    fareFamily: offer.fareFamily,
    passengers: travellers.map((t) => {
      const seats = (a.seats ?? []).filter((s) => same(s.passengerName, t.name)).map((s) => ({ flightNumber: s.flightNumber, seat: s.seatNumber }));
      const bags = (a.checkedBags ?? []).filter((b) => same(b.passengerName, t.name)).reduce((sum, b) => sum + b.numBags, 0);
      return { name: t.name, birthDate: t.birthDate, ...(bags > 0 ? { checkedBags: bags } : {}), ...(seats.length > 0 ? { seats } : {}) };
    }),
    ...(a.extraIds?.length ? { extras: a.extraIds } : {}),
    ...(a.useTravelCredit !== undefined ? { applyCredit: a.useTravelCredit } : {}),
  };
}

/** The flights back must be an offer on the outbound's fare for the same party: the airline sells a trip on one fare. */
export function assertSameFare(out: FlightOffer, back: FlightOffer): void {
  if (back.fareFamily !== out.fareFamily || back.adults !== out.adults || back.children !== out.children || back.infants !== out.infants) {
    throw new DomainError("RETURN_OFFER_MISMATCH", "The offer of the flights back is on another fare, or for other travellers, than the flights out. Search the way back with the same cabin and travellers, and take the offer on the same fare.", 422);
  }
}

/**
 * Whether the passengers the airline priced are the party the offer was searched for. An offer's price is for its
 * party, so a reservation for other people than it counted would cost something else than the offer said: refused
 * (PASSENGERS_MISMATCH), with the search to make instead.
 */
export function assertParty(offer: FlightOffer, passengers: readonly Pick<air.TripPassenger, "type">[]): void {
  const count = (type: air.PassengerType) => passengers.filter((p) => p.type === type).length;
  const [adults, children, infants] = [count("adult"), count("child"), count("infant")];
  if (adults === offer.adults && children === offer.children && infants === offer.infants) return;
  const say = (n: { adults: number; children: number; infants: number }) => `${n.adults} adult${n.adults === 1 ? "" : "s"}, ${n.children} child${n.children === 1 ? "" : "ren"}, ${n.infants} infant${n.infants === 1 ? "" : "s"}`;
  throw new DomainError("PASSENGERS_MISMATCH", `The offer is priced for ${say(offer)}, and the travellers named are ${say({ adults, children, infants })} on the day of travel. Search again with numAdults ${adults}, numChildren ${children}, numInfants ${infants}, and take the offer that answers.`, 422);
}

/** A passenger of a trip by name, as the airline's rules name them ("p1"). A trip that is not the account's has none to find: the name is handed on, and the rules refuse the trip. */
export function passengerIdOf(trip: Pick<air.Trip, "id" | "passengers"> | null, name: string): string {
  if (!trip) return name;
  const found = trip.passengers.find((p) => same(p.name, name));
  if (!found) throw new DomainError("UNKNOWN_PASSENGER", `trip ${trip.id} has no passenger ${name}: its passengers are ${trip.passengers.map((p) => p.name).join(", ")}`, 404);
  return found.id;
}
