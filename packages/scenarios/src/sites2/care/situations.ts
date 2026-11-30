/**
 * The situations Calvenor Health's rows hold, found by pure functions over them: what the journeys are written
 * against. Each finder returns every instance at a seed, with the row ids a journey needs; a test holds each to
 * return enough of them at the seeds the corpus is written for.
 *
 *     const view = careSituations.careView(rows, personas);
 *     careSituations.outOfNetworkFits(view)
 */
import type { Persona } from "../../cuj-v2/personas.js";
import { CareView } from "./situations/view.js";
import type { CareRows } from "./types.js";

export { CareView } from "./situations/view.js";
export * from "./situations/finding.js";
export * from "./situations/account.js";
export * from "./situations/faults.js";
export * from "./situations/lookups.js";

/** The rows as the finders read them. */
export const careView = (rows: CareRows, personas: readonly Persona[]): CareView => new CareView(rows, personas);
