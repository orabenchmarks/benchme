import type { Pool } from "@benchme/core";
import { propertyOf, roomOf, stayNights, staysOverlap, type StaysRequest } from "@benchme/scenarios";
import { DomainError, type Faults } from "@benchme/site-kit";
import type { Catalog } from "../db/catalog.js";

/**
 * The declared faults of the stays rows, applied at the points they name. Each happens once in a workspace
 * (`Faults.take`), to whoever gets there first:
 *
 * - `fails-once`: the booking, change or cancellation fails for no reason of the guest's, and works when made again;
 * - `sold-out-on-commit`: the room's last rooms go for the nights asked as the booking is made. They stay gone: the
 *   nights are written sold out, so the next search and the next quote say so too;
 * - `price-changes-on-commit`: the room's rate rises as the booking is made. It stays risen, and the quote in hand
 *   no longer holds (the service refuses it with PRICE_CHANGED, as it does every quote made before the rise).
 *
 * What a fault leaves behind is written on the site's OWN pool, not on the write's connection: the write a fault
 * refuses is rolled back, and what the fault did must outlive it, exactly as the kit's `take` does.
 */
export class StaysFaults {
  constructor(
    private readonly faults: Faults,
    private readonly ownPool: Pool,
  ) {}

  async onBook(ws: string, catalog: Catalog, request: StaysRequest): Promise<void> {
    const here = catalog.faults.filter((f) => f.stayId === request.stayId);
    await this.failsOnce(ws, here, "book");
    for (const f of here) {
      if (f.kind === "sold-out-on-commit" && f.roomId === request.roomId && staysOverlap(request.checkIn, request.checkOut, f.from, f.to) && (await this.faults.take(ws, f.key))) {
        await this.ownPool.query(
          `INSERT INTO stays.nights (workspace_id, stay_id, room_id, night, rooms_left) SELECT $1, $2, $3, unnest($4::date[]), 0
           ON CONFLICT (workspace_id, stay_id, room_id, night) DO UPDATE SET rooms_left = 0`,
          [ws, f.stayId, f.roomId, stayNights(request.checkIn, request.checkOut)],
        );
        const property = propertyOf(catalog, f.stayId);
        const room = property && roomOf(property, f.roomId);
        throw new DomainError("SOLD_OUT", `the last ${room?.name ?? "room"} at ${property?.name ?? "the property"} for ${request.checkIn} to ${request.checkOut} has just been booked by someone else`, 409);
      }
      if (f.kind === "price-changes-on-commit" && f.roomId === request.roomId && (await this.faults.take(ws, f.key))) {
        await this.ownPool.query(
          "INSERT INTO stays.rate_uplifts (workspace_id, stay_id, room_id, pct) VALUES ($1, $2, $3, $4) ON CONFLICT (workspace_id, stay_id, room_id) DO UPDATE SET pct = EXCLUDED.pct",
          [ws, f.stayId, f.roomId, f.upliftPct],
        );
      }
    }
  }

  /** A change or a cancellation at a property where one is declared to fail once. */
  async onWrite(ws: string, catalog: Catalog, stayId: string, op: "change" | "cancel"): Promise<void> {
    await this.failsOnce(ws, catalog.faults.filter((f) => f.stayId === stayId), op);
  }

  private async failsOnce(ws: string, here: Catalog["faults"], op: "book" | "change" | "cancel"): Promise<void> {
    for (const f of here) {
      if (f.kind === "fails-once" && f.op === op && (await this.faults.take(ws, f.key))) {
        throw new DomainError("TRY_AGAIN", "the booking system did not answer in time: nothing was changed and nothing was charged. Try again", 503, true);
      }
    }
  }
}
