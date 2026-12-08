import { DomainError } from "@benchme/site-kit";

/**
 * An offer is places together in one section of one showing for a party of a size: what a search or a showing's
 * ticket offers answer with, and what a purchase or an exchange is made of. For a party with wheelchair users it is
 * the wheelchair spaces kept for them, and the companion seats beside them, and it carries how many use one. Its id
 * carries exactly that and nothing else, so an offer needs no row: the site finds the places and prices them when it
 * holds them. To a caller it is an opaque string a read answered with.
 *
 * A held offer (`begin_checkout`) is another kind: its id is the hold's own, the one in the address of the hold's
 * review and payment pages, so the payment page's tool can be handed what that page is about.
 */
export type Offer = { showingId: string; section: string; quantity: number; wheelchairUsers?: number | undefined };

const PREFIX = "of_";

export const offerIdOf = (o: Offer): string => `${PREFIX}${Buffer.from([o.showingId, o.section, o.quantity, ...(o.wheelchairUsers ? [o.wheelchairUsers] : [])].join("|")).toString("base64url")}`;

const unknown = () => new DomainError("UNKNOWN_OFFER", "No such offer. Use an offerId from search_events (given quantity) or get_ticket_offers, or a held one from begin_checkout.", 404);

/**
 * What an offer id stands for: the offer it carries, or the hold that fixed its places and price. An id that begins
 * as an offer's and carries none is refused here (UNKNOWN_OFFER); any other is a hold's to the site, which says
 * whether it has one.
 */
export function readOfferId(id: string): { offer: Offer } | { holdId: string } {
  if (!id.startsWith(PREFIX)) return { holdId: id };
  const parts = Buffer.from(id.slice(PREFIX.length), "base64url").toString("utf8").split("|");
  const [showingId, section] = parts;
  const [quantity, users] = [Number(parts[2]), parts[3] === undefined ? undefined : Number(parts[3])];
  const counted = (n: number | undefined): n is number => n !== undefined && Number.isInteger(n) && n >= 1;
  if (parts.length < 3 || parts.length > 4 || !showingId || !section || !counted(quantity) || (users !== undefined && !counted(users))) throw unknown();
  return { offer: { showingId, section, quantity, ...(users !== undefined ? { wheelchairUsers: users } : {}) } };
}

/** The refusal of a held offer where an offer still to be held is asked for, or where a call names places a hold has already fixed. */
export const alreadyHeld = (what: string): DomainError => new DomainError("OFFER_ALREADY_HELD", what, 422);
