import { careRules, type CareClinician, type CareFault } from "@benchme/scenarios";
import { DomainError, type Faults, type ProfilesRepo, type UsersRepo } from "@benchme/site-kit";
import type { AccountStore } from "../db/account-store.js";
import type { CatalogStore, SiteDoc } from "../db/catalog-store.js";

/** A rule's refusal as a door answers it. Most are 422; these are a conflict with what the site holds now. */
const STATUS: Readonly<Record<string, number>> = { SLOT_TAKEN: 409, OVERLAPPING_APPOINTMENT: 409, SPECIALTY_LIMIT: 409, NOT_BOOKED: 409, APPOINTMENT_STARTED: 409, FEE_NOT_ACCEPTED: 409, REFILL_ALREADY_REQUESTED: 409, DEPENDANT_EXISTS: 409, HAS_UPCOMING_APPOINTMENTS: 409 };
export const refused = (problem: careRules.CareProblem): DomainError => new DomainError(problem.code, problem.message, STATUS[problem.code] ?? 422);
export const notFound = (what: string): DomainError => new DomainError("NOT_FOUND", `no ${what}`, 404);

/**
 * The site as it stands in a workspace: the catalogue the seed wrote, with what has happened since laid over it.
 * A declared fault that has happened stays happened (a slot that went to someone else is taken, a clinician who left
 * a plan's network is out of it), and every service reads the catalogue through here so none forgets.
 */
export class CareWorld {
  constructor(
    readonly catalog: CatalogStore,
    readonly accounts: AccountStore,
    private readonly faults: Faults,
    /** Whether the request in hand is the verifier's own read. */
    private readonly observing: () => boolean = () => false,
  ) {}

  site(ws: string): Promise<SiteDoc> {
    return this.catalog.site(ws);
  }

  /** The keys of the declared faults that have happened in the workspace, among `among`. */
  async happened(ws: string, among: readonly CareFault[]): Promise<Set<string>> {
    const keys = new Set<string>();
    // One at a time: a write asks from inside its transaction, and each ask borrows a connection of its own.
    for (const fault of among) if (await this.faults.taken(ws, fault.key)) keys.add(fault.key);
    return keys;
  }

  /**
   * Whether a declared fault happens now: true the first time it is met in the workspace, false ever after. The
   * verifier's reads meet none: a fault is for whoever the journey is about, and a check that read a diary first
   * must not use it up.
   */
  async strikes(ws: string, fault: CareFault): Promise<boolean> {
    return this.observing() ? false : this.faults.take(ws, fault.key);
  }

  /** Every clinician, each in the networks they are in now. */
  async clinicians(ws: string, site: SiteDoc): Promise<CareClinician[]> {
    const price = site.faults.filter((f) => f.at === "commit-price");
    const [all, happened] = [await this.catalog.clinicians(ws), await this.happened(ws, price)];
    return all.map((c) => careRules.clinicianAfterFaults(c, site.faults, happened));
  }

  async clinician(ws: string, site: SiteDoc, id: string): Promise<CareClinician | null> {
    const found = await this.catalog.clinician(ws, id);
    if (!found) return null;
    const about = site.faults.filter((f) => f.at === "commit-price" && f.clinicianId === id);
    return careRules.clinicianAfterFaults(found, site.faults, await this.happened(ws, about));
  }

  /**
   * What is not free in those clinicians' diaries: the cells other patients hold, every booked appointment's, and the
   * cells that went to someone else when a fault happened. `except` leaves one appointment out (the one being moved).
   */
  async occupied(ws: string, site: SiteDoc, clinicianIds: readonly string[], except?: string): Promise<careRules.CareOccupied> {
    const slotFaults = site.faults.filter((f) => f.at === "commit-slot" && clinicianIds.includes(f.clinicianId));
    const [busy, booked, happened] = [await this.catalog.busy(ws, clinicianIds), await this.accounts.bookedWith(ws, clinicianIds), await this.happened(ws, slotFaults)];
    const lost = slotFaults.flatMap((f) => (f.at === "commit-slot" && happened.has(f.key) ? [{ clinicianId: f.clinicianId, date: f.date, times: [f.time] }] : []));
    return careRules.occupiedFrom([...busy, ...lost], booked, site.policy.slotMinutes, except);
  }
}

/** Who an account can act for: its holder, from the sign-in and the profile, and the children on it. */
export class PatientDirectory {
  constructor(
    private readonly accounts: AccountStore,
    private readonly users: Pick<UsersRepo, "getUser">,
    private readonly profiles: Pick<ProfilesRepo, "get">,
  ) {}

  /** The account holder as a patient. */
  async self(ws: string, email: string): Promise<careRules.CarePatientRef> {
    const [user, profile] = [await this.users.getUser(ws, email), await this.profiles.get(ws, email)];
    return { id: null, name: user?.displayName ?? email, birthDate: profile?.birthDate ?? null, relation: "self" };
  }

  /**
   * The patient an account names: its holder when none is named, or one of its own dependants by id. Anyone else's
   * dependant, or an id that is none, is refused the same way: there is no such patient on this account.
   */
  async patient(ws: string, email: string, patientId: string | null | undefined): Promise<careRules.CarePatientRef> {
    if (!patientId) return this.self(ws, email);
    const dependant = (await this.accounts.dependants(ws, email)).find((d) => d.id === patientId);
    if (!dependant) throw new DomainError("UNKNOWN_PATIENT", `no dependant ${patientId} on this account: list_dependants names the ones there are`, 404);
    return { id: dependant.id, name: dependant.name, birthDate: dependant.birthDate, relation: "child" };
  }
}
