import { about, read, unrecorded, write, type LedgerRules } from "@benchme/site-kit";
import type { BoxOffice } from "../services/box-office.js";
import type { Catalog } from "../services/catalog.js";

/** What the ledger keeps of looking at what is on: a read of one event, showtime, seat map, venue or help topic. Searches and lists are not recorded. */
export const CATALOG_LEDGER: LedgerRules<Catalog> = {
  searchEvents: unrecorded,
  listShowtimes: unrecorded,
  listVenues: unrecorded,
  listHelpTopics: unrecorded,
  getEvent: read("event", ([id]) => id),
  eventsByIds: unrecorded,
  getShowtime: read("showtime", ([id]) => id),
  getSeatMap: read("seat_map", ([showingId]) => showingId),
  priceLists: unrecorded,
  getVenue: read("venue", ([id]) => id),
  getHelpTopic: read("help_topic", ([slug]) => slug),
};

/**
 * What the ledger keeps of the box office. A hold is a write whose action is `hold`: it takes seats from everyone
 * else for a while, and changes nothing that was bought. Buying creates an order, an exchange changes one, a refund
 * is its own action. A purchase or an exchange that is refused has no new entity to name, so each says which hold it
 * was for; a refused hold says which showtime.
 */
export const BOX_OFFICE_LEDGER: LedgerRules<BoxOffice> = {
  holdSeats: write("hold", "hold", (_args, hold) => hold?.id, about("showtime", ([, input]) => input.showingId)),
  getHold: read("hold", ([, id]) => id),
  listHolds: unrecorded,
  buyTickets: write("order", "create", (_args, order) => order?.id, about("hold", ([, holdId]) => holdId)),
  listOrders: unrecorded,
  getOrder: read("order", ([, id]) => id),
  exchangeTickets: write("order", "change", ([, orderId]) => orderId, about("hold", ([, , holdId]) => holdId)),
  refundOrder: write("order", "refund", ([, orderId]) => orderId),
  getMembership: read("membership", ([email]) => email),
};
