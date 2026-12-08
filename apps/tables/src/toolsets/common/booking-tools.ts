import { tablesRules as rules, usd } from "@benchme/scenarios";
import { CHARGE_ERRORS, DomainError, EVERY_PAGE, NO_PAYMENT_METHOD_CODE, SIGN_IN_REQUIRED_CODE, chargeWith, given, paymentMethodFor, priceOf, priceSpecificationShape, writerOf, type ChargeWith, type CommonKitToolsDeps, type ToolHints, type ToolRegistry } from "@benchme/site-kit";
import { z } from "zod";
import { HOLD_ERRORS } from "../../db/deps.js";
import type { HoldRequest, HoldView } from "../../db/tables-repo.js";
import type { ToolContext } from "../../mcp/context.js";
import { DINING_ROOM_SLOT, HELD_SLOT, RESERVATION, RESERVED } from "./examples.js";
import { differenceOf, heldSlotOf, reservationOf, reservedOf } from "./map.js";
import { date, heldSlotShape, numChildren, occasion, partySize, reservedTableShape, seatingType, specialRequests, tableReservationShape, time } from "./shapes.js";
import { readSlotId, type Slot } from "./slot-id.js";

export type TablesCommonDeps = { kit: Pick<CommonKitToolsDeps, "callers" | "payments"> };

const WRITES: ToolHints = { readOnly: false, destructive: false, idempotent: false };
const UNDOES: ToolHints = { readOnly: false, destructive: true, idempotent: false };

const SLOT_ERRORS = ["UNKNOWN_SLOT", "SLOT_MISUSED"] as const;
/** What paying for a held table can be refused with: nothing saved to pay with, the card, or a declared fault. */
const COMMIT_ERRORS = ["PAYMENT_REQUIRED", NO_PAYMENT_METHOD_CODE, ...CHARGE_ERRORS, ...rules.COMMIT_FAULT_ERRORS] as const;

const reservationId = () => z.string().min(1).describe("Reservation id, which is the confirmation number shown to the user.");
const paymentMethodId = (when: string) => z.string().min(1).optional().describe(`A saved method from list_payment_methods, charged ${when}; left out, the default.`);
const misused = (message: string) => new DomainError("SLOT_MISUSED", message, 422);

type Seating = { seatingType?: Slot["area"] | undefined; pairing?: boolean | undefined };
type Move = Seating & { date?: string | undefined; time?: string | undefined; partySize?: number | undefined; numChildren?: number | undefined };
const moves = (a: Move): boolean => [a.date, a.time, a.partySize, a.numChildren, a.seatingType, a.pairing].some((value) => value !== undefined);

/** What the site's rules take for a table: a slot, seated where the call says, else where the slot is, else in the dining room, as the site's own booking form does. */
const tableOf = (slot: Slot, a: Seating): HoldRequest => ({ restaurantId: slot.restaurantId, date: slot.date, time: slot.time, partySize: slot.partySize, children: slot.children, area: a.seatingType ?? slot.area ?? "dining-room", menuId: slot.menuId, pairing: a.pairing ?? false });

/**
 * A reservation's table with what a call changes of it: everything the call leaves out stays as the reservation has
 * it, as the site's own change page asks. A reservation that is not the caller's to read is left for the site's own
 * hold to refuse.
 */
async function changeOf(c: ToolContext, email: string, id: string, a: Move): Promise<HoldRequest> {
  const r = email === "" ? null : await c.tables.getReservation(c.workspaceId, email, id);
  const now = r ?? { restaurantId: "", date: "", time: "", partySize: 0, children: 0, area: "dining-room" as const, menuId: null, pairing: false };
  return { restaurantId: now.restaurantId, date: a.date ?? now.date, time: a.time ?? now.time, partySize: a.partySize ?? now.partySize, children: a.numChildren ?? now.children, area: a.seatingType ?? now.area, menuId: now.menuId, pairing: a.pairing ?? now.pairing, reservationId: id };
}

/**
 * The hold a held slot stands for, as its owner reads it: what it fixed, and so whether booking it takes a payment.
 * Null for nobody's, for one that is not theirs, and for one that lapsed, was booked or was let go: the site's own
 * write then refuses it, in its own words, and the ledger keeps that as it does for the site's own tools.
 */
async function heldOf(c: ToolContext, email: string, holdId: string): Promise<HoldView | null> {
  if (email === "") return null;
  try {
    return await c.tables.getHold(c.workspaceId, email, holdId);
  } catch (err) {
    if (err instanceof DomainError) return null;
    throw err;
  }
}

/**
 * The tools that hold, reserve, change and undo. One consequential call commits: `reserve_table` takes a slot, and
 * `update_reservation` what is to change. Underneath the site still holds the table and then books the hold, or
 * makes the change the hold fixed (`holdTable`, then `bookTable` or `changeReservation`), so the ledger holds what it
 * holds for the site's own tools. What is due is charged to a saved payment method and never to a card handed over.
 *
 * `begin_table_reservation` is not the catalog's, and is named and shaped by its rules: it holds a table for five
 * minutes and says exactly what reserving it takes, or what a change would. The catalog has no tool that fixes a
 * price before the commit, and this site's journeys ask what a table or a change would cost first.
 * `remove_waitlist_entry` is the other: the catalog has nothing for a line, and a diner in one asks to leave it.
 */
export function registerCommonBookingTools(tools: ToolRegistry<ToolContext>, d: TablesCommonDeps): ToolRegistry<ToolContext> {
  /** What to charge with when the hold says something is due: the saved method named, else the account's default. */
  const paymentFor = async (c: ToolContext, hold: HoldView | null, named: string | undefined): Promise<ChargeWith | null> => (hold && hold.dueNow > 0 ? chargeWith(await paymentMethodFor(d.kit, c.workspaceId, named)) : null);

  return tools
    .register({
      name: "begin_table_reservation",
      title: "Hold a table and price it",
      description: "Hold a slot's table for five minutes and get exactly what reserving it takes: the deposit or a set menu's prepayment line by line, with its pairing when asked, and until when cancelling is free. With reservationId instead of slotId: what changing that reservation would charge, refund or keep. Nothing is booked, changed or charged. A new hold lets go of the one before.",
      schemaOrg: { action: null, object: "FoodEstablishmentReservation" },
      nounRationale: "A held table is a FoodEstablishmentReservation in Schema.org's ReservationHold status; begin is the catalog's verb for starting a flow that commits nothing.",
      effect: "quote",
      hints: WRITES,
      consequential: false,
      untrustedContent: false,
      requiresAuth: true,
      errors: [SIGN_IN_REQUIRED_CODE, ...SLOT_ERRORS, "UNKNOWN_RESTAURANT", "UNKNOWN_RESERVATION", ...rules.OFFER_ERRORS, ...rules.CHANGE_ERRORS],
      pages: [EVERY_PAGE],
      input: {
        slotId: z.string().min(1).optional().describe("The table to hold, from search_restaurants or get_restaurant."),
        reservationId: z.string().min(1).optional().describe("Or a reservation to price a change of: give only what changes."),
        date: date().optional(),
        time: time().optional(),
        partySize: partySize().optional(),
        numChildren: numChildren().optional(),
        seatingType: seatingType().optional().describe("Where to sit: the slot's own area, or dining-room, unless said."),
        pairing: z.boolean().optional().describe("A set menu's drinks pairing for every guest."),
      },
      output: heldSlotShape(),
      examples: [
        {
          input: { slotId: DINING_ROOM_SLOT },
          output: { slotId: HELD_SLOT, validUntil: "2027-03-01T09:05:00.000Z", name: "Sorrel Mezze House", startTime: "2027-03-12T19:30", endTime: "2027-03-12T21:00", partySize: 2, numChildren: 0, seatingType: "dining-room", combined: false, dueNow: 40, priceCurrency: "USD", priceBreakdown: [{ name: "Deposit", price: 40 }], depositPerPerson: 20, depositReason: "prime-time", freeCancellationUntil: "2027-03-10T19:30:00Z" },
        },
      ],
      handler: async (a, c) => {
        const email = await writerOf(c.callers);
        if ((a.slotId === undefined) === (a.reservationId === undefined)) throw misused("Give a slotId to hold a table, or a reservationId to price a change of that reservation: one of the two.");
        if (a.reservationId !== undefined) return heldSlotOf(await c.tables.holdTable(c.workspaceId, email, await changeOf(c, email, a.reservationId, a)));
        const read = readSlotId(a.slotId as string);
        if ("holdId" in read) throw misused("That slot is already a hold. Reserve it as it is, or hold the slot it was made from again.");
        if (a.date !== undefined || a.time !== undefined || a.partySize !== undefined || a.numChildren !== undefined) throw misused("A slot fixes its date, its time and its party: search again for another.");
        return heldSlotOf(await c.tables.holdTable(c.workspaceId, email, tableOf(read.slot, a)));
      },
    })
    .register({
      name: "reserve_table",
      title: "Reserve a table",
      description: "Book a table using a slotId from search_restaurants, get_restaurant or begin_table_reservation, in the signed-in user's name. A deposit or a set menu's prepayment is charged to a saved payment method (the default unless paymentMethodId names another). Only call when the user asked to book. Manage it afterwards with list_reservations, update_reservation and cancel_reservation.",
      schemaOrg: { action: "ReserveAction", object: "FoodEstablishmentReservation" },
      nounRationale: "The catalog's naming guide: a table booking is 'table' (reserve_table), typed as FoodEstablishmentReservation.",
      effect: "commit",
      hints: WRITES,
      consequential: true,
      untrustedContent: false,
      requiresAuth: true,
      errors: [SIGN_IN_REQUIRED_CODE, ...SLOT_ERRORS, "SLOT_PARTY_SIZE", "UNKNOWN_RESTAURANT", ...rules.OFFER_ERRORS, ...HOLD_ERRORS, "HOLD_IS_A_CHANGE", ...COMMIT_ERRORS],
      pages: [EVERY_PAGE],
      input: {
        slotId: z.string().min(1),
        partySize: partySize().describe("Must match the size the slot was searched for."),
        seatingType: seatingType().optional().describe("Where to sit: the slot's own area, or dining-room, unless said."),
        pairing: z.boolean().optional().describe("A set menu's drinks pairing for every guest."),
        occasion: occasion().optional(),
        specialRequests: specialRequests().optional().describe("Allergies, high chair, a quiet table."),
        paymentMethodId: paymentMethodId("what is due now"),
      },
      output: reservedTableShape(),
      examples: [{ input: { slotId: DINING_ROOM_SLOT, partySize: 2 }, output: RESERVED }],
      handler: async (a, c) => {
        const email = await writerOf(c.callers);
        const read = readSlotId(a.slotId);
        if ("holdId" in read && (a.seatingType !== undefined || a.pairing !== undefined)) throw misused("A held slot already fixes where the table is and its pairing. Leave them out, or hold the slot again with them.");
        const held = "holdId" in read ? await heldOf(c, email, read.holdId) : null;
        if (("slot" in read ? read.slot.partySize : (held?.partySize ?? a.partySize)) !== a.partySize) throw new DomainError("SLOT_PARTY_SIZE", "partySize is not the party the slot was found for: search again for the party that is coming.", 422);
        // A slot that is not held yet is held now and booked as held: the same two steps, in one call.
        const hold = "slot" in read ? await c.tables.holdTable(c.workspaceId, email, tableOf(read.slot, a)) : held;
        const holdId = "holdId" in read ? read.holdId : (hold as HoldView).holdId;
        return reservedOf(await c.tables.bookTable(c.workspaceId, email, holdId, given({ occasion: a.occasion, note: a.specialRequests }), await paymentFor(c, hold, a.paymentMethodId)));
      },
    })
    .register({
      name: "update_reservation",
      title: "Change reservation",
      description: "Change the date, time, party, seating area or pairing of an existing table reservation (reservationId from list_reservations), or its occasion and special requests: give only what changes. Returns the updated reservation and the price difference charged to a saved payment method or refunded. Only call when the user asked to make the change.",
      schemaOrg: { action: "UpdateAction", object: "FoodEstablishmentReservation" },
      effect: "change",
      hints: WRITES,
      consequential: true,
      untrustedContent: false,
      requiresAuth: true,
      errors: [SIGN_IN_REQUIRED_CODE, ...SLOT_ERRORS, "UNKNOWN_RESTAURANT", "UNKNOWN_RESERVATION", ...rules.OFFER_ERRORS, ...HOLD_ERRORS, "HOLD_NOT_FOR_RESERVATION", ...rules.CHANGE_ERRORS, ...COMMIT_ERRORS],
      pages: [EVERY_PAGE],
      input: {
        reservationId: reservationId(),
        slotId: z.string().min(1).optional().describe("A change held with begin_table_reservation, to make exactly as it was priced."),
        date: date().optional(),
        time: time().optional(),
        partySize: partySize().optional(),
        numChildren: numChildren().optional(),
        seatingType: seatingType().optional(),
        pairing: z.boolean().optional(),
        occasion: occasion().optional(),
        specialRequests: specialRequests().optional(),
        paymentMethodId: paymentMethodId("when the change adds something"),
      },
      output: { reservation: z.object(tableReservationShape()), priceDifference: z.object(priceSpecificationShape()).describe("Positive: charged. Negative: refunded."), kept: z.number().describe("Paid, no longer due, and not given back: a change this late.") },
      examples: [{ input: { reservationId: "TC-700001", time: "20:00" }, output: { reservation: { ...RESERVATION, startTime: "2027-03-12T20:00", endTime: "2027-03-12T21:30" }, priceDifference: { price: 0, priceCurrency: "USD" }, kept: 0 } }],
      handler: async (a, c) => {
        const email = await writerOf(c.callers);
        const details = given({ occasion: a.occasion, note: a.specialRequests });
        if (a.slotId !== undefined && moves(a)) throw misused("A held change already fixes the new table. Leave the date, time, party, area and pairing out, or hold the change again with them.");
        // The occasion and the requests alone move no table, so nothing is held; and nobody's call goes straight to the site's own refusal.
        if (email === "" || (a.slotId === undefined && !moves(a))) return { reservation: reservationOf(await c.tables.changeReservation(c.workspaceId, email, a.reservationId, details, null)), priceDifference: priceOf(0), kept: 0 };
        const read = a.slotId === undefined ? null : readSlotId(a.slotId);
        if (read && "slot" in read) throw misused("update_reservation takes a change held with begin_table_reservation (its slotId), or what is to change.");
        // A change that is not held yet is held now and made as held: the same two steps, in one call.
        const hold = read ? await heldOf(c, email, read.holdId) : await c.tables.holdTable(c.workspaceId, email, await changeOf(c, email, a.reservationId, a));
        const holdId = read ? read.holdId : (hold as HoldView).holdId;
        const changed = await c.tables.changeReservation(c.workspaceId, email, a.reservationId, { holdId, ...details }, await paymentFor(c, hold, a.paymentMethodId));
        return { reservation: reservationOf(changed), priceDifference: differenceOf(hold), kept: hold?.change?.kept ?? 0 };
      },
    })
    .register({
      name: "cancel_reservation",
      title: "Cancel reservation",
      description: "Cancel a table reservation. Returns the new status, what is refunded and what is kept, decided by the restaurant's cancellation window on the day; list_reservations and get_reservation say beforehand what cancelling now would do. A cancelled reservation cannot be restored. Only call when the user asked to cancel.",
      schemaOrg: { action: "CancelAction", object: "Reservation" },
      effect: "undo",
      hints: UNDOES,
      consequential: true,
      untrustedContent: false,
      requiresAuth: true,
      errors: [SIGN_IN_REQUIRED_CODE, "UNKNOWN_RESERVATION", ...rules.STANDING_ERRORS],
      pages: [EVERY_PAGE],
      input: { reservationId: reservationId() },
      output: { reservationId: z.string(), reservationStatus: z.enum(["ReservationCancelled"]), refund: z.object(priceSpecificationShape()), penalty: z.object(priceSpecificationShape()).describe("What was kept.") },
      examples: [{ input: { reservationId: "TC-700001" }, output: { reservationId: "TC-700001", reservationStatus: "ReservationCancelled", refund: { price: 40, priceCurrency: "USD" }, penalty: { price: 0, priceCurrency: "USD" } } }],
      handler: async (a, c) => {
        const email = await writerOf(c.callers);
        // What this cancellation gives back is what the reservation has had back afterwards, less what it had had before.
        const before = email === "" ? null : await c.tables.getReservation(c.workspaceId, email, a.reservationId);
        const after = await c.tables.cancelReservation(c.workspaceId, email, a.reservationId);
        return { reservationId: after.id, reservationStatus: "ReservationCancelled" as const, refund: priceOf(usd(after.refunded - (before?.refunded ?? 0))), penalty: priceOf(after.kept) };
      },
    })
    .register({
      name: "remove_waitlist_entry",
      title: "Leave a waitlist",
      description: "Give up one of the signed-in user's places in line for a full seating time (waitlistEntryId from list_reservations). Joining again later starts at the back of the line. Only call when the user asked to leave it.",
      schemaOrg: { action: "DeleteAction", object: "Reservation" },
      nounRationale: "Schema.org has no type for a place in a line: it is a request for a table that is not a Reservation yet, and 'waitlist' is the word the catalog's own verbs use (join: a meeting, waitlist or group).",
      effect: "undo",
      hints: UNDOES,
      consequential: true,
      untrustedContent: false,
      requiresAuth: true,
      errors: [SIGN_IN_REQUIRED_CODE, "UNKNOWN_WAITLIST_ENTRY", "NOT_WAITING"],
      pages: [EVERY_PAGE],
      input: { waitlistEntryId: z.string().min(1) },
      output: { waitlistEntryId: z.string(), removed: z.boolean(), name: z.string().describe("The restaurant."), startTime: z.string() },
      examples: [{ input: { waitlistEntryId: "WL-1003" }, output: { waitlistEntryId: "WL-1003", removed: true, name: "The Sedge Grill", startTime: "2027-03-05T19:30" } }],
      handler: async (a, c) => {
        const left = await c.tables.leaveWaitlist(c.workspaceId, await writerOf(c.callers), a.waitlistEntryId);
        return { waitlistEntryId: left.id, removed: true, name: left.restaurantName, startTime: `${left.date}T${left.time}` };
      },
    });
}
