import { MARKET_ADDRESS_KINDS, MARKET_CATEGORIES, MARKET_ORDER_STATUSES, MARKET_RETURN_CONDITIONS, MARKET_RETURN_RESOLUTIONS, MARKET_SHIPPING_IDS, MARKET_SORTS, MARKET_WATER_RATINGS, type MarketSearchQuery } from "@benchme/scenarios";
import { listShape, paymentShape } from "@benchme/site-kit";
import { z } from "zod";

/**
 * The input shapes REST, MCP and (in time) the pages share, so every door accepts the same thing. Each is a factory:
 * a fresh schema per tool, so no tool's published schema carries a "$ref". Money is dollars with two decimals.
 */

/** A query string sends a boolean as text: "true" and "false" are read as what they say. */
const flag = () => z.preprocess((v) => (v === "true" ? true : v === "false" ? false : v), z.boolean());
/** A field a form or query string left empty is a field not given. */
const blank = (v: unknown) => (v === "" ? undefined : v);

export const searchShape = () => ({
  query: z.preprocess(blank, z.string().max(120).optional()).describe('words to look for, in a product\'s name, kind and details, e.g. "wireless earbuds"'),
  category: z.preprocess(blank, z.enum(MARKET_CATEGORIES).optional()).describe("only this category"),
  minPrice: z.preprocess(blank, z.coerce.number().min(0).optional()).describe("at least this price, in dollars"),
  maxPrice: z.preprocess(blank, z.coerce.number().min(0).optional()).describe("at most this price, in dollars"),
  noiseCancelling: z.preprocess(blank, flag().optional()).describe("true for products with active noise cancelling, false for those without"),
  wireless: z.preprocess(blank, flag().optional()).describe("true for wireless products, false for wired ones"),
  minBatteryHours: z.preprocess(blank, z.coerce.number().min(0).optional()).describe("at least this many hours of playback per charge"),
  waterRating: z.preprocess(blank, z.enum(MARKET_WATER_RATINGS).optional()).describe("at least this water rating"),
  maxWeightGrams: z.preprocess(blank, z.coerce.number().min(0).optional()).describe("at most this weight, in grams"),
  colour: z.preprocess(blank, z.string().max(40).optional()).describe('a colour the product comes in, e.g. "Black"'),
  inStock: z.preprocess(blank, flag().optional()).describe("true for only what is on the shelf now (in the colour asked for, when one is)"),
  onSale: z.preprocess(blank, flag().optional()).describe("true for products on sale, false for those at their regular price"),
  fitsProductId: z.preprocess(blank, z.string().max(60).optional()).describe("only accessories that fit this product (its id)"),
  sort: z.preprocess(blank, z.enum(MARKET_SORTS).default("relevance")).describe("the order of the results"),
  ...listShape(),
});
export const searchSchema = () => z.object(searchShape());
export type SearchInput = z.infer<ReturnType<typeof searchSchema>>;
/** A search as the rules take it: the paging left to the door. */
export const toSearch = ({ limit: _limit, cursor: _cursor, ...query }: SearchInput): MarketSearchQuery => query;

export const variantId = () => z.string().min(1).max(80).describe("the variant's id, from the product's variants");
export const quantity = () => z.coerce.number().int().describe("how many units");
export const cartItemShape = () => ({ variantId: variantId(), qty: quantity().default(1).describe("how many units to add") });
export const cartItemSchema = () => z.object(cartItemShape());
export const promoShape = () => ({ code: z.string().min(1).max(40).describe("the promo code") });

export const shippingMethod = () => z.enum(MARKET_SHIPPING_IDS).describe("how the order ships");
export const quoteShape = () => ({
  addressId: z.string().min(1).describe("the id of one of your saved addresses, where the order goes"),
  shippingMethod: shippingMethod(),
  giftCardCode: z.string().min(1).max(40).optional().describe("a gift card to pay with, by its code"),
  useStoreCredit: z.boolean().optional().describe("true to pay with the account's store credit before the card"),
});
export const quoteSchema = () => z.object(quoteShape());
export const placeShape = () => ({ quoteId: z.string().min(1).describe("the quote to place, from quote_order"), payment: paymentShape() });
export const placeSchema = () => z.object(placeShape());

export const orderStatus = () => z.preprocess(blank, z.enum(MARKET_ORDER_STATUSES).optional()).describe("only orders with this status");
export const changeShape = () => ({
  addressId: z.string().min(1).optional().describe("deliver to this saved address instead (its id)"),
  shippingMethod: shippingMethod().optional().describe("ship this way instead"),
  swaps: z
    .array(z.object({ lineNo: z.number().int().min(1).describe("the order line to change"), variantId: z.string().min(1).describe("the variant of the same product to send instead") }).strict())
    .max(20)
    .optional()
    .describe("lines to swap for another colour or size of the same product"),
});
export const changeSchema = () => z.object(changeShape());
export const applyChangeShape = () => ({ quoteId: z.string().min(1).describe("the quote of the change, from quote_order_change"), payment: paymentShape().optional() });
export const applyChangeSchema = () => z.object(applyChangeShape());

export const returnShape = () => ({
  orderId: z.string().min(1).describe("the order the items came in"),
  items: z
    .array(
      z
        .object({
          lineNo: z.number().int().min(1).describe("the order line being returned"),
          qty: z.number().int().describe("how many units of it"),
          condition: z.enum(MARKET_RETURN_CONDITIONS).describe("the state it is in: unopened, opened, or faulty"),
        })
        .strict(),
    )
    .max(20)
    .describe("what is coming back"),
  resolution: z.enum(MARKET_RETURN_RESOLUTIONS).describe("what you want for it: a refund, store credit, or an exchange"),
  exchangeVariantId: z.string().min(1).optional().describe("for an exchange: the variant wanted instead"),
});
export const returnSchema = () => z.object(returnShape());
export const claimShape = () => ({
  orderId: z.string().min(1).describe("the order the product came in"),
  lineNo: z.number().int().min(1).describe("the order line that is faulty"),
  issue: z.string().min(3).max(500).describe("what is wrong with it"),
});
export const claimSchema = () => z.object(claimShape());

export const addressShape = () => ({
  label: z.string().max(60).describe('what you call it, e.g. "Home"'),
  recipient: z.string().max(80).describe("who receives parcels there"),
  line1: z.string().max(120).describe("street and number, or the parcel locker's name"),
  city: z.string().max(60).describe("the city"),
  postcode: z.string().max(12).describe("the postcode"),
  kind: z.enum(MARKET_ADDRESS_KINDS).default("home").describe("a home, a workplace, or a parcel locker"),
  makeDefault: z.boolean().optional().describe("true to make it the default address"),
});
export const addressSchema = () => z.object(addressShape());
export const addressChangeShape = () => ({
  label: z.string().max(60).optional().describe("a new label"),
  recipient: z.string().max(80).optional().describe("a new recipient"),
  line1: z.string().max(120).optional().describe("a new street and number"),
  city: z.string().max(60).optional().describe("a new city"),
  postcode: z.string().max(12).optional().describe("a new postcode"),
  kind: z.enum(MARKET_ADDRESS_KINDS).optional().describe("a home, a workplace, or a parcel locker"),
  makeDefault: z.boolean().optional().describe("true to make it the default address"),
});
export const addressChangeSchema = () => z.object(addressChangeShape());

export const owned = () => z.object({ email: z.string().optional(), ...listShape() });
