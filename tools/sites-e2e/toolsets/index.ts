import type { ToolsetProof } from "./proof.js";
import { staysCommon, staysCommonPerPage } from "./stays-common.js";
import { ticketsCommon, ticketsCommonPerPage } from "./tickets-common.js";

/** Every toolset a site publishes beside its own, as the toolset proof needs it. One is added by registering its module here: the spec knows none. */
export const TOOLSET_PROOFS: readonly ToolsetProof[] = [staysCommon, staysCommonPerPage, ticketsCommon, ticketsCommonPerPage];
