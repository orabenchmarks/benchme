import { DomainError, type CallerScope, type ToolHints } from "@benchme/site-kit";
import type { CareAppointments } from "../services/appointments.js";
import type { CareCatalog } from "../services/catalog.js";
import type { CarePatients } from "../services/patients.js";
import type { CarePrescriptions } from "../services/prescriptions.js";

/**
 * What a tool's handler is handed: the workspace, the site's services (each ledgered), and the callers' scope, which
 * says who is signed in. Everything a tool needs comes through here, so the registry itself is built with nothing
 * behind it and can be listed (the tool catalog) as it is served.
 */
export type ToolContext = { workspaceId: string; catalog: CareCatalog; patients: CarePatients; appointments: CareAppointments; prescriptions: CarePrescriptions; callers: CallerScope };

export const READS: ToolHints = { readOnly: true, destructive: false, idempotent: true };
/** A quote changes nothing the site holds, and each call makes a new one. */
export const QUOTES: ToolHints = { readOnly: true, destructive: false, idempotent: false };
export const WRITES: ToolHints = { readOnly: false, destructive: false, idempotent: false };
export const REMOVES: ToolHints = { readOnly: false, destructive: true, idempotent: false };

/** A read of one thing that found none: the tool's refusal, never a null answer. */
export function found<T>(value: T | null, what: string): T {
  if (value === null) throw new DomainError("NOT_FOUND", `no ${what}`, 404);
  return value;
}

/** Only the fields that were given: a filter left out is not a filter for "undefined". */
export const given = <T extends Record<string, unknown>>(args: T): { [K in keyof T]?: Exclude<T[K], undefined> } => Object.fromEntries(Object.entries(args).filter(([, v]) => v !== undefined)) as { [K in keyof T]?: Exclude<T[K], undefined> };
