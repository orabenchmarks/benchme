import { ageOn, instantOf, isDate } from "../clock.js";
import type { CareAppointment, CareClock, CareDependant, CarePolicy } from "../types.js";
import type { CareProblem } from "./booking.js";

/**
 * Who an account can act for: its holder, and the children on it. An adult has an account of their own: nobody
 * else's holds their appointments, their prescriptions or their records.
 */

export const DEPENDANT_ERRORS = ["BAD_NAME", "BAD_BIRTH_DATE", "NOT_A_MINOR", "DEPENDANT_EXISTS"] as const;

/** Why this person cannot be added to an account as a dependant, or null. */
export function dependantProblem(input: { name: string; birthDate: string }, existing: readonly Pick<CareDependant, "name" | "birthDate">[], clock: CareClock, policy: Pick<CarePolicy, "adultAge">): CareProblem | null {
  const name = input.name.trim();
  if (name.length < 2) return { code: "BAD_NAME", message: "give the child's full name" };
  if (!isDate(input.birthDate) || input.birthDate > clock.today) return { code: "BAD_BIRTH_DATE", message: "a date of birth is a date on or before today, as YYYY-MM-DD" };
  if (ageOn(input.birthDate, clock.today) >= policy.adultAge) return { code: "NOT_A_MINOR", message: `only children under ${policy.adultAge} can be added to an account: an adult has an account of their own` };
  if (existing.some((d) => d.name.trim().toLowerCase() === name.toLowerCase() && d.birthDate === input.birthDate)) return { code: "DEPENDANT_EXISTS", message: `${name} is already on this account` };
  return null;
}

export const REMOVE_DEPENDANT_ERRORS = ["HAS_UPCOMING_APPOINTMENTS"] as const;

/** Why a dependant cannot be taken off an account, or null: not while appointments are booked for them. */
export function removeDependantProblem(dependant: Pick<CareDependant, "id" | "name">, appointments: readonly Pick<CareAppointment, "patientId" | "status" | "date" | "time">[], clock: CareClock): CareProblem | null {
  const upcoming = appointments.filter((a) => a.patientId === dependant.id && a.status === "booked" && instantOf(a.date, a.time) > Date.parse(clock.now));
  return upcoming.length > 0 ? { code: "HAS_UPCOMING_APPOINTMENTS", message: `${dependant.name} has ${upcoming.length} upcoming appointment${upcoming.length === 1 ? "" : "s"}: cancel ${upcoming.length === 1 ? "it" : "them"} first` } : null;
}
