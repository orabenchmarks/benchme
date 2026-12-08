import type { CareAppointmentTypeId } from "@benchme/scenarios";
import type { ToolContext } from "../../mcp/context.js";
import type { PriceGuideLine } from "../../services/appointment-views.js";
import { slotOf, visitTypeOf, type VisitFacts } from "./map.js";
import { planNamed } from "./place.js";

/**
 * What more than one `common` tool reads of the site before it answers, each through the site's own services
 * (the handler's context): the plan an answer's `inNetwork` is about, a clinician's open slots, the names a
 * reservation is said with.
 */

/** The plan an answer's `inNetwork` is about: the one the call names, which is also filtered by (`asked`), else the one saved on the signed-in account. */
export type PlanInQuestion = { id: string; name: string; asked: boolean };

export async function planFor(c: ToolContext, email: string, insurancePlan: string | undefined): Promise<PlanInQuestion | null> {
  if (insurancePlan !== undefined) {
    const { id, name } = planNamed(insurancePlan, await c.catalog.plans(c.workspaceId));
    return { id, name, asked: true };
  }
  const saved = email ? await c.patients.planOf(c.workspaceId, email) : null;
  return saved ? { ...saved, asked: false } : null;
}

export type SlotQuery = { appointmentType: CareAppointmentTypeId; telehealth?: boolean | undefined; startDate?: string | undefined; endDate?: string | undefined; earliestTime?: string | undefined };

/**
 * A clinician's earliest open slots for a kind of visit, `count` at most, each with what the visit costs the account.
 * `guide` is the site's price guide for the clinician: it lists the kinds of visit they offer and each way they hold
 * them, so a clinician who does not offer what is asked has no slot to give, and one who does is read their diary.
 */
export async function slotsOf(c: ToolContext, clinicianId: string, guide: readonly PriceGuideLine[], q: SlotQuery, count: number): Promise<ReturnType<typeof slotOf>[]> {
  const visitType = visitTypeOf(q.telehealth);
  const offered = guide.filter((line) => line.appointmentType === q.appointmentType && (!visitType || line.visitType === visitType));
  if (offered.length === 0) return [];
  const free = await c.catalog.slots(c.workspaceId, clinicianId, { appointmentType: q.appointmentType, visitType, from: q.startDate, to: q.endDate });
  return free
    .filter((slot) => !q.earliestTime || slot.time >= q.earliestTime)
    .flatMap((slot) => offered.filter((line) => line.visitType === slot.visitType).map((line) => slotOf(slot, line)))
    .slice(0, count);
}

/** The names a reservation is said with: each kind of visit's, and the clinics'. */
export async function visitFacts(c: ToolContext): Promise<VisitFacts> {
  const [types, clinics] = [await c.catalog.appointmentTypes(c.workspaceId), await c.catalog.clinics(c.workspaceId, {})];
  return { typeName: (id) => types.find((t) => t.id === id)?.name ?? id, clinic: (id) => clinics.find((clinic) => clinic.id === id) };
}
