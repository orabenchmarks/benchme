import { about, read, unrecorded, write, type LedgerRules } from "@benchme/site-kit";
import type { TablesRepo } from "./tables-repo.js";

/**
 * What the site's ledger keeps of each method of its rules (docs/scenarios/cuj-v2-build.md, A site): the reads of
 * one restaurant (its menu and its day among them), one reservation, one hold or one place in line; a hold
 * (`write`, action `hold`, which the verifier does not count as a change); and every booking, change, cancellation,
 * place in line and private dining request, made or refused. A refused booking has no reservation yet, so it names
 * the hold it was for; a refused hold or place in line names the restaurant. Lists and searches are not recorded.
 */
export const TABLES_LEDGER: LedgerRules<TablesRepo> = {
  searchRestaurants: unrecorded,
  getRestaurant: read("restaurant", ([id]) => id),
  // The rows behind the pages' own views: a page that shows a restaurant has recorded its read with getRestaurant.
  restaurantRows: unrecorded,
  restaurantRow: unrecorded,
  listMenu: read("menu", ([restaurantId]) => restaurantId),
  findTables: read("slots", ([restaurantId]) => restaurantId),

  holdTable: write("hold", "hold", (_args, hold) => hold?.holdId, about("restaurant", ([, request]) => request.restaurantId)),
  getHold: read("hold", ([, id]) => id),
  bookTable: write("reservation", "create", (_args, reservation) => reservation?.id, about("hold", ([, holdId]) => holdId)),

  listReservations: unrecorded,
  getReservation: read("reservation", ([, id]) => id),
  changeReservation: write("reservation", "change", ([, id]) => id, about("hold", ([, , change]) => change.holdId)),
  cancelReservation: write("reservation", "cancel", ([, id]) => id),

  joinWaitlist: write("waitlist_entry", "create", (_args, entry) => entry?.id, about("restaurant", ([, ask]) => ask.restaurantId)),
  listWaitlist: unrecorded,
  getWaitlistEntry: read("waitlist_entry", ([, id]) => id),
  leaveWaitlist: write("waitlist_entry", "cancel", ([, id]) => id),

  requestPrivateDining: write("private_dining_request", "create", (_args, request) => request?.id, about("restaurant", ([, ask]) => ask.restaurantId)),
  listPrivateDiningRequests: unrecorded,
  getPrivateDiningRequest: read("private_dining_request", ([, id]) => id),
};
