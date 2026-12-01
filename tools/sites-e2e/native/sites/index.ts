import type { SiteProof } from "../proof.js";
import air from "./air.js";
import care from "./care.js";
import market from "./market.js";
import stays from "./stays.js";
import tables from "./tables.js";
import tickets from "./tickets.js";

/** The six sites of cuj-v2, each as the native proof needs it. A site is added by registering its module here: the spec knows none. */
export const SITE_PROOFS: readonly SiteProof[] = [market, air, stays, tables, tickets, care];
