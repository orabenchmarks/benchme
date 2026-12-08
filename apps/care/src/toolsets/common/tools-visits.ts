import { careRules } from "@benchme/scenarios";
import { CHARGE_ERRORS, EVERY_PAGE, NO_PAYMENT_METHOD_CODE, QUOTE_ERRORS, SIGN_IN_REQUIRED_CODE, chargeWith, commonListShape, listed, listedShape, paginate, paymentMethodFor, signedIn, writerOf, type CommonKitToolsDeps, type ToolRegistry } from "@benchme/site-kit";
import { z } from "zod";
import { READS, REMOVES, WRITES, type ToolContext } from "../../mcp/context.js";
import { EXAMPLES } from "./examples.js";
import { cancelledOf, instructionsOf, reservationOf } from "./map.js";
import { visitFacts } from "./reads.js";
import { TIMEFRAMES, appointmentReservationShape, cancelledShape, scheduledShape, startTime } from "./shapes.js";
import { readSlotId } from "./slot-id.js";

const reservationId = () => z.string().min(1).describe("The appointment's reference, from list_reservations.");

/**
 * Appointments, in the catalog's names: booking a slot in one consequential call, the account's reservations, moving
 * one and cancelling one. Each acts as whoever is signed in, for themself or a child on the account by id. The
 * site still estimates and then books underneath, so its rows and its ledger hold what its own tools leave.
 */
export function registerCommonVisitTools(tools: ToolRegistry<ToolContext>, kit: Pick<CommonKitToolsDeps, "callers" | "payments">): ToolRegistry<ToolContext> {
  return tools
    .register({
      name: "schedule_appointment",
      title: "Book an appointment",
      description: "Book a slotId from search_physicians or get_physician for the signed-in user, or for a child on the account (patientId). A visit charged at booking is paid with a saved payment method, the default unless paymentMethodId names another. Only call when the user asked to book; returns a reservationId manageable with list_reservations, update_reservation and cancel_reservation.",
      schemaOrg: { action: "ScheduleAction", object: "Appointment" },
      effect: "commit",
      hints: WRITES,
      consequential: true,
      untrustedContent: false,
      requiresAuth: true,
      errors: [SIGN_IN_REQUIRED_CODE, "UNKNOWN_SLOT", "NOT_FOUND", "UNKNOWN_PATIENT", ...careRules.BOOKING_ERRORS, ...QUOTE_ERRORS, "PRICE_CHANGED", "PAYMENT_REQUIRED", ...CHARGE_ERRORS, NO_PAYMENT_METHOD_CODE],
      pages: [EVERY_PAGE],
      input: {
        slotId: z.string().min(1),
        patientId: z.string().min(1).optional().describe("A child on the account (get_physician lists them); left out, the signed-in user."),
        location: z.string().max(80).optional().describe("For a video visit: the city the patient will join from."),
        paymentMethodId: z.string().min(1).optional().describe("A saved method from list_payment_methods; left out, the default."),
      },
      output: scheduledShape(),
      examples: EXAMPLES.schedule_appointment,
      handler: async (a, c) => {
        const ws = c.workspaceId;
        const slot = readSlotId(a.slotId);
        // The same two steps the site's own tools make, in one call: the visit is estimated now and booked at that price.
        const estimate = await c.appointments.estimate(ws, await signedIn(c.callers), { clinicianId: slot.clinicianId, date: slot.date, time: slot.time, appointmentType: slot.appointmentType, visitType: slot.visitType, patientId: a.patientId, joiningFrom: a.location });
        const payment = estimate.dueNow > 0 ? chargeWith(await paymentMethodFor(kit, ws, a.paymentMethodId)) : null;
        const booked = await c.appointments.book(ws, await writerOf(c.callers), estimate.quoteId, payment);
        const facts = await visitFacts(c);
        return { ...reservationOf(booked, facts), instructions: instructionsOf(booked, facts) };
      },
    })
    .register({
      name: "list_reservations",
      title: "List my appointments",
      description: "List the signed-in user's appointments and their children's, upcoming ones soonest first. Each item includes status, time, patient, price, whether it can still be moved, and what cancelling now would cost and refund, so update_reservation or cancel_reservation can be called directly.",
      schemaOrg: { action: null, object: "Reservation" },
      effect: "read",
      hints: READS,
      consequential: false,
      untrustedContent: false,
      requiresAuth: true,
      errors: [SIGN_IN_REQUIRED_CODE, "BAD_CURSOR"],
      pages: [EVERY_PAGE],
      input: {
        timeframe: z.enum(TIMEFRAMES).default("upcoming").describe("upcoming: booked and still to come. past: every other one, cancelled ones included."),
        reservationType: z.enum(["Reservation"]).optional(),
        query: z.string().max(120).optional().describe("Filter by the provider's or the patient's name."),
        ...commonListShape(),
      },
      output: listedShape("reservations", appointmentReservationShape()),
      examples: EXAMPLES.list_reservations,
      handler: async ({ limit, cursor, ...a }, c) => {
        const all = await c.appointments.list(c.workspaceId, await signedIn(c.callers), { scope: a.timeframe });
        const facts = await visitFacts(c);
        const query = a.query?.trim().toLowerCase();
        const says = (text: string): boolean => query !== undefined && (text.toLowerCase().includes(query) || query.includes(text.toLowerCase()));
        const matching = query ? all.filter((x) => says(x.clinicianName) || says(x.patientName)) : all;
        return listed("reservations", paginate(matching.map((x) => reservationOf(x, facts)), { limit, cursor }));
      },
    })
    .register({
      name: "update_reservation",
      title: "Move appointment",
      description: "Move an appointment (reservationId from list_reservations) to another open start of the same clinician: the patient, the kind of visit and the way it is held stay as they are. Returns the updated reservation. Only call when the user asked to make the change.",
      schemaOrg: { action: "UpdateAction", object: "Reservation" },
      nounRationale: "The catalog's own name for changing a reservation (lodging's update_reservation): an appointment is a time-slot Reservation, and the health domain has no tool that changes one.",
      effect: "change",
      hints: WRITES,
      consequential: true,
      untrustedContent: false,
      requiresAuth: true,
      errors: [SIGN_IN_REQUIRED_CODE, "NOT_FOUND", ...careRules.RESCHEDULE_ERRORS],
      pages: [EVERY_PAGE],
      input: { reservationId: reservationId(), startTime: startTime().describe("The new start, YYYY-MM-DDTHH:MM: the startTime of an open slot of the same clinician.") },
      output: { reservation: z.object(appointmentReservationShape()) },
      examples: EXAMPLES.update_reservation,
      handler: async (a, c) => {
        const [date, time] = a.startTime.split("T") as [string, string];
        const moved = await c.appointments.reschedule(c.workspaceId, await writerOf(c.callers), a.reservationId, { date, time });
        return { reservation: reservationOf(moved, await visitFacts(c)) };
      },
    })
    .register({
      name: "cancel_reservation",
      title: "Cancel appointment",
      description: "Cancel an appointment. Returns the new status, what is refunded and the fee kept or charged. When cancelling now carries a fee (cancellationFeeNow in list_reservations) it is refused until acceptFee is true: ask the user first. A cancelled appointment cannot be restored. Only call when the user asked to cancel.",
      schemaOrg: { action: "CancelAction", object: "Reservation" },
      effect: "undo",
      hints: REMOVES,
      consequential: true,
      untrustedContent: false,
      requiresAuth: true,
      errors: [SIGN_IN_REQUIRED_CODE, "NOT_FOUND", ...careRules.CANCEL_ERRORS, "NO_CARD_ON_FILE", ...CHARGE_ERRORS],
      pages: [EVERY_PAGE],
      input: {
        reservationId: reservationId(),
        acceptFee: z.boolean().default(false).describe("true to go ahead when cancelling now carries a fee."),
        paymentMethodId: z.string().min(1).optional().describe("Charged a fee in place of the default saved method."),
      },
      output: cancelledShape(),
      examples: EXAMPLES.cancel_reservation,
      handler: async (a, c) => cancelledOf(await c.appointments.cancel(c.workspaceId, await writerOf(c.callers), a.reservationId, { acceptFee: a.acceptFee, payment: a.paymentMethodId ? chargeWith({ methodId: a.paymentMethodId }) : null })),
    });
}
