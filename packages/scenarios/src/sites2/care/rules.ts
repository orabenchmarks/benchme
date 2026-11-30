/**
 * Calvenor Health's rules, as pure functions over its rows: the app's repositories call them inside a transaction,
 * the corpus derives its answer keys from them, and the tests hold them one rule at a time. Each reads the scenario
 * clock it is handed (`rows.clock`), never the wall clock.
 *
 * - ./rules/slots.ts     a clinician's diary: sessions, cells, free starts, what is taken
 * - ./rules/cost.ts      what a visit costs the patient: network, copay, self-pay price, when it is paid
 * - ./rules/booking.ts   whether an appointment can be booked or moved: the ordered checks
 * - ./rules/changes.ts   cancelling: the free window, the fees, what is refunded
 * - ./rules/refills.ts   refills: when the next one is due, why one is refused and what to do instead
 * - ./rules/patients.ts  who an account can act for: dependants
 * - ./rules/search.ts    finding clinicians, clinics and pharmacies
 * - ./rules/faults.ts    which declared fault a request meets, and the rows once faults have happened
 */
export * from "./clock.js";
export * from "./rules/slots.js";
export * from "./rules/cost.js";
export * from "./rules/booking.js";
export * from "./rules/changes.js";
export * from "./rules/refills.js";
export * from "./rules/patients.js";
export * from "./rules/search.js";
export * from "./rules/faults.js";
