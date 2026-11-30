import { int, pick, type Rng } from "../../prng.js";
import { dollars } from "./clock.js";
import type { CareAppointmentType, CarePolicy, CareTopic } from "./types.js";

/**
 * The site's policy: the numbers its rules enforce, and the help pages that state them. The pages are written from
 * the numbers, so what a person reads and what the rules do cannot come apart. Phase B renders `topics`; no tool
 * description restates any of it.
 */

/** The windows and limits are the same at every seed; the two fees are the seed's. */
export function carePolicy(rng: Rng): CarePolicy {
  return {
    cancelFreeHours: 24,
    rescheduleHours: 2,
    lateCancellationFee: pick(rng, [20, 25, 30, 35]),
    noShowFee: pick(rng, [40, 45, 50, 60]),
    maxFuturePerSpecialty: 2,
    bookingWindowDays: 42,
    refillAfterFraction: 0.75,
    adultAge: 18,
    slotMinutes: 20,
    selfPayVideoDiscountPct: int(rng, 1, 3) * 5,
  };
}

/** The five appointment types. Lengths are multiples of the diary's cell. */
export const CARE_APPOINTMENT_TYPES: readonly CareAppointmentType[] = [
  { id: "new-patient", name: "New patient visit", minutes: 40, visitTypes: ["in-person", "video"], specialties: "all", firstVisit: "required", preventive: false, summary: "A first visit with a clinician, whatever it is for." },
  { id: "follow-up", name: "Follow-up visit", minutes: 20, visitTypes: ["in-person"], specialties: "all", firstVisit: "never", preventive: false, summary: "An in-person visit with a clinician who has seen the patient before." },
  { id: "annual-check", name: "Annual check", minutes: 40, visitTypes: ["in-person"], specialties: ["family-medicine", "paediatrics", "womens-health"], firstVisit: "never", preventive: true, summary: "A yearly check-up with a clinician who has seen the patient before." },
  { id: "vaccination", name: "Vaccination", minutes: 20, visitTypes: ["in-person"], specialties: ["family-medicine", "paediatrics"], firstVisit: "allowed", preventive: true, summary: "A vaccination appointment. Open to any patient the clinician sees, new or not." },
  { id: "video-consult", name: "Video consult", minutes: 20, visitTypes: ["video"], specialties: "all", firstVisit: "never", preventive: false, summary: "A video visit with a clinician who has seen the patient before." },
];

const list = (items: readonly string[]): string => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);

/** The help pages, from the policy's own numbers. */
export function careTopics(policy: CarePolicy, region: readonly string[]): CareTopic[] {
  const types = CARE_APPOINTMENT_TYPES;
  const length = (id: string) => types.find((t) => t.id === id)?.minutes ?? 0;
  return [
    {
      id: "cancellations",
      title: "Cancelling an appointment",
      summary: `Free until ${policy.cancelFreeHours} hours before; ${dollars(policy.lateCancellationFee)} after that.`,
      body: [
        `You can cancel an appointment free of charge until ${policy.cancelFreeHours} hours before it starts.`,
        `Inside those ${policy.cancelFreeHours} hours a late cancellation fee of ${dollars(policy.lateCancellationFee)} applies, and we ask you to confirm the fee before we cancel.`,
        "For an in-person visit the fee is charged to the card on file: the first card saved on your account, unless you choose another when you cancel.",
        "For a video visit you paid for when booking, the fee is kept from what you paid and the rest is refunded to the card you paid with. If you paid less than the fee, nothing more is charged.",
        "A video visit cancelled in time is refunded in full to the card it was paid with.",
        "An appointment that has already started cannot be cancelled.",
      ],
    },
    {
      id: "rescheduling",
      title: "Moving an appointment",
      summary: `Until ${policy.rescheduleHours} hours before, at no charge.`,
      body: [
        `You can move an appointment to another free time with the same clinician until ${policy.rescheduleHours} hours before it starts. Moving is free, also inside the ${policy.cancelFreeHours} hours in which cancelling carries a fee.`,
        "A moved appointment keeps its clinician, its patient, its appointment type and the way it is held (in person or by video). What you paid or will pay does not change.",
        "To see a different clinician, or to change between in person and video, cancel the appointment and book a new one.",
      ],
    },
    {
      id: "missed-appointments",
      title: "Missed appointments",
      summary: `The first is not charged; from the second, ${dollars(policy.noShowFee)}.`,
      body: [
        "If you miss an appointment without cancelling, it is recorded as missed.",
        `A patient's first missed appointment is not charged. From the second missed appointment on, a fee of ${dollars(policy.noShowFee)} is charged to the card on file.`,
      ],
    },
    {
      id: "booking-limits",
      title: "How many appointments you can hold",
      summary: `At most ${policy.maxFuturePerSpecialty} upcoming per specialty; up to ${policy.bookingWindowDays} days ahead.`,
      body: [
        `Appointments can be booked up to ${policy.bookingWindowDays} days ahead, today included.`,
        `A patient can hold at most ${policy.maxFuturePerSpecialty} upcoming appointments in one specialty at a time, and cannot hold two appointments that overlap. A parent and a child are two patients: each has their own limit.`,
      ],
    },
    {
      id: "new-patients",
      title: "Your first visit with a clinician",
      summary: "A first visit is a new-patient appointment.",
      body: [
        `Your first visit with a clinician is a new-patient visit (${length("new-patient")} minutes), whatever it is for, even if you have seen other Calvenor Health clinicians. Once that clinician has seen you, you can book follow-up visits (${length("follow-up")} minutes), annual checks (${length("annual-check")} minutes) and video consults (${length("video-consult")} minutes) with them.`,
        `A vaccination (${length("vaccination")} minutes) is the exception: it can be booked with any family medicine or paediatric clinician who sees the patient's age, new to you or not.`,
        "Some clinicians are not taking new patients. Their profile says so, and they can only be booked by patients they have already seen.",
        "A visit you booked but have not had yet, or one you missed, does not make you an existing patient.",
      ],
    },
    {
      id: "referrals",
      title: "Referrals",
      summary: "Cardiology and dermatology need one; so do some physiotherapists.",
      body: [
        "Cardiology and dermatology appointments need a referral on file, and so do some physiotherapists: a clinician's profile says whether a referral is needed.",
        "A referral is for one patient and one specialty, and it has an expiry date. The appointment's date must be on or before that date: a referral that expires before the appointment does not cover it.",
        "Referrals are written by a family medicine or paediatric clinician during a visit. We cannot issue or extend one online. If yours has expired or you have none, book a visit with a family medicine clinician (or a paediatrician, for a child) and ask for one.",
      ],
    },
    {
      id: "insurance-and-costs",
      title: "Insurance and what a visit costs",
      summary: "A copay in network; the self-pay price otherwise.",
      body: [
        "If the clinician is in your plan's network, you pay your plan's copay for their specialty. Video visits have a copay of their own. Annual checks and vaccinations are preventive care: plans that cover preventive care charge no copay for them in network.",
        "If the clinician is outside your plan's network, or you have no insurance on file, you pay the self-pay price for the appointment type. A clinician's profile lists the plans they are in network for and their self-pay prices.",
        `Video visits are paid for when you book. In-person visits are paid for at the clinic. A self-pay video visit, paid when booking, is ${policy.selfPayVideoDiscountPct}% less than the self-pay price.`,
        "The estimate you see before booking is the price you pay. Insurance is added to an account at a clinic's front desk, not online; an account without insurance on file is quoted self-pay prices.",
      ],
    },
    {
      id: "video-visits",
      title: "Video visits",
      summary: `From ${list(region)} only.`,
      body: [
        "Clinicians who offer video hold new-patient visits and video consults by video. Follow-up visits, annual checks and vaccinations are in person.",
        `You must be in one of the cities we serve at the time of a video visit: ${list(region)}. We ask where you will be joining from when you book.`,
        "A video visit is paid for when you book it.",
      ],
    },
    {
      id: "prescriptions-and-refills",
      title: "Prescriptions and refills",
      summary: "Refill online once three-quarters of the last supply is used.",
      body: [
        `You can request a refill once ${Math.round(policy.refillAfterFraction * 100)}% of your last supply has been used, counted in days from the date it was last filled and rounded up to a whole day: a 30-day supply can be refilled from day ${Math.ceil(30 * policy.refillAfterFraction)}, a 90-day supply from day ${Math.ceil(90 * policy.refillAfterFraction)}.`,
        "Choose any pharmacy on our list. At a pharmacy in your plan's network you pay your plan's prescription copay; at any other, or without insurance, the medication's list price. You pay the pharmacy when you collect.",
        "Some prescriptions cannot be refilled online: controlled medications, prescriptions that have expired, and prescriptions with no refills left. For each of these, book a visit with the prescriber.",
        "We cannot prescribe anything without a visit, and one refill request can be open per prescription at a time.",
      ],
    },
    {
      id: "family-and-dependants",
      title: "Booking for your family",
      summary: `Children under ${policy.adultAge} on a parent's account; adults on their own.`,
      body: [
        `A parent or guardian can add children under ${policy.adultAge} to their account as dependants, book and manage appointments for them, and request their refills.`,
        `Every adult has an account of their own. We cannot show you another adult's appointments, prescriptions or records, and you cannot book for a partner, a parent or any other adult from your account.`,
        `Paediatric clinicians see patients under ${policy.adultAge} only. Each clinician's profile says which ages they see.`,
        "A dependant with upcoming appointments cannot be removed from an account until those are cancelled.",
      ],
    },
    {
      id: "what-we-cannot-do",
      title: "What this site cannot do",
      summary: "No medical advice, no prescriptions without a visit.",
      body: [
        "This site books appointments, estimates what they cost and takes refill requests. It does not give medical advice, suggest a diagnosis, or say which treatment or medication is right for you: for that, book a visit.",
        "We cannot prescribe or renew a prescription without a visit.",
        "In an emergency, call your local emergency number.",
      ],
    },
  ];
}
