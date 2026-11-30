import { careRules, type CareDependant, type CarePlan, type CareReferral } from "@benchme/scenarios";
import { DomainError } from "@benchme/site-kit";
import { refused, type CareWorld } from "./world.js";

/** An account's insurance: its plan with the plan's copays, or none. */
export type CoverageView = { accountEmail: string; plan: CarePlan | null; memberId: string | null };
/** A child on an account, with their age today. */
export type DependantView = CareDependant & { age: number };
/** A referral on file, and whether it is in force today. */
export type ReferralView = CareReferral & { patientName: string; inForce: boolean };

/** What an account holds about its people: its insurance, the children on it, their referrals. Every method is the account's own. */
export interface CarePatients {
  coverage(ws: string, email: string): Promise<CoverageView>;
  dependants(ws: string, email: string): Promise<DependantView[]>;
  getDependant(ws: string, email: string, id: string): Promise<DependantView | null>;
  addDependant(ws: string, email: string, input: { name: string; birthDate: string }): Promise<DependantView>;
  removeDependant(ws: string, email: string, id: string): Promise<DependantView>;
  referrals(ws: string, email: string): Promise<ReferralView[]>;
}

export class PatientsService implements CarePatients {
  constructor(
    private readonly world: CareWorld,
    private readonly selfName: (ws: string, email: string) => Promise<string>,
  ) {}

  async coverage(ws: string, email: string): Promise<CoverageView> {
    const held = await this.world.accounts.coverage(ws, email);
    const plan = held?.planId ? ((await this.world.catalog.plans(ws)).find((p) => p.id === held.planId) ?? null) : null;
    return { accountEmail: email, plan, memberId: held?.memberId ?? null };
  }

  private async view(ws: string, d: CareDependant): Promise<DependantView> {
    return { ...d, age: careRules.ageOn(d.birthDate, (await this.world.site(ws)).clock.today) };
  }

  async dependants(ws: string, email: string): Promise<DependantView[]> {
    return Promise.all((await this.world.accounts.dependants(ws, email)).map((d) => this.view(ws, d)));
  }

  async getDependant(ws: string, email: string, id: string): Promise<DependantView | null> {
    return (await this.dependants(ws, email)).find((d) => d.id === id) ?? null;
  }

  async addDependant(ws: string, email: string, input: { name: string; birthDate: string }): Promise<DependantView> {
    const site = await this.world.site(ws);
    await this.world.accounts.lock(ws, `account ${email}`);
    const problem = careRules.dependantProblem(input, await this.world.accounts.dependants(ws, email), site.clock, site.policy);
    if (problem) throw refused(problem);
    const dependant: CareDependant = { id: `dep_${String(await this.world.accounts.nextNumber(ws, "dependant")).padStart(4, "0")}`, accountEmail: email, name: input.name.trim(), birthDate: input.birthDate, relation: "child" };
    await this.world.accounts.insertDependant(ws, dependant);
    return this.view(ws, dependant);
  }

  async removeDependant(ws: string, email: string, id: string): Promise<DependantView> {
    const site = await this.world.site(ws);
    await this.world.accounts.lock(ws, `account ${email}`);
    const dependant = (await this.world.accounts.dependants(ws, email)).find((d) => d.id === id);
    // Another account's dependant is no dependant of this one: the same answer as for an id that is none.
    if (!dependant) throw new DomainError("UNKNOWN_PATIENT", `no dependant ${id} on this account`, 404);
    const problem = careRules.removeDependantProblem(dependant, await this.world.accounts.appointments(ws, email), site.clock);
    if (problem) throw refused(problem);
    await this.world.accounts.deleteDependant(ws, email, id);
    return this.view(ws, dependant);
  }

  async referrals(ws: string, email: string): Promise<ReferralView[]> {
    const { today } = (await this.world.site(ws)).clock;
    const [referrals, dependants, self] = [await this.world.accounts.referrals(ws, email), await this.world.accounts.dependants(ws, email), await this.selfName(ws, email)];
    return referrals.map((r) => ({ ...r, patientName: dependants.find((d) => d.id === r.patientId)?.name ?? self, inForce: r.issuedOn <= today && today <= r.expiresOn }));
  }
}
