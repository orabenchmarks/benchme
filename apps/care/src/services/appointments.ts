import { careRules, type CareAppointment, type CareAppointmentType, type CareAppointmentTypeId, type CareClinician, type CarePlan, type CareVisitType } from "@benchme/scenarios";
import { DomainError, type ChargeWith, type Payments, type PaymentsRepo, type Quotes } from "@benchme/site-kit";
import type { SiteDoc } from "../db/catalog-store.js";
import { VISIT_QUOTE } from "../site.js";
import { appointmentView, filterAppointments, termsOf, type AppointmentFilter, type AppointmentView, type EstimateView, type PriceGuideLine, type VisitQuote } from "./appointment-views.js";
import { notFound, refused, type CareWorld, type PatientDirectory } from "./world.js";

export type EstimateInput = { clinicianId: string; date: string; time: string; appointmentType: CareAppointmentTypeId; visitType: CareVisitType; patientId?: string | undefined; joiningFrom?: string | undefined };
export type CancelOptions = { acceptFee: boolean; payment: ChargeWith | null };

/** Appointments as every door reaches them. Every method takes the account signed in, and touches that account's alone. */
export interface CareAppointments {
  /** The cost of one visit, fixed for fifteen minutes: the quote `book` takes. Refused when the visit could not be booked. */
  estimate(ws: string, email: string, input: EstimateInput): Promise<EstimateView>;
  /** Books the visit an estimate was for. A video visit is charged now, to `payment`; an in-person one is paid at the clinic. */
  book(ws: string, email: string, quoteId: string, payment: ChargeWith | null): Promise<AppointmentView>;
  list(ws: string, email: string, filter: AppointmentFilter): Promise<AppointmentView[]>;
  get(ws: string, email: string, id: string): Promise<AppointmentView | null>;
  reschedule(ws: string, email: string, id: string, to: { date: string; time: string }): Promise<AppointmentView>;
  cancel(ws: string, email: string, id: string, options: CancelOptions): Promise<AppointmentView>;
  /** An estimate shown again without using it up: what the payment step reads. The same refusals as booking gives a quote that is gone. */
  peekEstimate(ws: string, email: string, quoteId: string): Promise<EstimateView>;
  /** What each appointment type a clinician offers would cost this account (nobody: the self-pay prices), before any slot is chosen. Fixes nothing. */
  priceGuide(ws: string, email: string | null, clinicianId: string): Promise<PriceGuideLine[]>;
}

/** What a visit is, once its parts are found: the same for an estimate, a booking and a move. */
type Visit = { site: SiteDoc; clinician: CareClinician; type: CareAppointmentType; patient: careRules.CarePatientRef; context: careRules.BookingContext };

export class AppointmentsService implements CareAppointments {
  constructor(
    private readonly world: CareWorld,
    private readonly directory: PatientDirectory,
    private readonly quotes: Quotes,
    private readonly payments: Payments,
    /** The saved methods as they are listed: the first is the card on file. */
    private readonly methods: Pick<PaymentsRepo, "listMethods">,
  ) {}

  private async plan(ws: string, email: string): Promise<CarePlan | null> {
    const planId = (await this.world.accounts.coverage(ws, email))?.planId ?? null;
    return planId ? ((await this.world.catalog.plans(ws)).find((p) => p.id === planId) ?? null) : null;
  }

  /** The visit asked for, with everything the booking rule reads about it as the workspace stands now. */
  private async visit(ws: string, email: string, v: Omit<VisitQuote, "cost">, replacing?: CareAppointment): Promise<Visit> {
    const site = await this.world.site(ws);
    const clinician = await this.world.clinician(ws, site, v.clinicianId);
    if (!clinician) throw notFound(`clinician ${v.clinicianId}`);
    const type = site.appointmentTypes.find((t) => t.id === v.appointmentType);
    if (!type) throw notFound(`appointment type ${v.appointmentType}`);
    const patient = await this.directory.patient(ws, email, v.patientId);
    const [all, referrals, occupied] = [await this.world.accounts.appointments(ws, email), await this.world.accounts.referrals(ws, email), await this.world.occupied(ws, site, [clinician.id], replacing?.id)];
    const context: careRules.BookingContext = {
      clock: site.clock,
      policy: site.policy,
      region: site.region,
      clinician,
      type,
      visitType: v.visitType,
      date: v.date,
      time: v.time,
      patient,
      joiningFrom: v.joiningFrom,
      occupied: occupied(clinician.id, v.date),
      patientAppointments: all.filter((a) => a.patientId === patient.id),
      referrals: referrals.filter((r) => r.patientId === patient.id),
      ...(replacing ? { replacing } : {}),
    };
    return { site, clinician, type, patient, context };
  }

  private async views(ws: string, site: SiteDoc, rows: readonly CareAppointment[]): Promise<AppointmentView[]> {
    const [clinicians, clinics] = [await this.world.catalog.clinicians(ws), await this.world.catalog.clinics(ws)];
    const [byClinician, byClinic] = [new Map(clinicians.map((c) => [c.id, c])), new Map(clinics.map((c) => [c.id, c]))];
    return rows.map((a) => appointmentView(site, a, byClinician, byClinic));
  }

  /** One of the account's own appointments. Another account's is no appointment of theirs. */
  private async own(ws: string, email: string, id: string): Promise<CareAppointment> {
    const found = await this.world.accounts.appointment(ws, id);
    if (!found || found.accountEmail !== email) throw notFound(`appointment ${id}`);
    return found;
  }

  /** A slot that goes to someone else as it is committed: a declared fault, which happens once and stays happened. */
  private async slotFault(ws: string, v: Visit): Promise<void> {
    const request = { clinicianId: v.clinician.id, date: v.context.date, time: v.context.time, minutes: v.type.minutes, step: v.site.policy.slotMinutes };
    for (const fault of careRules.faultsMeeting(v.site.faults, "commit-slot", request)) {
      if (await this.world.strikes(ws, fault)) throw new DomainError("SLOT_TAKEN", `${v.context.time} on ${v.context.date} with ${v.clinician.name} has just been taken: choose another time`, 409);
    }
  }

  async estimate(ws: string, email: string, input: EstimateInput): Promise<EstimateView> {
    const asked = { clinicianId: input.clinicianId, date: input.date, time: input.time, appointmentType: input.appointmentType, visitType: input.visitType, patientId: input.patientId ?? null, joiningFrom: input.joiningFrom?.trim() || null };
    const v = await this.visit(ws, email, asked);
    const problem = careRules.bookingProblem(v.context);
    if (problem) throw refused(problem);
    const plan = await this.plan(ws, email);
    const priced = careRules.visitCost({ clinician: v.clinician, type: v.type, visitType: input.visitType, plan, selfPay: v.site.selfPay, policy: v.site.policy });
    const { items: _items, dueNow: _dueNow, ...cost } = priced;
    const quote = await this.quotes.create<VisitQuote>({ ws, email, kind: VISIT_QUOTE, payload: { ...asked, cost }, total: cost.total });
    return this.estimateView(ws, quote, v, asked, plan, priced);
  }

  /** An estimate as every door answers it, from its quote and the visit it prices. */
  private async estimateView(ws: string, quote: { id: string; expiresAt: string }, v: Visit, asked: Omit<VisitQuote, "cost">, plan: CarePlan | null, cost: careRules.CareCostBreakdown): Promise<EstimateView> {
    const slot = careRules.slotAt(v.clinician, asked.date, asked.time, v.type.minutes, v.site.policy.slotMinutes, asked.visitType);
    const clinic = slot?.clinicId ? ((await this.world.catalog.clinics(ws)).find((c) => c.id === slot.clinicId) ?? null) : null;
    return {
      quoteId: quote.id,
      expiresAt: quote.expiresAt,
      clinician: { id: v.clinician.id, name: v.clinician.name, specialty: v.clinician.specialty },
      patient: { id: v.patient.id, name: v.patient.name },
      appointmentType: v.type.id,
      visitType: asked.visitType,
      date: asked.date,
      time: asked.time,
      endTime: careRules.addMinutes(asked.time, v.type.minutes),
      clinic: clinic ? { id: clinic.id, name: clinic.name } : null,
      joiningFrom: asked.joiningFrom,
      coverage: cost.coverage,
      plan: plan ? { id: plan.id, name: plan.name } : null,
      items: cost.items,
      total: cost.total,
      dueNow: cost.dueNow,
      dueAtVisit: cost.dueAtVisit,
      terms: termsOf(v.site, asked.date, asked.time),
    };
  }

  async peekEstimate(ws: string, email: string, quoteId: string): Promise<EstimateView> {
    const quote = await this.quotes.peek<VisitQuote>(ws, email, quoteId, VISIT_QUOTE);
    const { cost: _cost, ...asked } = quote.payload;
    const v = await this.visit(ws, email, asked);
    const plan = await this.plan(ws, email);
    // The lines as they are worked out now: the commit refuses (PRICE_CHANGED) if they no longer come to the quote's total.
    return this.estimateView(ws, quote, v, asked, plan, careRules.visitCost({ clinician: v.clinician, type: v.type, visitType: asked.visitType, plan, selfPay: v.site.selfPay, policy: v.site.policy }));
  }

  async priceGuide(ws: string, email: string | null, clinicianId: string): Promise<PriceGuideLine[]> {
    const site = await this.world.site(ws);
    const clinician = await this.world.clinician(ws, site, clinicianId);
    if (!clinician) throw notFound(`clinician ${clinicianId}`);
    const plan = email ? await this.plan(ws, email) : null;
    return site.appointmentTypes
      .filter((t) => t.specialties === "all" || t.specialties.includes(clinician.specialty))
      .flatMap((type) =>
        type.visitTypes
          .filter((visitType) => clinician.visitTypes.includes(visitType))
          .map((visitType): PriceGuideLine => {
            const { items, coverage, total, dueNow, dueAtVisit } = careRules.visitCost({ clinician, type, visitType, plan, selfPay: site.selfPay, policy: site.policy });
            return { appointmentType: type.id, name: type.name, minutes: type.minutes, visitType, coverage, plan: plan ? { id: plan.id, name: plan.name } : null, items, total, dueNow, dueAtVisit };
          }),
      );
  }

  async book(ws: string, email: string, quoteId: string, payment: ChargeWith | null): Promise<AppointmentView> {
    const quote = await this.quotes.consume<VisitQuote>(ws, email, quoteId, VISIT_QUOTE);
    const { cost, ...asked } = quote.payload;
    // The account first, then the day: every write takes its locks in this order.
    await this.world.accounts.lock(ws, `account ${email}`);
    await this.world.accounts.lock(ws, `day ${asked.clinicianId} ${asked.date}`);
    const v = await this.visit(ws, email, asked);
    // The estimate fixed the price, not the diary: whether it can still be booked is asked again, now.
    const problem = careRules.bookingProblem(v.context);
    if (problem) throw refused(problem);
    await this.slotFault(ws, v);
    await this.priceStillStands(ws, email, v, cost);

    let chargeId: string | null = null;
    if (cost.paidAtBooking > 0) {
      if (!payment) throw new DomainError("PAYMENT_REQUIRED", `a video visit is paid for when it is booked: $${cost.paidAtBooking.toFixed(2)} is due now`, 402);
      chargeId = (await this.payments.charge({ ws, email, method: payment, amount: cost.paidAtBooking, memo: `${v.type.name} with ${v.clinician.name}, ${asked.date}` })).id;
    }
    const slot = careRules.slotAt(v.clinician, asked.date, asked.time, v.type.minutes, v.site.policy.slotMinutes, asked.visitType);
    const appointment: CareAppointment = {
      id: `apt_${String(await this.world.accounts.nextNumber(ws, "appointment")).padStart(4, "0")}`,
      accountEmail: email,
      patientId: v.patient.id,
      patientName: v.patient.name,
      clinicianId: v.clinician.id,
      clinicId: slot?.clinicId ?? null,
      specialty: v.clinician.specialty,
      appointmentType: v.type.id,
      visitType: asked.visitType,
      date: asked.date,
      time: asked.time,
      minutes: v.type.minutes,
      status: "booked",
      cost,
      chargeId,
      fee: null,
      refunded: 0,
      joiningFrom: asked.visitType === "video" ? asked.joiningFrom : null,
      // The scenario's now: the site keeps the scenario's clock, never the wall's.
      bookedAt: v.site.clock.now,
    };
    await this.world.accounts.insertAppointment(ws, appointment);
    return (await this.views(ws, v.site, [appointment]))[0] as AppointmentView;
  }

  /**
   * The estimate's price is the price only while what it was worked out from still holds. A declared fault takes the
   * clinician out of the plan's network as the visit is committed; after that, and for any estimate made before it,
   * the visit is no longer at the copay, and the commit is refused until a new estimate is asked for.
   */
  private async priceStillStands(ws: string, email: string, v: Visit, quoted: VisitQuote["cost"]): Promise<void> {
    const plan = await this.plan(ws, email);
    const priceWith = (clinician: CareClinician) => careRules.visitCost({ clinician, type: v.type, visitType: v.context.visitType, plan, selfPay: v.site.selfPay, policy: v.site.policy });
    const changed = (now: careRules.CareCostBreakdown) => new DomainError("PRICE_CHANGED", `${v.clinician.name} is no longer in ${plan?.name ?? "the plan"}'s network: this visit is now $${now.total.toFixed(2)}, not $${quoted.total.toFixed(2)}. Ask for a new estimate`, 409);
    if (quoted.coverage === "in-network") {
      for (const fault of careRules.faultsMeeting(v.site.faults, "commit-price", { clinicianId: v.clinician.id, planId: quoted.planId })) {
        if (await this.world.strikes(ws, fault)) throw changed(priceWith(careRules.clinicianAfterFaults(v.clinician, v.site.faults, new Set([fault.key]))));
      }
    }
    const now = priceWith(v.clinician);
    if (now.coverage !== quoted.coverage || now.total !== quoted.total) throw changed(now);
  }

  async list(ws: string, email: string, filter: AppointmentFilter): Promise<AppointmentView[]> {
    const site = await this.world.site(ws);
    return this.views(ws, site, filterAppointments(site, await this.world.accounts.appointments(ws, email), filter));
  }

  async get(ws: string, email: string, id: string): Promise<AppointmentView | null> {
    const found = await this.world.accounts.appointment(ws, id);
    if (!found || found.accountEmail !== email) return null;
    return (await this.views(ws, await this.world.site(ws), [found]))[0] ?? null;
  }

  async reschedule(ws: string, email: string, id: string, to: { date: string; time: string }): Promise<AppointmentView> {
    await this.world.accounts.lock(ws, `account ${email}`);
    const held = await this.own(ws, email, id);
    for (const date of [...new Set([held.date, to.date])].sort()) await this.world.accounts.lock(ws, `day ${held.clinicianId} ${date}`);
    const asked = { clinicianId: held.clinicianId, date: to.date, time: to.time, appointmentType: held.appointmentType, visitType: held.visitType, patientId: held.patientId, joiningFrom: held.joiningFrom };
    const v = await this.visit(ws, email, asked, held);
    const problem = careRules.rescheduleProblem({ ...v.context, replacing: held });
    if (problem) throw refused(problem);
    await this.slotFault(ws, v);
    const slot = careRules.slotAt(v.clinician, to.date, to.time, v.type.minutes, v.site.policy.slotMinutes, held.visitType);
    await this.world.accounts.moveAppointment(ws, id, { date: to.date, time: to.time, clinicId: slot?.clinicId ?? null });
    return (await this.views(ws, v.site, [{ ...held, date: to.date, time: to.time, clinicId: slot?.clinicId ?? null }]))[0] as AppointmentView;
  }

  async cancel(ws: string, email: string, id: string, options: CancelOptions): Promise<AppointmentView> {
    await this.world.accounts.lock(ws, `account ${email}`);
    const held = await this.own(ws, email, id);
    const site = await this.world.site(ws);
    const problem = careRules.cancelProblem(held, options.acceptFee, site.clock, site.policy);
    if (problem) throw refused(problem);
    const outcome = careRules.cancellationOf(held, site.clock, site.policy);
    if (outcome.refund > 0 && held.chargeId) await this.payments.refund({ ws, chargeId: held.chargeId, amount: outcome.refund });
    let fee: CareAppointment["fee"] = null;
    if (outcome.late) {
      // Kept from what was prepaid, or charged: to the card given, else to the card on file, the first one saved.
      let chargeId: string | null = null;
      if (outcome.charge > 0) {
        const onFile = (await this.methods.listMethods(ws, email))[0];
        const method = options.payment ?? (onFile ? { id: onFile.id } : null);
        if (!method) throw new DomainError("NO_CARD_ON_FILE", `the late cancellation fee of $${outcome.charge.toFixed(2)} needs a card: this account has none saved`, 402);
        chargeId = (await this.payments.charge({ ws, email, method, amount: outcome.charge, memo: `Late cancellation fee, appointment of ${held.date}` })).id;
      }
      fee = { kind: "late-cancellation", amount: outcome.fee, chargeId };
    }
    await this.world.accounts.cancelAppointment(ws, id, { fee, refunded: outcome.refund });
    return (await this.views(ws, site, [{ ...held, status: "cancelled", fee, refunded: outcome.refund }]))[0] as AppointmentView;
  }
}
