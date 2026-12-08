import { perPageIdOf, perPageToolset, type Toolset } from "@benchme/site-kit";
import type { ToolContext } from "../../mcp/context.js";
import type { PageKind } from "../../site.js";

/** The toolset's id: `common@1`'s definitions, placed page by page. */
export const CARE_COMMON_PER_PAGE_TOOLSET = perPageIdOf("common@1");

/**
 * Where each tool of `common@1` is registered in the per-page set: by the pages a person does that thing on, which
 * is where the site's own tools for the same things are (../../mcp; a test holds the two placements together). A
 * clinician's page reads the clinician; the review and payment steps book; the home page and the account list what
 * is booked; an appointment's own pages move and cancel it; the prescriptions page lists, refills and finds a
 * pharmacy, and the help pages find one too.
 *
 * A tool not named here stays on every page: the search, and the account's own (who is signed in, their saved
 * payment methods).
 */
export const CARE_COMMON_PLACEMENT: Readonly<Record<string, readonly PageKind[]>> = {
  get_physician: ["provider"],
  schedule_appointment: ["review", "payment"],
  list_reservations: ["home", "account"],
  update_reservation: ["appointment"],
  cancel_reservation: ["appointment"],
  list_prescriptions: ["home", "prescriptions"],
  request_refill: ["prescriptions"],
  search_pharmacies: ["prescriptions", "help"],
};

/** Calvenor Health's `common-per-page@1` toolset: `common@1` placed as above (site-kit's `perPageToolset`). */
export function careCommonPerPageToolset(common: Toolset<ToolContext>): Toolset<ToolContext> {
  return perPageToolset(common, {
    site: "care",
    placement: CARE_COMMON_PLACEMENT,
    summary:
      "The definitions of common@1, each registered only by the pages a person does that thing on, as the site's own tools are placed: a clinician's page reads the clinician, the review and payment steps book, an appointment's own page moves and cancels it, the prescriptions page lists and refills. The search and the account's tools stay on every page.",
  });
}
