import type { Persona } from "../../cuj-v2/personas.js";
import { cancellationDeadline, cancellationOutcome, type StaysCancelOutcome } from "./policies.js";
import { planOf, propertyOf } from "./pricing.js";
import type { StaysBooking, StaysCancellation, StaysFault, StaysProperty, StaysRole, StaysRows } from "./types.js";

/**
 * Finders over the stays rows, for whoever writes journeys against them (tools/intent-corpus/cuj2/sites/stays.mjs):
 * who holds a role, which bookings a role is about, what a booking's terms come to on a day, and which places a
 * journey that is not about a fault must stay away from. Pure, like the rules; apps/stays/docs/situations.md says
 * what each role is for.
 */

/** The personas who hold `role` on the site, in id order. */
export const staysPersonasIn = (rows: Pick<StaysRows, "personaRoles">, personas: readonly Persona[], role: StaysRole): Persona[] => personas.filter((p) => rows.personaRoles[p.id] === role);

/** The bookings a persona's role is about, in the order the role names them (a twin's earlier stay first); none for a role without history. */
export function staysRoleBookings(rows: Pick<StaysRows, "history" | "bookings">, personaId: string): StaysBooking[] {
  const note = rows.history.find((h) => h.personaId === personaId);
  return (note?.bookingIds ?? []).flatMap((id) => rows.bookings.filter((b) => b.id === id));
}

/** Everything a persona has booked on the site, past stays included, oldest first. */
export const staysBookingsOf = (rows: Pick<StaysRows, "bookings">, persona: Pick<Persona, "email">): StaysBooking[] => rows.bookings.filter((b) => b.email === persona.email.toLowerCase());

/** A booking's property, its cancellation rule, the last day its better terms hold, and what cancelling it on `today` comes to. */
export function staysBookingTerms(rows: Pick<StaysRows, "properties">, booking: StaysBooking, today: string): { property: StaysProperty; rule: StaysCancellation; deadline: string | null; ifCancelled: StaysCancelOutcome } | null {
  const property = propertyOf(rows, booking.stayId);
  const rule = property && planOf(property, booking.ratePlan)?.cancellation;
  if (!property || !rule) return null;
  return { property, rule, deadline: cancellationDeadline(rule, booking.checkIn), ifCancelled: cancellationOutcome(rule, booking, today) };
}

/** The places a declared fault is at: a journey that is not written against a fault books, changes and cancels elsewhere. */
export const staysFaultedIds = (rows: Pick<StaysRows, "faults">): Set<string> => new Set(rows.faults.map((f) => f.stayId));

/** The declared faults of one kind, each with the property it is at. */
export function staysFaultsOf<K extends StaysFault["kind"]>(rows: Pick<StaysRows, "faults" | "properties">, kind: K): { fault: Extract<StaysFault, { kind: K }>; property: StaysProperty }[] {
  return rows.faults.flatMap((fault) => {
    const property = propertyOf(rows, fault.stayId);
    return fault.kind === kind && property ? [{ fault: fault as Extract<StaysFault, { kind: K }>, property }] : [];
  });
}
