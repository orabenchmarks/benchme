import { CHARGE_ERRORS, QUOTE_ERRORS, SIGN_IN_REQUIRED_CODE, chargeWith, listShape, pageShape, paginate, signedIn, writerOf, type ToolRegistry } from "@benchme/site-kit";
import { z } from "zod";
import { applyChangeShape, changeShape, claimShape, orderStatus, returnShape } from "../api/inputs.js";
import { ADDS, PAGES, QUOTES, READS, SETS, UNDOES, found, type ToolContext } from "./context.js";
import { changeQuoteShape, claimViewShape, orderShape, returnViewShape } from "./shapes.js";

const orderId = () => z.string().min(1).max(20).describe("the order's number, from list_orders");
const SHIPPING = ["OUTSIDE_DELIVERY_AREA", "NO_EXPRESS_TO_LOCKER", "NO_NEXT_DAY_TO_LOCKER", "OVERSIZED_NO_NEXT_DAY", "LOCKER_TOO_SMALL"] as const;

/** After buying: your orders, cancelling or changing one, sending something back, and a warranty claim. */
export function registerOrderTools(tools: ToolRegistry<ToolContext>): ToolRegistry<ToolContext> {
  return tools
    .register({
      name: "list_orders",
      title: "List orders",
      description: "Your orders, newest first: each with its status, dates, tracking number, where it went, its lines and what it came to.",
      effect: "read",
      hints: READS,
      errors: [SIGN_IN_REQUIRED_CODE, "BAD_CURSOR"],
      pages: [...PAGES.afterSales],
      input: { status: orderStatus(), ...listShape() },
      output: pageShape(orderShape()),
      handler: async (a, c) => paginate(await c.orders.listOrders(c.workspaceId, await signedIn(c.callers), a.status), a),
    })
    .register({
      name: "get_order",
      title: "Get an order",
      description: "One of your orders: its status and dates, tracking number, address and shipping, every line with what has been returned of it, the discount, shipping, tax and total, and how it was paid.",
      effect: "read",
      hints: READS,
      errors: [SIGN_IN_REQUIRED_CODE, "NOT_FOUND"],
      pages: [...PAGES.afterSales],
      input: { orderId: orderId() },
      output: orderShape(),
      handler: async (a, c) => found(await c.orders.getOrder(c.workspaceId, await signedIn(c.callers), a.orderId), `order ${a.orderId}`),
    })
    .register({
      name: "cancel_order",
      title: "Cancel an order",
      description: "Cancel one of your orders and refund it. Answers with the order as it then is.",
      effect: "undo",
      hints: UNDOES,
      errors: [SIGN_IN_REQUIRED_CODE, "UNKNOWN_ORDER", "ORDER_ALREADY_SHIPPED", "ORDER_CANCELLED"],
      pages: [...PAGES.order],
      input: { orderId: orderId() },
      output: orderShape(),
      handler: async (a, c) => c.orders.cancelOrder(c.workspaceId, await writerOf(c.callers), a.orderId),
    })
    .register({
      name: "quote_order_change",
      title: "Quote a change to an order",
      description: "What changing one of your orders would come to: a different saved address, a different way of shipping, or a line swapped for another colour or size of the same product. Answers with the new total, the difference and the new delivery date; change_order takes the quote's id.",
      effect: "quote",
      hints: QUOTES,
      errors: [SIGN_IN_REQUIRED_CODE, "UNKNOWN_ORDER", "ORDER_ALREADY_SHIPPED", "ORDER_CANCELLED", "NO_CHANGE", "UNKNOWN_ADDRESS", "UNKNOWN_VARIANT", "DIFFERENT_PRODUCT", "NOT_IN_ORDER", "OUT_OF_STOCK", ...SHIPPING],
      pages: [...PAGES.order],
      input: { orderId: orderId(), ...changeShape() },
      output: changeQuoteShape(),
      handler: async ({ orderId: id, ...change }, c) => c.orders.quoteOrderChange(c.workspaceId, await signedIn(c.callers), id, change),
    })
    .register({
      name: "change_order",
      title: "Change an order",
      description: "Make the quoted change to your order. A change that costs more needs a payment for the difference; one that costs less gives the difference back. Answers with the order as it then is.",
      effect: "change",
      hints: SETS,
      errors: [SIGN_IN_REQUIRED_CODE, ...QUOTE_ERRORS, ...CHARGE_ERRORS, "UNKNOWN_ORDER", "ORDER_ALREADY_SHIPPED", "ORDER_CANCELLED", "ORDER_CHANGED", "OUT_OF_STOCK", "PAYMENT_REQUIRED"],
      pages: [...PAGES.order],
      input: applyChangeShape(),
      output: orderShape(),
      handler: async (a, c) => c.orders.changeOrder(c.workspaceId, await writerOf(c.callers), a.quoteId, a.payment ? chargeWith(a.payment) : null),
    })
    .register({
      name: "start_return",
      title: "Start a return",
      description: "Send back items of a delivered order, for a refund, for store credit, or in exchange for another colour or size. Answers with the return: what each item is worth back, where the money goes, and the prepaid label.",
      effect: "undo",
      hints: UNDOES,
      errors: [SIGN_IN_REQUIRED_CODE, "UNKNOWN_ORDER", "NOT_DELIVERED", "NO_ITEMS", "DUPLICATE_LINE", "NOT_IN_ORDER", "BAD_QUANTITY", "FINAL_SALE", "RETURN_WINDOW_CLOSED", "HYGIENE_OPENED", "EXCHANGE_ONE_ITEM", "EXCHANGE_SAME_PRODUCT", "EXCHANGE_PRICE_DIFFERS", "EXCHANGE_OUT_OF_STOCK", "UNKNOWN_VARIANT"],
      pages: ["order", "returns"],
      input: returnShape(),
      output: returnViewShape(),
      handler: async (a, c) => c.afterSales.startReturn(c.workspaceId, await writerOf(c.callers), a),
    })
    .register({
      name: "list_returns",
      title: "List returns",
      description: "The returns you have started, oldest first: what came back, what it was worth and where the money went.",
      effect: "read",
      hints: READS,
      errors: [SIGN_IN_REQUIRED_CODE, "BAD_CURSOR"],
      pages: [...PAGES.afterSales],
      input: { orderId: z.string().min(1).max(20).optional().describe("only returns of this order"), ...listShape() },
      output: pageShape(returnViewShape()),
      handler: async (a, c) => paginate(await c.afterSales.listReturns(c.workspaceId, await signedIn(c.callers), a.orderId), a),
    })
    .register({
      name: "request_warranty_claim",
      title: "Open a warranty claim",
      description: "Report a fault in a product from a delivered order, for repair or replacement under its warranty. Answers with the claim and the day the product's warranty ends.",
      effect: "commit",
      hints: ADDS,
      errors: [SIGN_IN_REQUIRED_CODE, "UNKNOWN_ORDER", "NOT_DELIVERED", "NOT_IN_ORDER", "WARRANTY_EXPIRED", "CLAIM_EXISTS"],
      pages: ["order", "returns"],
      input: claimShape(),
      output: claimViewShape(),
      handler: async (a, c) => c.afterSales.requestWarrantyClaim(c.workspaceId, await writerOf(c.callers), a),
    });
}
