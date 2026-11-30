/**
 * What a site's rows may declare goes wrong, and where (docs/scenarios/cuj-v2-build.md, Faults): `recover` journeys
 * are written against these, and nothing fails at random.
 *
 * - `sold-out-on-commit`: the thing was there to quote and is gone at the commit;
 * - `price-changes-on-commit`: the quoted price is no longer the price at the commit;
 * - `fails-once`: the call fails the first time, for no reason of the caller's, and works when made again.
 */
export const FAULT_KINDS = ["sold-out-on-commit", "price-changes-on-commit", "fails-once"] as const;
export type FaultKind = (typeof FAULT_KINDS)[number];

/**
 * One declared fault, as a site's rows carry it. `key` names it within the site and is what the site's rules hand to
 * the kit's `faults.take(ws, key)`, which is true once per workspace. A site adds the fields that say what it is
 * about (the room, the flight, the new price) by extending this.
 */
export interface DeclaredFault {
  key: string;
  kind: FaultKind;
}
