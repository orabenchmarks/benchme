import { SIGN_IN_REQUIRED_CODE, listShape, pageShape, paginate, signedIn, writerOf, type ToolRegistry } from "@benchme/site-kit";
import { z } from "zod";
import { addressChangeShape, addressShape } from "../api/inputs.js";
import { ADDS, PAGES, READS, REMOVES, SETS, found, type ToolContext } from "./context.js";
import { addressViewShape, giftCardShape } from "./shapes.js";

const addressId = () => z.string().min(1).describe("the saved address's id, from list_addresses");

/** What an account keeps on the store: where to deliver, and what it can pay with besides a card. */
export function registerAccountTools(tools: ToolRegistry<ToolContext>): ToolRegistry<ToolContext> {
  return tools
    .register({
      name: "list_addresses",
      title: "List addresses",
      description: "Your saved delivery addresses, the default first: each with its id, label, city and whether it is a home, a workplace or a parcel locker.",
      effect: "read",
      hints: READS,
      errors: [SIGN_IN_REQUIRED_CODE, "BAD_CURSOR"],
      pages: [...PAGES.addresses],
      input: listShape(),
      output: pageShape(addressViewShape()),
      handler: async (a, c) => paginate(await c.account.listAddresses(c.workspaceId, await signedIn(c.callers)), a),
    })
    .register({
      name: "add_address",
      title: "Add an address",
      description: "Save a delivery address on your account. Answers with the address and its id.",
      effect: "account",
      hints: ADDS,
      errors: [SIGN_IN_REQUIRED_CODE, "BAD_ADDRESS", "OUTSIDE_DELIVERY_AREA", "TOO_MANY_ADDRESSES"],
      pages: [...PAGES.accountAndCheckout],
      input: addressShape(),
      output: addressViewShape(),
      handler: async (a, c) => c.account.addAddress(c.workspaceId, await writerOf(c.callers), a),
    })
    .register({
      name: "update_address",
      title: "Change an address",
      description: "Change a saved address, or make it the default. Only the fields given change. Orders already placed keep the address they were placed with.",
      effect: "account",
      hints: SETS,
      errors: [SIGN_IN_REQUIRED_CODE, "UNKNOWN_ADDRESS", "BAD_ADDRESS", "OUTSIDE_DELIVERY_AREA"],
      pages: [...PAGES.account],
      input: { addressId: addressId(), ...addressChangeShape() },
      output: addressViewShape(),
      handler: async ({ addressId: id, ...change }, c) => c.account.updateAddress(c.workspaceId, await writerOf(c.callers), id, change),
    })
    .register({
      name: "remove_address",
      title: "Remove an address",
      description: "Remove a saved address from your account. Orders already placed keep the address they were placed with.",
      effect: "account",
      hints: REMOVES,
      errors: [SIGN_IN_REQUIRED_CODE, "UNKNOWN_ADDRESS"],
      pages: [...PAGES.account],
      input: { addressId: addressId() },
      output: addressViewShape(),
      handler: async (a, c) => c.account.removeAddress(c.workspaceId, await writerOf(c.callers), a.addressId),
    })
    .register({
      name: "check_gift_card",
      title: "Check a gift card",
      description: "What a gift card has left on it, by its code.",
      effect: "read",
      hints: READS,
      errors: ["NOT_FOUND"],
      pages: [...PAGES.accountAndCheckout],
      input: { code: z.string().min(1).max(40).describe("the gift card's code") },
      output: giftCardShape(),
      handler: async (a, c) => found(await c.account.checkGiftCard(c.workspaceId, a.code), "gift card"),
    })
    .register({
      name: "list_gift_cards",
      title: "List gift cards",
      description: "The gift cards on your account: each one's code and what is left on it. Pay with one by giving its code when the order is quoted.",
      effect: "read",
      hints: READS,
      errors: [SIGN_IN_REQUIRED_CODE, "BAD_CURSOR"],
      pages: [...PAGES.accountAndCheckout],
      input: listShape(),
      output: pageShape(giftCardShape()),
      handler: async (a, c) => paginate(await c.account.listGiftCards(c.workspaceId, await signedIn(c.callers)), a),
    })
    .register({
      name: "get_store_credit",
      title: "Get store credit",
      description: "The store credit on your account.",
      effect: "read",
      hints: READS,
      errors: [SIGN_IN_REQUIRED_CODE],
      pages: [...PAGES.accountAndCheckout],
      input: {},
      output: { email: z.string(), balance: z.number().describe("the credit, in dollars") },
      handler: async (_a, c) => c.account.getStoreCredit(c.workspaceId, await signedIn(c.callers)),
    });
}
