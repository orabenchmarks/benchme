/**
 * Orrowen's rules, as pure functions over its rows: what the site (apps/tickets) enforces on every hold, purchase,
 * exchange and refund, what the corpus derives its answer keys with, and what the tests hold. None reads the wall
 * clock: "now" is the scenario's (`CUJ2_NOW`), handed in.
 *
 * - ./policy.ts: the policy's numbers, and the clock;
 * - ./layout.ts: seat kinds and a screen's seats;
 * - ./seating.ts: what is free, the rules for naming seats, best available;
 * - ./party.ts: ticket types and age rules;
 * - ./pricing.ts: bands, ticket prices, fees, extras;
 * - ./hold.ts: a hold decided whole (the quote);
 * - ./after-sale.ts: exchanges and refunds;
 * - ./index-rows.ts: the generated rows, looked up.
 */
export * from "./policy.js";
export * from "./layout.js";
export * from "./seating.js";
export * from "./party.js";
export * from "./pricing.js";
export * from "./hold.js";
export * from "./after-sale.js";
export * from "./index-rows.js";
