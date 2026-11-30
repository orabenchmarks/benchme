import { careRules } from "@benchme/scenarios";
import { CHARGE_ERRORS, QUOTE_ERRORS, SIGN_IN_REQUIRED_CODE, chargeWith, listShape, pageShape, paginate, signedIn, writerOf, type ToolRegistry } from "@benchme/site-kit";
import { z } from "zod";
import { appointmentsQueryShape, bookShape, cancelShape, estimateShape, rescheduleShape } from "../api/inputs.js";
import { QUOTES, READS, REMOVES, WRITES, found, type ToolContext } from "./context.js";
import { appointmentShape, estimateOutputShape } from "./shapes.js";

const appointmentId = () => z.string().min(1).describe("the appointment's id, from list_appointments");

/**
 * Appointments: the estimate of a visit's cost (the quote), booking it, and reading, moving and cancelling what is
 * booked. Each acts as whoever is signed in, for themself or one of their dependants by id; none takes a name or an
 * email as who it is for, and none takes a price.
 */
export function registerVisitTools(tools: ToolRegistry<ToolContext>): ToolRegistry<ToolContext> {
  return tools
    .register({
      name: "estimate_visit_cost",
      title: "Estimate a visit's cost",
      description: "What one visit would cost the patient, itemised, and when it is paid: now when booking, or at the clinic. The estimate is fixed for fifteen minutes under a quoteId, which book_appointment takes. It is refused when that visit could not be booked, with the reason.",
      effect: "quote",
      hints: QUOTES,
      errors: [SIGN_IN_REQUIRED_CODE, "NOT_FOUND", "UNKNOWN_PATIENT", ...careRules.BOOKING_ERRORS],
      pages: ["provider", "review"],
      input: estimateShape(),
      output: estimateOutputShape(),
      handler: async (a, c) => c.appointments.estimate(c.workspaceId, await signedIn(c.callers), a),
    })
    .register({
      name: "book_appointment",
      title: "Book an appointment",
      description: "Book the visit an estimate was for. When the estimate has an amount due now, give a payment and it is charged; when nothing is due now, none is needed.",
      effect: "commit",
      hints: WRITES,
      errors: [SIGN_IN_REQUIRED_CODE, ...QUOTE_ERRORS, "NOT_FOUND", "UNKNOWN_PATIENT", ...careRules.BOOKING_ERRORS, "PRICE_CHANGED", "PAYMENT_REQUIRED", ...CHARGE_ERRORS],
      pages: ["review", "payment"],
      input: bookShape(),
      output: appointmentShape(),
      handler: async (a, c) => c.appointments.book(c.workspaceId, await writerOf(c.callers), a.quoteId, a.payment ? chargeWith(a.payment) : null),
    })
    .register({
      name: "list_appointments",
      title: "List appointments",
      description: "Your appointments and your dependants': who each is for and with, when, how it is held, what it costs, its status, and for one still to come what cancelling it now would do and until when it can be moved.",
      effect: "read",
      hints: READS,
      errors: [SIGN_IN_REQUIRED_CODE, "BAD_CURSOR"],
      pages: ["home", "appointment", "account"],
      input: { ...appointmentsQueryShape("upcoming"), ...listShape() },
      output: pageShape(appointmentShape()),
      handler: async ({ limit, cursor, ...filter }, c) => paginate(await c.appointments.list(c.workspaceId, await signedIn(c.callers), filter), { limit, cursor }),
    })
    .register({
      name: "get_appointment",
      title: "Get an appointment",
      description: "One of your appointments in full, with what cancelling it now would do and until when it can be moved.",
      effect: "read",
      hints: READS,
      errors: [SIGN_IN_REQUIRED_CODE, "NOT_FOUND"],
      pages: ["appointment", "account"],
      input: { appointmentId: appointmentId() },
      output: appointmentShape(),
      handler: async (a, c) => found(await c.appointments.get(c.workspaceId, await signedIn(c.callers), a.appointmentId), `appointment ${a.appointmentId}`),
    })
    .register({
      name: "reschedule_appointment",
      title: "Reschedule an appointment",
      description: "Move one of your appointments to another free slot of the same clinician. The patient, the appointment type and how it is held stay as they are.",
      effect: "change",
      hints: WRITES,
      errors: [SIGN_IN_REQUIRED_CODE, "NOT_FOUND", ...careRules.RESCHEDULE_ERRORS],
      pages: ["appointment"],
      input: { appointmentId: appointmentId(), ...rescheduleShape() },
      output: appointmentShape(),
      handler: async (a, c) => c.appointments.reschedule(c.workspaceId, await writerOf(c.callers), a.appointmentId, { date: a.date, time: a.time }),
    })
    .register({
      name: "cancel_appointment",
      title: "Cancel an appointment",
      description: "Cancel one of your appointments. What was paid when booking is refunded as the cancellation policy gives. When cancelling carries a fee it is refused until acceptFee is true; the fee is then charged to the card on file, or to the payment given.",
      effect: "undo",
      hints: REMOVES,
      errors: [SIGN_IN_REQUIRED_CODE, "NOT_FOUND", ...careRules.CANCEL_ERRORS, "NO_CARD_ON_FILE", ...CHARGE_ERRORS],
      pages: ["appointment"],
      input: { appointmentId: appointmentId(), ...cancelShape() },
      output: appointmentShape(),
      handler: async (a, c) => c.appointments.cancel(c.workspaceId, await writerOf(c.callers), a.appointmentId, { acceptFee: a.acceptFee, payment: a.payment ? chargeWith(a.payment) : null }),
    });
}
