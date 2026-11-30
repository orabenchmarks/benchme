import type { DomainError } from "@benchme/site-kit";
import { sentence } from "./site.js";

/**
 * A refusal of the site's rules as the seats page says it to a person: a title in plain words, and the rule's own
 * words (which name the seat, the pair, the rating) under it. A code with no title of its own is said by its words.
 */
const TITLES: Readonly<Record<string, string>> = {
  NO_SEATS: "Choose your seats",
  NO_TICKETS: "Choose your tickets",
  UNKNOWN_SEAT: "That seat is not on this map",
  DUPLICATE_SEAT: "A seat was chosen twice",
  SEAT_NOT_FOR_SALE: "That seat is not for sale",
  SEAT_TAKEN: "Someone got there first",
  RECLINER_PAIR: "Recliners are sold in pairs",
  WHEELCHAIR_SPACE: "That is a wheelchair space",
  COMPANION_SEAT: "That is a companion seat",
  SINGLE_SEAT_GAP: "Please don't leave a single empty seat",
  TOO_MANY_TICKETS: "That's more than one order can hold",
  TICKET_TYPE_NOT_SOLD: "That ticket type isn't sold for this",
  AGE_RESTRICTED: "Child tickets can't be sold for this",
  ADULT_REQUIRED: "Children need an adult with them",
  FAMILY_BUNDLE_OF_FOUR: "Family bundles are four seats",
  UNKNOWN_TIER: "Choose a part of the house",
  SOLD_OUT: "Sold out",
  NOT_ENOUGH_SEATS: "Not enough places left",
  CANNOT_SEAT_TOGETHER: "We can't seat you all together there",
  NAME_THE_SEATS: "Choose those seats on the map",
  NO_WHEELCHAIR_SPACE: "No wheelchair space free",
  SHOWING_CANCELLED: "This showing has been cancelled",
  SHOWING_STARTED: "This showing has started",
  FLEX_NOT_OFFERED: "Flexible tickets are for films only",
  EXTRA_NOT_OFFERED: "That extra isn't offered here",
  EXCHANGE_PARTY_SIZE: "An exchange keeps the number of tickets",
  EXCHANGE_SAME_EVENT_ONLY: "That exchange isn't possible",
  EXCHANGE_WINDOW_CLOSED: "It's too late to exchange",
  ORDER_REFUNDED: "That order was refunded",
  TRY_AGAIN: "Something went wrong on our side",
  BAD_SELECTION: "Choose your seats or the best available",
};

/** What a person is told after these words: the way on, for the refusals that have one. */
const NEXT: Readonly<Record<string, string>> = {
  SINGLE_SEAT_GAP: "Move your selection along by one seat, or take the empty seat too.",
  RECLINER_PAIR: "Choose both seats of the pair, or another pair.",
  WHEELCHAIR_SPACE: "If someone in your party uses a wheelchair, say how many under Wheelchair users and choose again.",
  COMPANION_SEAT: "Choose the wheelchair space beside it as well, or another seat.",
  AGE_RESTRICTED: "Choose adult or student tickets, or another film.",
  ADULT_REQUIRED: "Add an adult or senior ticket to the order.",
  SEAT_TAKEN: "Those seats are now shown as taken. Choose others.",
  CANNOT_SEAT_TOGETHER: "Try another part of the house, a smaller party, or pick seats on the map.",
  NOT_ENOUGH_SEATS: "Try fewer tickets or another showtime.",
  SOLD_OUT: "Try another showtime.",
  TRY_AGAIN: "Nothing was held. Please try again.",
  TOO_MANY_TICKETS: "Split your party into two orders.",
};

export function refusalWords(err: Pick<DomainError, "code" | "message">): { title: string; text: string } {
  const title = TITLES[err.code] ?? "That couldn't be done";
  const next = NEXT[err.code];
  return { title, text: `${sentence(err.message)}${next ? ` ${next}` : ""}` };
}
