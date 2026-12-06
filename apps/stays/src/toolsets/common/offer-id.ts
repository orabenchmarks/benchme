import { STAYS_PLAN_IDS, type StaysPlanId } from "@benchme/scenarios";
import { DomainError } from "@benchme/site-kit";

/**
 * An offer is one room of one place on one rate for given dates and guests: what a search or a place's details
 * answer with, and what a reservation is made of. Its id carries exactly that and nothing else, so an offer needs no
 * row: the site prices and checks it again when it is quoted or reserved. To a caller it is an opaque string a read
 * answered with.
 *
 * A quoted offer (`get_lodging_quote`) is another kind: the id of a price the site fixed for fifteen minutes.
 */
export type Offer = { stayId: string; roomId: string; ratePlan: StaysPlanId; checkIn: string; checkOut: string; adults: number; children: number; pets: number };

const PREFIX = "of_";
const QUOTED = "ofq_";
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export const offerIdOf = (o: Offer): string => `${PREFIX}${Buffer.from([o.stayId, o.roomId, o.ratePlan, o.checkIn, o.checkOut, o.adults, o.children, o.pets].join("|")).toString("base64url")}`;
export const quotedOfferIdOf = (quoteId: string): string => `${QUOTED}${quoteId}`;

const unknown = () => new DomainError("UNKNOWN_OFFER", "No such offer. Use an offerId from search_lodging or get_lodging (given dates), or from get_lodging_quote.", 404);

/** What an offer id stands for: the offer it carries, or the quote that fixed its price. Refuses (UNKNOWN_OFFER) anything a read did not answer with. */
export function readOfferId(id: string): { offer: Offer } | { quoteId: string } {
  if (id.startsWith(QUOTED) && id.length > QUOTED.length) return { quoteId: id.slice(QUOTED.length) };
  if (!id.startsWith(PREFIX)) throw unknown();
  const parts = Buffer.from(id.slice(PREFIX.length), "base64url").toString("utf8").split("|");
  const [stayId, roomId, ratePlan, checkIn, checkOut] = parts;
  const [adults, children, pets] = parts.slice(5).map(Number);
  const whole = (n: number | undefined): n is number => n !== undefined && Number.isInteger(n) && n >= 0;
  if (parts.length !== 8 || !stayId || !roomId || !(STAYS_PLAN_IDS as readonly string[]).includes(ratePlan ?? "") || !DATE.test(checkIn ?? "") || !DATE.test(checkOut ?? "") || !whole(adults) || !whole(children) || !whole(pets)) throw unknown();
  return { offer: { stayId, roomId, ratePlan: ratePlan as StaysPlanId, checkIn: checkIn as string, checkOut: checkOut as string, adults, children, pets } };
}
