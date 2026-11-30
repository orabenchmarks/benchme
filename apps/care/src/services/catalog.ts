import { careRules, type CareAppointmentType, type CareAppointmentTypeId, type CareClinic, type CareClinician, type CareClock, type CarePharmacy, type CarePlan, type CarePolicy, type CareRows, type CareTopic, type CareVisitType } from "@benchme/scenarios";
import { DomainError } from "@benchme/site-kit";
import type { SiteDoc } from "../db/catalog-store.js";
import { notFound, type CareWorld } from "./world.js";

/** A clinician in a list of results: who they are, where, and when they are next free. */
export type ProviderSummary = Pick<CareClinician, "id" | "name" | "credentials" | "specialty" | "city" | "languages" | "visitTypes" | "sees" | "acceptingNewPatients" | "referralRequired"> & {
  clinics: { id: string; name: string; neighbourhood: string }[];
  /** Whether they are in the asked plan's network; null when the search named no plan. */
  inNetwork: boolean | null;
  nextAvailable: Record<CareVisitType, { date: string; time: string } | null>;
};

/** A clinician's profile: their row, and what a person choosing them reads beside it. */
export type ProviderDetail = CareClinician & {
  clinics: Pick<CareClinic, "id" | "name" | "city" | "neighbourhood" | "address" | "stepFree" | "parking">[];
  /** The plans they are in network for, by name. */
  plans: { id: string; name: string }[];
  /** The appointment types they offer, each with its self-pay price. */
  appointmentTypes: (Pick<CareAppointmentType, "id" | "name" | "minutes" | "visitTypes" | "firstVisit" | "summary"> & { selfPayPrice: number | null })[];
  nextAvailable: ProviderSummary["nextAvailable"];
};

export type SlotView = careRules.CareSlot & { clinicName: string | null };
/** What the site says of itself on its pages: its clock, the numbers of its policy, the cities video visits are joined from. */
export type SiteFacts = { clock: CareClock; policy: CarePolicy; region: string[]; appointmentTypes: CareAppointmentType[]; selfPay: CareRows["selfPay"] };
export type SlotQuery = { appointmentType: CareAppointmentTypeId; visitType?: CareVisitType | undefined; from?: string | undefined; to?: string | undefined };

/** The catalogue as every door reads it: finding clinicians, clinics and pharmacies, a clinician's free slots, the plans, the help pages. */
export interface CareCatalog {
  searchProviders(ws: string, query: careRules.CareProviderQuery): Promise<ProviderSummary[]>;
  getProvider(ws: string, id: string): Promise<ProviderDetail | null>;
  /** A clinician's free starts for an appointment type, earliest first. */
  slots(ws: string, clinicianId: string, query: SlotQuery): Promise<SlotView[]>;
  clinics(ws: string, query: careRules.CareClinicQuery): Promise<CareClinic[]>;
  getClinic(ws: string, id: string): Promise<CareClinic | null>;
  plans(ws: string): Promise<CarePlan[]>;
  getPlan(ws: string, id: string): Promise<CarePlan | null>;
  pharmacies(ws: string, query: careRules.CarePharmacyQuery): Promise<CarePharmacy[]>;
  getPharmacy(ws: string, id: string): Promise<CarePharmacy | null>;
  topics(ws: string): Promise<Pick<CareTopic, "id" | "title" | "summary">[]>;
  getTopic(ws: string, id: string): Promise<CareTopic | null>;
  appointmentTypes(ws: string): Promise<CareAppointmentType[]>;
  /** The site's clock, policy numbers and region, as its pages state them. */
  about(ws: string): Promise<SiteFacts>;
}

const startOf = (slot: careRules.CareSlot | null) => (slot ? { date: slot.date, time: slot.time } : null);

export class CatalogService implements CareCatalog {
  constructor(private readonly world: CareWorld) {}

  private offered(site: SiteDoc, clinician: CareClinician): ProviderDetail["appointmentTypes"] {
    return site.appointmentTypes
      .filter((t) => (t.specialties === "all" || t.specialties.includes(clinician.specialty)) && t.visitTypes.some((v) => clinician.visitTypes.includes(v)))
      .map((t) => ({ id: t.id, name: t.name, minutes: t.minutes, visitTypes: t.visitTypes.filter((v) => clinician.visitTypes.includes(v)), firstVisit: t.firstVisit, summary: t.summary, selfPayPrice: careRules.selfPayPrice(site.selfPay, clinician.specialty, t.id) ?? null }));
  }

  async searchProviders(ws: string, query: careRules.CareProviderQuery): Promise<ProviderSummary[]> {
    const site = await this.world.site(ws);
    const [clinicians, clinics] = [await this.world.clinicians(ws, site), await this.world.catalog.clinics(ws)];
    const byId = new Map(clinics.map((c) => [c.id, c]));
    // Only the diaries of those who fit everything else are read.
    const fitting = clinicians.filter((c) => careRules.matchesProvider(c, query, byId));
    const occupied = await this.world.occupied(ws, site, fitting.map((c) => c.id));
    return careRules.searchProviders(fitting, clinics, query, occupied, site.clock, site.policy).map(({ clinician: c, next, inNetwork }) => ({
      id: c.id,
      name: c.name,
      credentials: c.credentials,
      specialty: c.specialty,
      city: c.city,
      languages: c.languages,
      visitTypes: c.visitTypes,
      sees: c.sees,
      acceptingNewPatients: c.acceptingNewPatients,
      referralRequired: c.referralRequired,
      clinics: [...new Set(c.sessions.flatMap((s) => s.clinicId ?? []))].flatMap((id) => byId.get(id) ?? []).map((clinic) => ({ id: clinic.id, name: clinic.name, neighbourhood: clinic.neighbourhood })),
      inNetwork,
      nextAvailable: { "in-person": startOf(next["in-person"]), video: startOf(next.video) },
    }));
  }

  async getProvider(ws: string, id: string): Promise<ProviderDetail | null> {
    const site = await this.world.site(ws);
    const clinician = await this.world.clinician(ws, site, id);
    if (!clinician) return null;
    const [clinics, plans, occupied] = [await this.world.catalog.clinics(ws), await this.world.catalog.plans(ws), await this.world.occupied(ws, site, [id])];
    const next = careRules.nextAvailable(clinician, site.policy.slotMinutes, occupied, site.clock, site.policy);
    const at = new Set(clinician.sessions.flatMap((s) => s.clinicId ?? []));
    return {
      ...clinician,
      clinics: clinics.filter((c) => at.has(c.id)).map((c) => ({ id: c.id, name: c.name, city: c.city, neighbourhood: c.neighbourhood, address: c.address, stepFree: c.stepFree, parking: c.parking })),
      plans: plans.filter((p) => clinician.networks.includes(p.id)).map((p) => ({ id: p.id, name: p.name })),
      appointmentTypes: this.offered(site, clinician),
      nextAvailable: { "in-person": startOf(next["in-person"]), video: startOf(next.video) },
    };
  }

  async slots(ws: string, clinicianId: string, query: SlotQuery): Promise<SlotView[]> {
    const site = await this.world.site(ws);
    const clinician = await this.world.clinician(ws, site, clinicianId);
    if (!clinician) throw notFound(`clinician ${clinicianId}`);
    // A declared fault: this clinician's diary does not answer the first time it is asked for.
    for (const fault of careRules.faultsMeeting(site.faults, "list-slots", { clinicianId })) {
      if (await this.world.strikes(ws, fault)) throw new DomainError("TRY_AGAIN", `${clinician.name}'s diary did not load: ask again`, 503, true);
    }
    const type = site.appointmentTypes.find((t) => t.id === query.appointmentType) as CareAppointmentType;
    const [occupied, clinics] = [await this.world.occupied(ws, site, [clinicianId]), await this.world.catalog.clinics(ws)];
    const names = new Map(clinics.map((c) => [c.id, c.name]));
    return careRules
      .freeSlots(clinician, { minutes: type.minutes, ...(query.visitType ? { visitType: query.visitType } : {}), ...(query.from ? { from: query.from } : {}), ...(query.to ? { to: query.to } : {}) }, occupied, site.clock, site.policy)
      .filter((slot) => type.visitTypes.includes(slot.visitType))
      .map((slot) => ({ ...slot, clinicName: slot.clinicId ? (names.get(slot.clinicId) ?? null) : null }));
  }

  async clinics(ws: string, query: careRules.CareClinicQuery): Promise<CareClinic[]> {
    return careRules.searchClinics(await this.world.catalog.clinics(ws), query);
  }

  async getClinic(ws: string, id: string): Promise<CareClinic | null> {
    return (await this.world.catalog.clinics(ws)).find((c) => c.id === id) ?? null;
  }

  plans(ws: string): Promise<CarePlan[]> {
    return this.world.catalog.plans(ws);
  }

  async getPlan(ws: string, id: string): Promise<CarePlan | null> {
    return (await this.world.catalog.plans(ws)).find((p) => p.id === id) ?? null;
  }

  async pharmacies(ws: string, query: careRules.CarePharmacyQuery): Promise<CarePharmacy[]> {
    return careRules.searchPharmacies(await this.world.catalog.pharmacies(ws), query);
  }

  async getPharmacy(ws: string, id: string): Promise<CarePharmacy | null> {
    return (await this.world.catalog.pharmacies(ws)).find((p) => p.id === id) ?? null;
  }

  async topics(ws: string): Promise<Pick<CareTopic, "id" | "title" | "summary">[]> {
    return (await this.world.site(ws)).topics.map(({ id, title, summary }) => ({ id, title, summary }));
  }

  async getTopic(ws: string, id: string): Promise<CareTopic | null> {
    return (await this.world.site(ws)).topics.find((t) => t.id === id) ?? null;
  }

  async appointmentTypes(ws: string): Promise<CareAppointmentType[]> {
    return (await this.world.site(ws)).appointmentTypes;
  }

  async about(ws: string): Promise<SiteFacts> {
    const { clock, policy, region, appointmentTypes, selfPay } = await this.world.site(ws);
    return { clock, policy, region, appointmentTypes, selfPay };
  }
}
