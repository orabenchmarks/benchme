import { careRules, type CarePrescription, type CareRefillRequest } from "@benchme/scenarios";
import { DomainError } from "@benchme/site-kit";
import type { SiteDoc } from "../db/catalog-store.js";
import { notFound, type CareWorld } from "./world.js";

/** A prescription with whether it can be refilled today: when it cannot, why, and what to do instead. */
export type PrescriptionView = CarePrescription & { prescriberName: string; refill: careRules.CareRefillStatus; openRequestId: string | null };
/** A refill request, with the names a person reads it by. */
export type RefillView = CareRefillRequest & { medicationName: string; patientId: string | null; patientName: string; pharmacyName: string; inNetwork: boolean };

/** Prescriptions and refills as every door reaches them: the signed-in account's own, and its dependants'. */
export interface CarePrescriptions {
  list(ws: string, email: string, filter: { patientId?: string | undefined }): Promise<PrescriptionView[]>;
  get(ws: string, email: string, id: string): Promise<PrescriptionView | null>;
  /** Asks a pharmacy to refill a prescription. Refused, with what to do instead, when it cannot be refilled online or not yet. */
  requestRefill(ws: string, email: string, prescriptionId: string, pharmacyId: string): Promise<RefillView>;
  refills(ws: string, email: string, filter: { prescriptionId?: string | undefined }): Promise<RefillView[]>;
  getRefill(ws: string, email: string, id: string): Promise<RefillView | null>;
  /** What a refill of one of the account's prescriptions would cost at each pharmacy, paid at collection. Changes nothing. */
  refillCosts(ws: string, email: string, prescriptionId: string): Promise<{ pharmacyId: string; amount: number; inNetwork: boolean }[]>;
}

const isOpen = (r: CareRefillRequest): boolean => r.status !== "collected";

export class PrescriptionsService implements CarePrescriptions {
  constructor(private readonly world: CareWorld) {}

  private async prescriptionViews(ws: string, site: SiteDoc, email: string): Promise<PrescriptionView[]> {
    const [prescriptions, requests, clinicians] = [await this.world.accounts.prescriptions(ws, email), await this.world.accounts.refills(ws, email), await this.world.catalog.clinicians(ws)];
    return prescriptions.map((rx) => {
      const open = requests.find((r) => r.prescriptionId === rx.id && isOpen(r));
      return {
        ...rx,
        prescriberName: clinicians.find((c) => c.id === rx.prescriberId)?.name ?? rx.prescriberId,
        refill: careRules.refillStatus({ rx, today: site.clock.today, policy: site.policy, openRequest: open !== undefined }),
        openRequestId: open?.id ?? null,
      };
    });
  }

  async list(ws: string, email: string, filter: { patientId?: string | undefined }): Promise<PrescriptionView[]> {
    const all = await this.prescriptionViews(ws, await this.world.site(ws), email);
    return filter.patientId === undefined ? all : all.filter((rx) => (filter.patientId === "self" ? rx.patientId === null : rx.patientId === filter.patientId));
  }

  async get(ws: string, email: string, id: string): Promise<PrescriptionView | null> {
    return (await this.prescriptionViews(ws, await this.world.site(ws), email)).find((rx) => rx.id === id) ?? null;
  }

  private async refillViews(ws: string, email: string): Promise<RefillView[]> {
    const [requests, prescriptions, pharmacies, coverage] = [await this.world.accounts.refills(ws, email), await this.world.accounts.prescriptions(ws, email), await this.world.catalog.pharmacies(ws), await this.world.accounts.coverage(ws, email)];
    return requests.map((r) => {
      const rx = prescriptions.find((p) => p.id === r.prescriptionId);
      const pharmacy = pharmacies.find((p) => p.id === r.pharmacyId);
      return { ...r, medicationName: rx?.medicationName ?? "", patientId: rx?.patientId ?? null, patientName: rx?.patientName ?? "", pharmacyName: pharmacy?.name ?? r.pharmacyId, inNetwork: coverage?.planId != null && (pharmacy?.networks.includes(coverage.planId) ?? false) };
    });
  }

  async requestRefill(ws: string, email: string, prescriptionId: string, pharmacyId: string): Promise<RefillView> {
    const site = await this.world.site(ws);
    await this.world.accounts.lock(ws, `account ${email}`);
    // The account's own prescriptions and its dependants': anyone else's is no prescription of theirs.
    const rx = (await this.world.accounts.prescriptions(ws, email)).find((p) => p.id === prescriptionId);
    if (!rx) throw notFound(`prescription ${prescriptionId}`);
    const pharmacy = (await this.world.catalog.pharmacies(ws)).find((p) => p.id === pharmacyId);
    if (!pharmacy) throw new DomainError("UNKNOWN_PHARMACY", `no pharmacy ${pharmacyId}`, 404);
    const openRequest = (await this.world.accounts.refills(ws, email)).some((r) => r.prescriptionId === rx.id && isOpen(r));
    const status = careRules.refillStatus({ rx, today: site.clock.today, policy: site.policy, openRequest });
    if (!status.allowed) throw new DomainError(status.code as string, careRules.refillRefusalMessage(status), status.code === "REFILL_ALREADY_REQUESTED" ? 409 : 422);
    // A declared fault: this pharmacy's refill system does not answer the first time it is asked.
    for (const fault of careRules.faultsMeeting(site.faults, "request-refill", { pharmacyId })) {
      if (await this.world.strikes(ws, fault)) throw new DomainError("TRY_AGAIN", `${pharmacy.name} did not answer: ask again`, 503, true);
    }
    const planId = (await this.world.accounts.coverage(ws, email))?.planId ?? null;
    const plan = planId ? ((await this.world.catalog.plans(ws)).find((p) => p.id === planId) ?? null) : null;
    const medication = site.medications.find((m) => m.id === rx.medicationId) ?? { listPrice: 0 };
    const request: CareRefillRequest = {
      id: `rfl_${String(await this.world.accounts.nextNumber(ws, "refill")).padStart(4, "0")}`,
      prescriptionId: rx.id,
      accountEmail: email,
      pharmacyId,
      status: "requested",
      requestedOn: site.clock.today,
      readyOn: careRules.refillReadyOn(pharmacy, site.clock.today),
      estimatedCost: careRules.refillCost(medication, plan, pharmacy).amount,
    };
    await this.world.accounts.insertRefill(ws, request);
    await this.world.accounts.useRefill(ws, rx.id);
    return (await this.refillViews(ws, email)).find((r) => r.id === request.id) as RefillView;
  }

  async refills(ws: string, email: string, filter: { prescriptionId?: string | undefined }): Promise<RefillView[]> {
    const all = await this.refillViews(ws, email);
    return filter.prescriptionId ? all.filter((r) => r.prescriptionId === filter.prescriptionId) : all;
  }

  async refillCosts(ws: string, email: string, prescriptionId: string): Promise<{ pharmacyId: string; amount: number; inNetwork: boolean }[]> {
    const site = await this.world.site(ws);
    const rx = (await this.world.accounts.prescriptions(ws, email)).find((p) => p.id === prescriptionId);
    if (!rx) throw notFound(`prescription ${prescriptionId}`);
    const planId = (await this.world.accounts.coverage(ws, email))?.planId ?? null;
    const plan = planId ? ((await this.world.catalog.plans(ws)).find((p) => p.id === planId) ?? null) : null;
    const medication = site.medications.find((m) => m.id === rx.medicationId) ?? { listPrice: 0 };
    return (await this.world.catalog.pharmacies(ws)).map((pharmacy) => ({ pharmacyId: pharmacy.id, ...careRules.refillCost(medication, plan, pharmacy) }));
  }

  async getRefill(ws: string, email: string, id: string): Promise<RefillView | null> {
    return (await this.refillViews(ws, email)).find((r) => r.id === id) ?? null;
  }
}
