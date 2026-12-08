import { ToolRegistry, type CommonKitToolsDeps } from "@benchme/site-kit";
import type { ToolContext } from "../../mcp/context.js";
import { registerCommonFindTools } from "./tools-find.js";
import { registerCommonRefillTools } from "./tools-refills.js";
import { registerCommonVisitTools } from "./tools-visits.js";

export type CareCommonDeps = { kit: Pick<CommonKitToolsDeps, "callers" | "payments"> };

/**
 * Calvenor Health's `common` tools: the health domain of the WebMCP common-tools catalog and its shared reservation
 * tools, in the catalog's names, over the same services the site's own tools and its REST API run (a handler's
 * context), so what they leave in the site's rows and ledger is what those leave.
 *
 * How they differ from the site's own tools is the catalog's design:
 * - one small set on every page, not a tool per control of each page;
 * - a search given the kind of visit answers with bookable slots, each with its price, and `schedule_appointment`
 *   takes a slot: finding and booking a visit is two calls. The site still estimates and then books underneath;
 * - a visit charged when it is booked is paid with a saved payment method, the default unless one is named. No tool
 *   takes a card;
 * - no tool signs anybody in: a person does that on the site's sign-in page.
 *
 * Nine tools are all the set has room for beside the kit's three, so what the site does beyond the catalog's tools
 * is folded into them, in fields named the catalog's way, and not given tools of its own: what a visit costs the
 * account and who the account can book for (`get_physician`), a clinic's hours and services (its `locations`), the
 * plan on the account (the `insurancePlan` an answer names, which `inNetwork` is about), a refill already requested
 * (`list_prescriptions`). An appointment is moved with the catalog's own `update_reservation`.
 *
 * What the catalog has and this site does not do (looking up a condition or a drug, a vaccination at a pharmacy,
 * delivery of a refill) is left out: a toolset registers what its site can do.
 */
export function careCommonTools(d: CareCommonDeps): ToolRegistry<ToolContext> {
  return registerCommonRefillTools(registerCommonVisitTools(registerCommonFindTools(new ToolRegistry<ToolContext>({ vertical: "health" })), d.kit));
}
