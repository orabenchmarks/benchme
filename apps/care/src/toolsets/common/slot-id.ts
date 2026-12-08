import { CARE_APPOINTMENT_TYPE_IDS, CARE_VISIT_TYPES, careRules, type CareAppointmentTypeId, type CareVisitType } from "@benchme/scenarios";
import { DomainError } from "@benchme/site-kit";

/**
 * A slot is one free start of one clinician for one kind of visit, held one way: what a search or a clinician's
 * profile answers with, and what an appointment is made of. Its id carries exactly that and nothing else, so a slot
 * needs no row: the site checks it again, and prices it, when it is scheduled. To a caller it is an opaque string a
 * read answered with.
 */
export type Slot = { clinicianId: string; date: string; time: string; appointmentType: CareAppointmentTypeId; visitType: CareVisitType };

const PREFIX = "sl_";

export const slotIdOf = (s: Slot): string => `${PREFIX}${Buffer.from([s.clinicianId, s.date, s.time, s.appointmentType, s.visitType].join("|")).toString("base64url")}`;

const unknown = () => new DomainError("UNKNOWN_SLOT", "No such slot. Use a slotId from search_physicians or get_physician (given an appointmentType).", 404);
const oneOf = <T extends string>(set: readonly T[], value: string | undefined): value is T => (set as readonly string[]).includes(value ?? "");

/** What a slot id stands for. Refuses (UNKNOWN_SLOT) anything a read did not answer with. */
export function readSlotId(id: string): Slot {
  if (!id.startsWith(PREFIX)) throw unknown();
  const parts = Buffer.from(id.slice(PREFIX.length), "base64url").toString("utf8").split("|");
  const [clinicianId, date, time, appointmentType, visitType] = parts;
  if (parts.length !== 5 || !clinicianId || !date || !time || !careRules.isDate(date) || !careRules.isTime(time) || !oneOf(CARE_APPOINTMENT_TYPE_IDS, appointmentType) || !oneOf(CARE_VISIT_TYPES, visitType)) throw unknown();
  return { clinicianId, date, time, appointmentType, visitType };
}
