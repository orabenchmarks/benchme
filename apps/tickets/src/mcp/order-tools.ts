import { CHARGE_ERRORS, DomainError, SIGN_IN_REQUIRED_CODE, chargeWith, pageShape, paginate, paymentShape, signedIn, writerOf, type ToolHints, type ToolRegistry } from "@benchme/site-kit";
import { z } from "zod";
import { holdShape, orderListShape } from "../api/inputs.js";
import { FAULT_ERRORS } from "../services/fault-desk.js";
import { EXCHANGE_RULE_ERRORS, HOLD_RULE_ERRORS, HOLD_USE_ERRORS, REFUND_RULE_ERRORS } from "../services/refusals.js";
import { holdOutputShape, membershipShape, orderShape } from "./shapes.js";
import type { ToolContext } from "./tools.js";

const READS: ToolHints = { readOnly: true, destructive: false, idempotent: true };
/** Every code once, in the order first given: a tool's `errors` is a list a reader scans. */
const codes = (...lists: readonly (readonly string[])[]): string[] => [...new Set(lists.flat())];
const found = <T>(value: T | null, what: string): T => {
  if (value === null) throw new DomainError("NOT_FOUND", `no ${what}`, 404);
  return value;
};

/**
 * The tools of the box office: hold, buy, the account's orders, exchange, refund, and membership. Each acts as
 * whoever is signed in; none takes an email or an id as proof of who is asking, and none takes a price. A hold is
 * the quote: it fixes the places and what they cost, and buying or exchanging takes the hold's id.
 */
export function registerOrderTools(tools: ToolRegistry<ToolContext>): ToolRegistry<ToolContext> {
  return tools
    .register({
      name: "hold_seats",
      title: "Hold seats",
      description: "Hold places at a showtime for a short while and fix their price: either named seats with a ticket type each, or the best places side by side for a party. The answer has the hold's id, each ticket's price, the fees and extras, what is due, the deadlines the tickets are sold on, and when the hold runs out. Holding again at the same showtime replaces your earlier hold there. With exchangeOrderId, the places are held as an exchange of that order and the answer gives the exchange's sums.",
      effect: "quote",
      hints: { readOnly: false, destructive: false, idempotent: false },
      errors: codes([SIGN_IN_REQUIRED_CODE, "NOT_FOUND", "ORDER_NOT_FOUND"], HOLD_RULE_ERRORS, EXCHANGE_RULE_ERRORS, ["TRY_AGAIN"]),
      pages: ["seats"],
      input: holdShape(),
      output: holdOutputShape(),
      handler: async (a, c) => c.boxOffice.holdSeats(c.workspaceId, await writerOf(c.callers), a),
    })
    .register({
      name: "get_hold",
      title: "Get a hold",
      description: "One of your holds: its places, itemised price, what is due, and whether it is still good.",
      effect: "read",
      hints: READS,
      errors: [SIGN_IN_REQUIRED_CODE, "NOT_FOUND"],
      pages: ["review", "payment"],
      input: { holdId: z.string().min(1).describe("the hold's id, from hold_seats") },
      output: holdOutputShape(),
      handler: async (a, c) => found(await c.boxOffice.getHold(c.workspaceId, await signedIn(c.callers), a.holdId), `hold ${a.holdId}`),
    })
    .register({
      name: "buy_tickets",
      title: "Buy tickets",
      description: "Buy the places of a hold and pay what the hold said is due. The tickets are mailed to your account's email address. Answers with the order.",
      effect: "commit",
      hints: { readOnly: false, destructive: false, idempotent: false },
      errors: codes([SIGN_IN_REQUIRED_CODE], HOLD_USE_ERRORS, ["HOLD_IS_FOR_EXCHANGE", "SHOWING_CANCELLED", "SHOWING_STARTED"], FAULT_ERRORS, CHARGE_ERRORS),
      pages: ["payment"],
      input: { holdId: z.string().min(1).describe("the hold to buy, from hold_seats"), payment: paymentShape() },
      output: orderShape(),
      handler: async (a, c) => c.boxOffice.buyTickets(c.workspaceId, await writerOf(c.callers), a.holdId, chargeWith(a.payment)),
    })
    .register({
      name: "list_orders",
      title: "List orders",
      description: "Your orders: those for showings still to come first (soonest first), then those that have been (latest first). Each has its event, showing, seats, ticket types, what was paid, and what can still be done with it.",
      effect: "read",
      hints: READS,
      errors: [SIGN_IN_REQUIRED_CODE, "BAD_CURSOR"],
      pages: ["account", "order"],
      input: orderListShape(),
      output: pageShape(orderShape()),
      handler: async (a, c) => paginate(await c.boxOffice.listOrders(c.workspaceId, await signedIn(c.callers), a), a),
    })
    .register({
      name: "get_order",
      title: "Get an order",
      description: "One of your orders in full: the showing and whether it was cancelled or moved, each ticket with its seat, type and price, extras, fees, the charges it was paid with, its exchanges, its refund, and what can still be done with it.",
      effect: "read",
      hints: READS,
      errors: [SIGN_IN_REQUIRED_CODE, "NOT_FOUND"],
      pages: ["account", "order"],
      input: { orderId: z.string().min(1).describe("the order's id, from list_orders") },
      output: orderShape(),
      handler: async (a, c) => found(await c.boxOffice.getOrder(c.workspaceId, await signedIn(c.callers), a.orderId), `order ${a.orderId}`),
    })
    .register({
      name: "exchange_tickets",
      title: "Exchange tickets",
      description: "Move one of your orders to the places of a hold made for it (hold_seats with exchangeOrderId), and pay what that hold said is due. The new tickets are mailed and the old ones stop admitting anyone. A payment is needed only when something is due.",
      effect: "change",
      hints: { readOnly: false, destructive: false, idempotent: false },
      errors: codes([SIGN_IN_REQUIRED_CODE, "ORDER_NOT_FOUND"], HOLD_USE_ERRORS, ["HOLD_NOT_FOR_ORDER"], EXCHANGE_RULE_ERRORS, ["SHOWING_STARTED", "PRICE_CHANGED", "SEATS_TAKEN", "PAYMENT_REQUIRED"], CHARGE_ERRORS),
      pages: ["payment"],
      input: {
        orderId: z.string().min(1).describe("the order to exchange, from list_orders"),
        holdId: z.string().min(1).describe("the hold of the new places, made with exchangeOrderId set to this order"),
        payment: paymentShape().optional(),
      },
      output: orderShape(),
      handler: async (a, c) => c.boxOffice.exchangeTickets(c.workspaceId, await writerOf(c.callers), a.orderId, a.holdId, a.payment ? chargeWith(a.payment) : null),
    })
    .register({
      name: "refund_order",
      title: "Refund an order",
      description: "Refund one of your orders where the site's refund policy allows it. The money goes back to the card it was paid with and the tickets stop admitting anyone. Answers with the order, its refund and the amount.",
      effect: "undo",
      hints: { readOnly: false, destructive: true, idempotent: false },
      errors: codes([SIGN_IN_REQUIRED_CODE, "ORDER_NOT_FOUND"], REFUND_RULE_ERRORS),
      pages: ["order"],
      input: { orderId: z.string().min(1).describe("the order to refund, from list_orders") },
      output: orderShape(),
      handler: async (a, c) => c.boxOffice.refundOrder(c.workspaceId, await writerOf(c.callers), a.orderId),
    })
    .register({
      name: "get_membership",
      title: "Get membership",
      description: "Whether the signed-in account is a Reel Club member, since when, the membership month today is in, and how many free exchanges it has left.",
      effect: "read",
      hints: READS,
      errors: [SIGN_IN_REQUIRED_CODE],
      pages: ["account", "review", "payment", "order"],
      input: {},
      output: membershipShape(),
      handler: async (_a, c) => c.boxOffice.getMembership(c.workspaceId, await signedIn(c.callers)),
    });
}
