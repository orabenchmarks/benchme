import { air } from "@benchme/scenarios";
import { DomainError } from "@benchme/site-kit";

/**
 * A flight offer is one itinerary on one fare for a party counted by kind: what a search answers with, and what a
 * reservation is made of. Its id carries exactly that and nothing else, so an offer needs no row: the airline prices
 * and checks it again when it is quoted or reserved. To a caller it is an opaque string a search answered with.
 *
 * A quoted offer (`get_flight_quote`) is another kind: the id of a price the airline fixed for fifteen minutes.
 */
export type FlightOffer = { itineraryId: string; fareFamily: air.FareFamilyId; adults: number; children: number; infants: number };

const PREFIX = "fo_";
const QUOTED = "foq_";

export const offerIdOf = (o: FlightOffer): string => `${PREFIX}${Buffer.from([o.itineraryId, o.fareFamily, o.adults, o.children, o.infants].join("|")).toString("base64url")}`;
export const quotedOfferIdOf = (quoteId: string): string => `${QUOTED}${quoteId}`;

const unknown = () => new DomainError("UNKNOWN_OFFER", "No such offer. Use a flightOfferId from search_flights, or the one get_flight_quote answered with.", 404);

/** What an offer id stands for: the offer it carries, or the quote that fixed its price. Refuses (UNKNOWN_OFFER) anything a read did not answer with. */
export function readOfferId(id: string): { offer: FlightOffer } | { quoteId: string } {
  if (id.startsWith(QUOTED) && id.length > QUOTED.length) return { quoteId: id.slice(QUOTED.length) };
  if (!id.startsWith(PREFIX)) throw unknown();
  const parts = Buffer.from(id.slice(PREFIX.length), "base64url").toString("utf8").split("|");
  const [itineraryId, fareFamily] = parts;
  const [adults, children, infants] = parts.slice(2).map(Number);
  const whole = (n: number | undefined): n is number => n !== undefined && Number.isInteger(n) && n >= 0;
  if (parts.length !== 5 || !itineraryId || !air.parseItineraryId(itineraryId) || !(fareFamily !== undefined && fareFamily in air.FARE_FAMILIES) || !whole(adults) || !whole(children) || !whole(infants)) throw unknown();
  return { offer: { itineraryId, fareFamily: fareFamily as air.FareFamilyId, adults, children, infants } };
}

/** The offer an id carries, for a tool that takes one a search answered with and not a quoted one. */
export function plainOffer(id: string, quoted: string): FlightOffer {
  const read = readOfferId(id);
  if ("quoteId" in read) throw new DomainError("OFFER_ALREADY_QUOTED", quoted, 422);
  return read.offer;
}
