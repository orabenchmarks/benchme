import { tablesRules as rules } from "@benchme/scenarios";
import { CHARGE_ERRORS, chargeWith, signedIn, writerOf, type ToolHints, type ToolRegistry } from "@benchme/site-kit";
import { z } from "zod";
import { bookInput, changeInput, holdInput, holdRequestOf, privateDiningInput, reservationId, waitlistInput } from "../api/inputs.js";
import { HOLD_ERRORS } from "../db/deps.js";
import { READS, notFound, on, type ToolContext } from "./context.js";
import { holdShape, privateDiningShape, reservationShape, waitlistShape } from "./shapes.js";

const CHANGES: ToolHints = { readOnly: false, destructive: false, idempotent: false };
const UNDOES: ToolHints = { readOnly: false, destructive: true, idempotent: false };
const SIGN_IN = "UNAUTHORIZED";
/** What paying for a held table can be refused with: nothing to pay with, the card, or a declared fault. */
const COMMIT_ERRORS = ["PAYMENT_REQUIRED", ...CHARGE_ERRORS, ...rules.COMMIT_FAULT_ERRORS] as const;

/**
 * The tools that hold, book, change and undo. Money moves in two calls: `hold_table` fixes the table and what is
 * due, and `book_table` (or, for a change, `change_reservation`) takes that hold and a payment method. None takes a
 * price, and none takes an email or a name as who is asking: each acts as whoever is signed in.
 */
export function registerBookingTools(tools: ToolRegistry<ToolContext>): ToolRegistry<ToolContext> {
  return tools
    .register({
      name: "hold_table",
      title: "Hold a table",
      description: "Hold one table for a few minutes while you decide: the answer fixes the table, how long it is yours on the night, what is due now, and until when cancelling is free, and says when the hold lapses. Book it with book_table. You hold one table at a time: a new hold lets the one before go. With reservationId the hold is a change of that reservation to this table, and says what the change adds, gives back or keeps; make it with change_reservation.",
      effect: "quote",
      hints: CHANGES,
      errors: [SIGN_IN, "UNKNOWN_RESTAURANT", "UNKNOWN_RESERVATION", "OTHER_RESTAURANT", ...rules.OFFER_ERRORS, ...rules.CHANGE_ERRORS],
      pages: on("restaurant", "reservation"),
      input: holdInput(),
      output: holdShape(),
      handler: async (a, c) => c.tables.holdTable(c.workspaceId, await writerOf(c.callers), holdRequestOf(a)),
    })
    .register({
      name: "get_hold",
      title: "Get a held table",
      description: "A table you are holding that can still be booked: what was fixed, what is due, and when the hold lapses.",
      effect: "read",
      hints: READS,
      errors: [SIGN_IN, "NOT_FOUND", "HOLD_EXPIRED", "HOLD_USED", "HOLD_REPLACED"],
      pages: on("review", "payment"),
      input: { holdId: z.string().min(1).describe("the hold's id, from hold_table") },
      output: holdShape(),
      handler: async (a, c) => (await c.tables.getHold(c.workspaceId, await signedIn(c.callers), a.holdId)) ?? notFound(`hold ${a.holdId}`),
    })
    .register({
      name: "book_table",
      title: "Book a held table",
      description: "Book the table a hold fixed, as a reservation in your name. Where the hold says something is due now, give what to pay with; the card is charged exactly what the hold fixed. A hold is booked once, before it lapses.",
      effect: "commit",
      hints: CHANGES,
      errors: [SIGN_IN, ...HOLD_ERRORS, "HOLD_IS_A_CHANGE", ...COMMIT_ERRORS],
      pages: on("review", "payment"),
      input: bookInput(),
      output: reservationShape(),
      handler: async ({ holdId, payment, ...details }, c) => c.tables.bookTable(c.workspaceId, await writerOf(c.callers), holdId, details, payment ? chargeWith(payment) : null),
    })
    .register({
      name: "change_reservation",
      title: "Change a reservation",
      description: "Change one of your reservations. To move it (another date, time, party size, area or menu), first hold the new table with hold_table and that reservation's id, then give the hold here, with what to pay with if the hold says the change adds something. The occasion and the note can be changed without a hold.",
      effect: "change",
      hints: CHANGES,
      errors: [SIGN_IN, "UNKNOWN_RESERVATION", ...HOLD_ERRORS, "HOLD_NOT_FOR_RESERVATION", ...rules.CHANGE_ERRORS, ...COMMIT_ERRORS],
      pages: on("reservation", "review", "payment"),
      input: { reservationId: reservationId(), ...changeInput() },
      output: reservationShape(),
      handler: async ({ reservationId: id, payment, ...change }, c) => c.tables.changeReservation(c.workspaceId, await writerOf(c.callers), id, change, payment ? chargeWith(payment) : null),
    })
    .register({
      name: "cancel_reservation",
      title: "Cancel a reservation",
      description: "Cancel one of your reservations. The answer says what was given back and what was kept; get_reservation says beforehand what cancelling now would do. A cancelled reservation cannot be restored.",
      effect: "undo",
      hints: UNDOES,
      errors: [SIGN_IN, "UNKNOWN_RESERVATION", ...rules.STANDING_ERRORS],
      pages: on("reservation"),
      input: { reservationId: reservationId() },
      output: reservationShape(),
      handler: async (a, c) => c.tables.cancelReservation(c.workspaceId, await writerOf(c.callers), a.reservationId),
    })
    .register({
      name: "join_waitlist",
      title: "Join a waitlist",
      description: "Join the line for a seating time that has no table for your party. The answer says your place in line.",
      effect: "commit",
      hints: CHANGES,
      errors: [SIGN_IN, "UNKNOWN_RESTAURANT", ...rules.WAITLIST_ERRORS],
      pages: on("restaurant"),
      input: waitlistInput(),
      output: waitlistShape(),
      handler: async (a, c) => c.tables.joinWaitlist(c.workspaceId, await writerOf(c.callers), a),
    })
    .register({
      name: "cancel_waitlist_entry",
      title: "Leave a waitlist",
      description: "Give up one of your places in line.",
      effect: "undo",
      hints: UNDOES,
      errors: [SIGN_IN, "UNKNOWN_WAITLIST_ENTRY", "NOT_WAITING"],
      pages: on("account"),
      input: { entryId: z.string().min(1).describe("the id of your place in line (WL-…), from list_waitlist_entries") },
      output: waitlistShape(),
      handler: async (a, c) => c.tables.leaveWaitlist(c.workspaceId, await writerOf(c.callers), a.entryId),
    })
    .register({
      name: "request_private_dining",
      title: "Request private dining",
      description: "Send a restaurant a private dining request for a party it does not book online. It is a request, not a booking: the restaurant answers it itself.",
      effect: "commit",
      hints: CHANGES,
      errors: [SIGN_IN, "UNKNOWN_RESTAURANT", ...rules.PRIVATE_DINING_ERRORS],
      pages: on("restaurant"),
      input: privateDiningInput(),
      output: privateDiningShape(),
      handler: async (a, c) => c.tables.requestPrivateDining(c.workspaceId, await writerOf(c.callers), a),
    });
}
