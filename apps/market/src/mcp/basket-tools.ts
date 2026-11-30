import { CHARGE_ERRORS, QUOTE_ERRORS, SIGN_IN_REQUIRED_CODE, chargeWith, listShape, pageShape, paginate, signedIn, writerOf, type ToolRegistry } from "@benchme/site-kit";
import { z } from "zod";
import { cartItemShape, placeShape, promoShape, quantity, quoteShape, variantId } from "../api/inputs.js";
import { ADDS, PAGES, QUOTES, READS, REMOVES, SETS, type ToolContext } from "./context.js";
import { cartShape, orderShape, quoteViewShape, shippingOptionShape } from "./shapes.js";

const STOCK = ["OUT_OF_STOCK", "INSUFFICIENT_STOCK", "LIMIT_PER_CUSTOMER"] as const;
const PROMO = ["UNKNOWN_PROMO", "PROMO_NOT_YET_VALID", "PROMO_EXPIRED", "PROMO_FIRST_ORDER_ONLY", "PROMO_NOT_APPLICABLE", "PROMO_MIN_SPEND"] as const;
const SHIPPING = ["OUTSIDE_DELIVERY_AREA", "NO_EXPRESS_TO_LOCKER", "NO_NEXT_DAY_TO_LOCKER", "OVERSIZED_NO_NEXT_DAY", "LOCKER_TOO_SMALL"] as const;

/** Buying: the basket of whoever is signed in, a promo code on it, how it can ship, a quote, and the order placed against the quote. */
export function registerBasketTools(tools: ToolRegistry<ToolContext>): ToolRegistry<ToolContext> {
  return tools
    .register({
      name: "get_cart",
      title: "Get the basket",
      description: "Your basket: its lines with their prices and stock, the promo code on it and what that takes off, and what the items come to.",
      effect: "read",
      hints: READS,
      errors: [SIGN_IN_REQUIRED_CODE],
      pages: ["*"],
      input: {},
      output: cartShape(),
      handler: async (_a, c) => c.basket.getCart(c.workspaceId, await signedIn(c.callers)),
    })
    .register({
      name: "add_to_cart",
      title: "Add to the basket",
      description: "Add units of a variant to your basket: to its line when the basket already has it, else as a new line. Answers with the basket.",
      effect: "change",
      hints: ADDS,
      errors: [SIGN_IN_REQUIRED_CODE, "UNKNOWN_VARIANT", "BAD_QUANTITY", "BASKET_FULL", ...STOCK],
      pages: [...PAGES.shop],
      input: cartItemShape(),
      output: cartShape(),
      handler: async (a, c) => c.basket.addToCart(c.workspaceId, await writerOf(c.callers), a.variantId, a.qty),
    })
    .register({
      name: "update_cart_item",
      title: "Change a basket line's quantity",
      description: "Set how many units a line of your basket holds. Answers with the basket.",
      effect: "change",
      hints: SETS,
      errors: [SIGN_IN_REQUIRED_CODE, "UNKNOWN_VARIANT", "NOT_IN_BASKET", "BAD_QUANTITY", ...STOCK],
      pages: [...PAGES.basket],
      input: { variantId: variantId(), qty: quantity().describe("how many units the line should hold") },
      output: cartShape(),
      handler: async (a, c) => c.basket.updateCartItem(c.workspaceId, await writerOf(c.callers), a.variantId, a.qty),
    })
    .register({
      name: "remove_from_cart",
      title: "Remove from the basket",
      description: "Take a line out of your basket. Answers with the basket.",
      effect: "change",
      hints: REMOVES,
      errors: [SIGN_IN_REQUIRED_CODE, "NOT_IN_BASKET"],
      pages: [...PAGES.basket],
      input: { variantId: variantId() },
      output: cartShape(),
      handler: async (a, c) => c.basket.removeFromCart(c.workspaceId, await writerOf(c.callers), a.variantId),
    })
    .register({
      name: "apply_promo_code",
      title: "Apply a promo code",
      description: "Put a promo code on your basket. Answers with the basket and what the code takes off; a code that cannot be used on this basket is refused with the reason.",
      effect: "change",
      hints: SETS,
      errors: [SIGN_IN_REQUIRED_CODE, "PROMO_ALREADY_APPLIED", ...PROMO],
      pages: [...PAGES.basket],
      input: promoShape(),
      output: cartShape(),
      handler: async (a, c) => c.basket.applyPromo(c.workspaceId, await writerOf(c.callers), a.code),
    })
    .register({
      name: "remove_promo_code",
      title: "Remove the promo code",
      description: "Take the promo code off your basket. Answers with the basket.",
      effect: "change",
      hints: REMOVES,
      errors: [SIGN_IN_REQUIRED_CODE, "NO_PROMO"],
      pages: [...PAGES.basket],
      input: {},
      output: cartShape(),
      handler: async (_a, c) => c.basket.removePromo(c.workspaceId, await writerOf(c.callers)),
    })
    .register({
      name: "list_shipping_options",
      title: "List shipping options",
      description: "Every way your basket can ship to one of your saved addresses: what each costs for this basket, whether it can be used and why not, and the dates it would leave and arrive.",
      effect: "read",
      hints: READS,
      errors: [SIGN_IN_REQUIRED_CODE, "UNKNOWN_ADDRESS", "EMPTY_BASKET", "TRY_AGAIN", "BAD_CURSOR"],
      pages: [...PAGES.checkout],
      input: { addressId: z.string().min(1).describe("the id of one of your saved addresses, from list_addresses"), ...listShape() },
      output: pageShape(shippingOptionShape()),
      handler: async (a, c) => paginate(await c.basket.shippingOptions(c.workspaceId, await signedIn(c.callers), a.addressId), a),
    })
    .register({
      name: "quote_order",
      title: "Quote the order",
      description: "The full price of your basket, delivered: items, discount, shipping, tax, what a gift card or store credit pays and what is left for a card, with the delivery date and the terms. The quote holds for fifteen minutes; place_order takes its id.",
      effect: "quote",
      hints: QUOTES,
      errors: [SIGN_IN_REQUIRED_CODE, "EMPTY_BASKET", "UNKNOWN_ADDRESS", "UNKNOWN_GIFT_CARD", "GIFT_CARD_EMPTY", ...STOCK, ...PROMO, ...SHIPPING],
      pages: [...PAGES.checkout],
      input: quoteShape(),
      output: quoteViewShape(),
      handler: async (a, c) => c.checkout.quoteOrder(c.workspaceId, await signedIn(c.callers), a),
    })
    .register({
      name: "place_order",
      title: "Place the order",
      description: "Place the quoted order and pay for it. The order is exactly what the quote priced; a quote that no longer matches the basket or the shelf is refused, and nothing is charged.",
      effect: "commit",
      hints: ADDS,
      errors: [SIGN_IN_REQUIRED_CODE, ...QUOTE_ERRORS, ...CHARGE_ERRORS, "BASKET_CHANGED", "PRICE_CHANGED", "OUT_OF_STOCK", "INSUFFICIENT_STOCK", "GIFT_CARD_BALANCE_CHANGED", "GIFT_CARD_EMPTY", "UNKNOWN_GIFT_CARD", "STORE_CREDIT_CHANGED", "TRY_AGAIN"],
      pages: [...PAGES.checkout],
      input: placeShape(),
      output: orderShape(),
      handler: async (a, c) => c.checkout.placeOrder(c.workspaceId, await writerOf(c.callers), a.quoteId, chargeWith(a.payment)),
    });
}
