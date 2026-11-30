/**
 * What Halden Audio (`market`) gives the app, the corpus and the tests: its row types, its rules and its finders.
 * Every name starts with Market or market, so it sits beside the other sites' in the package's exports.
 */
export * from "./types.js";
export { MARKET_NOW, MARKET_TODAY } from "./dates.js";
export { MARKET_CATALOG, type CatalogItem as MarketCatalogItem } from "./catalog/index.js";
export { MARKET_PRODUCT_COUNT, marketRows, marketSite } from "./generate.js";
export { MARKET_COLOUR_NEIGHBOURS, MARKET_LOW_STOCK, marketCatalogRows } from "./stock.js";
export { MARKET_SORTS, marketAvailability, marketFits, marketProductView, marketPurchasable, marketSearch, marketSummary, marketWaterAtLeast, type MarketCatalog, type MarketProductSummary, type MarketProductView, type MarketSearchQuery, type MarketSort } from "./search.js";
export { marketPromoEffect, marketPromoEligible, marketPromoProblem, marketPromoWords, marketPromos } from "./promos.js";
export { MARKET_DELIVERY_CITIES, MARKET_NEAR_CITIES, MARKET_SHIPPING, MARKET_SHIPPING_LABELS, MARKET_WAREHOUSE_CITY, marketAreaProblem, marketDelivers, marketShippingChoice, marketShippingOptions, type MarketShippingOption } from "./shipping.js";
export { MARKET_TAX_BP, isMarketProblem, marketPrice, marketTaxRate, type MarketPricedItem, type MarketPricing, type MarketPricingInput } from "./pricing.js";
export {
  MARKET_MAX_LINES,
  MARKET_MAX_QTY,
  marketBasketProblem,
  marketCancelProblem,
  marketCancelRefund,
  marketChangeQuote,
  marketChangeSettlement,
  marketLimitProblem,
  marketOpenProblem,
  marketRefundToCard,
  marketStockProblem,
  type MarketChangeContext,
  type MarketChangeQuote,
  type MarketMoneyBack,
  type MarketOrderChange,
} from "./orders.js";
export { MARKET_RETURNS, marketLabelDue, marketLineRefund, marketReturnOutcome, marketReturnProblem, marketReturnWindowEnds, marketWarrantyEnds, marketWarrantyProblem, type MarketReturnContext, type MarketReturnRequest, type MarketWarrantyRequest } from "./returns.js";
export { MARKET_STORE, marketPolicies } from "./policies.js";
export { MARKET_CLEAN_WITH_FAILING_CARD, MARKET_ROLE_PLAN, marketAddressId, marketMethodId } from "./roles.js";
export { MARKET_FAULT_POOL } from "./faults.js";
export { marketCatalogProblems } from "./check.js";
export { marketCheaperMisses, marketExpressBlocked, marketGiftCardParts, marketLongSearches, marketMeets, marketMisfits, marketOpenWishes, marketPromoNearMisses, type MarketCheaperMiss, type MarketExpressBlocked, type MarketGiftCardPart, type MarketLongSearch, type MarketMisfit, type MarketNeed, type MarketOpenWish, type MarketPromoNearMiss } from "./situations.js";
export { marketBackOrders, marketBundleCases, marketFailingFirstCard, marketNextDayTraps, marketOrdersIn, marketReturnCases, marketTwinOrders, type MarketBundleCase, type MarketNextDayTrap, type MarketReturnCase, type MarketTwins } from "./role-situations.js";
export { formatMoney as marketFormatMoney, fromCents as marketFromCents, toCents as marketToCents } from "./money.js";
export { addDays as marketAddDays, longDate as marketLongDate } from "./dates.js";
