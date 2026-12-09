import { airCommon, airCommonPerPage } from "./air-common.js";
import { careCommon, careCommonPerPage } from "./care-common.js";
import type { ToolsetProof } from "./proof.js";
import { staysCommon, staysCommonPerPage } from "./stays-common.js";
import { tablesCommon, tablesCommonPerPage } from "./tables-common.js";
import { ticketsCommon, ticketsCommonPerPage } from "./tickets-common.js";

/** Every toolset a site publishes beside its own, as the toolset proof needs it. One is added by registering its module here: the spec knows none. */
export const TOOLSET_PROOFS: readonly ToolsetProof[] = [staysCommon, staysCommonPerPage, airCommon, airCommonPerPage, tablesCommon, tablesCommonPerPage, ticketsCommon, ticketsCommonPerPage, careCommon, careCommonPerPage];
