import { CUJ2_NOW, tablesRules as rules, usd, type TablesTypes as T } from "@benchme/scenarios";
import type { ChargeWith } from "@benchme/site-kit";
import { HOLD_KIND, HOLD_REPLACED, dayState, holdQuote, holdView, refuse, unknownReservation, unknownRestaurant, type RepoDeps } from "./deps.js";
import type { BookingDetails, HoldPayload, HoldRequest, HoldView, PrivateDiningAsk, ReservationChange } from "./tables-repo.js";

const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();
/** New reservation numbers start above every number the rows were seeded with. */
const FIRST_NUMBER = 700_000;

/**
 * What the site changes. Each method runs inside the transaction its ledger entry is kept in (site-kit's
 * `ledgered`): it locks the restaurant (or the reservation), asks the rules, moves the money, and writes the row, and
 * a refusal at any point leaves nothing behind but the declared fault that caused it, if one did.
 */
export class TablesWrites {
  constructor(private readonly d: RepoDeps) {}

  private async reservationOf(ws: string, email: string, id: string): Promise<T.Reservation> {
    const reservation = await this.d.store.reservation(ws, id, true);
    return reservation && same(reservation.email, email) ? reservation : unknownReservation(id);
  }

  async holdTable(ws: string, email: string, request: HoldRequest): Promise<HoldView> {
    const { reservationId, ...asked } = request;
    const reservation = reservationId === undefined ? null : await this.reservationOf(ws, email, reservationId);
    if (reservation && reservation.restaurantId !== asked.restaurantId) refuse(rules.problem("OTHER_RESTAURANT", "a reservation is changed at its own restaurant: to eat somewhere else, cancel it and book there"));
    const restaurant = (await this.d.store.lockRestaurant(ws, asked.restaurantId)) ?? unknownRestaurant(asked.restaurantId);
    // An account holds one table at a time: asking for another lets the one before go, so nobody is kept out by a
    // table its holder has moved on from. (A hold the rules refuse changes nothing: the earlier one stands.)
    await this.d.store.releaseHoldsOf(ws, email.trim().toLowerCase(), this.d.now());
    const offered = rules.offerFor(restaurant, asked, await dayState(this.d, ws, restaurant.id, asked.date), this.d.clock, reservation?.id);
    if (!offered.ok) return refuse(offered.problem);
    const { offer } = offered;
    const changed = reservation ? rules.changeTerms(restaurant, reservation, offer, this.d.clock) : null;
    if (changed && !changed.ok) return refuse(changed.problem);
    const change = changed?.ok ? changed.terms : null;
    const payload: HoldPayload = { offer, restaurantName: restaurant.name, reservationId: reservation?.id ?? null, change };
    const total = change ? change.toPay : offer.dueNow;
    const quote = await this.d.quotes.create({ ws, email, kind: HOLD_KIND, payload, total, ttlSeconds: rules.HOLD_SECONDS });
    await this.d.store.addHold(ws, { id: quote.id, email: email.trim().toLowerCase(), restaurantId: restaurant.id, date: offer.date, time: offer.time, area: offer.area, tables: offer.tables, minutes: offer.minutes, forReservation: reservation?.id ?? null, expiresAt: new Date(quote.expiresAt) });
    return holdView({ id: quote.id, expiresAt: quote.expiresAt, payload, total });
  }

  /**
   * Uses a hold up for a booking (`forReservation` null) or for a change of that reservation, and meets whatever
   * fault is declared on it. A fault that has not happened yet happens now, once; one that already has still
   * refuses a hold made before it (the table is gone, the deposit is another), which only a new hold gets past.
   */
  private async commitHold(ws: string, email: string, holdId: string, forReservation: string | null): Promise<HoldPayload & { total: number }> {
    const quote = await holdQuote(() => this.d.quotes.consume<HoldPayload>(ws, email, holdId, HOLD_KIND));
    const { offer, reservationId } = quote.payload;
    // The wrong kind of hold is refused before any fault is met: a call that could never have worked spends none.
    if (reservationId && !forReservation) refuse(rules.problem("HOLD_IS_A_CHANGE", `that hold is a change of reservation ${reservationId}: make it by changing the reservation`, 409));
    if (forReservation && reservationId !== forReservation) refuse(rules.problem("HOLD_NOT_FOR_RESERVATION", `that hold was not made to change reservation ${forReservation}: hold the new table for this reservation`, 409));
    if (!(await this.d.store.releaseHold(ws, holdId, this.d.now()))) refuse(HOLD_REPLACED);
    for (const met of rules.commitFaults(await this.d.store.declaredFaults(ws, offer.restaurantId), offer)) {
      const before = await this.d.faults.taken(ws, met.fault.key);
      if (before ? met.stale : await this.d.faults.take(ws, met.fault.key)) refuse(met.refusal);
    }
    return { ...quote.payload, total: quote.total };
  }

  private async charge(ws: string, email: string, amount: number, payment: ChargeWith | null, memo: string): Promise<string | null> {
    if (amount <= 0) return null;
    if (!payment) return refuse(rules.problem("PAYMENT_REQUIRED", `$${amount.toFixed(2)} is due now: say what to pay with`, 402));
    return (await this.d.payments.charge({ ws, email, method: payment, amount, memo })).id;
  }

  /** Gives `amount` back against a reservation's charges, the latest first. */
  private async refund(ws: string, reservation: T.Reservation, amount: number): Promise<void> {
    let left = usd(amount);
    for (const chargeId of [...reservation.chargeIds].reverse()) {
      if (left <= 0) return;
      const charge = await this.d.payments.getCharge(ws, chargeId);
      const back = Math.min(left, usd((charge?.amount ?? 0) - (charge?.refunded ?? 0)));
      if (back <= 0) continue;
      await this.d.payments.refund({ ws, chargeId, amount: back });
      left = usd(left - back);
    }
  }

  async bookTable(ws: string, email: string, holdId: string, details: BookingDetails, payment: ChargeWith | null): Promise<T.Reservation> {
    const { offer, restaurantName } = await this.commitHold(ws, email, holdId, null);
    await this.d.store.lockRestaurant(ws, offer.restaurantId);
    const memo = `${offer.prepaid ? "Prepaid menu" : "Deposit"} at ${restaurantName}, ${offer.date} ${offer.time}, party of ${offer.partySize}`;
    const chargeId = await this.charge(ws, email, offer.dueNow, payment, memo);
    const reservation: T.Reservation = {
      id: `TC-${FIRST_NUMBER + (await this.d.store.next(ws, "reservation"))}`,
      restaurantId: offer.restaurantId,
      email: email.trim().toLowerCase(),
      guestName: await this.d.guestName(ws, email),
      date: offer.date,
      time: offer.time,
      partySize: offer.partySize,
      children: offer.children,
      area: offer.area,
      tables: offer.tables,
      minutes: offer.minutes,
      menuId: offer.menuId,
      pairing: offer.pairing,
      occasion: details.occasion ?? null,
      note: details.note ?? "",
      status: "confirmed",
      deposit: offer.deposit?.total ?? 0,
      depositReason: offer.deposit?.reason ?? null,
      prepaid: offer.prepaid?.total ?? 0,
      paid: offer.dueNow,
      refunded: 0,
      kept: 0,
      chargeIds: chargeId ? [chargeId] : [],
      bookedAt: CUJ2_NOW,
      cancelledAt: null,
    };
    await this.d.store.putReservation(ws, reservation);
    return reservation;
  }

  async changeReservation(ws: string, email: string, id: string, change: ReservationChange, payment: ChargeWith | null): Promise<T.Reservation> {
    const reservation = await this.reservationOf(ws, email, id);
    const standing = rules.standingProblem(reservation, this.d.clock);
    if (standing) refuse(standing);
    const details = { occasion: change.occasion === undefined ? reservation.occasion : change.occasion, note: change.note ?? reservation.note };
    if (change.holdId === undefined) {
      if (details.occasion === reservation.occasion && details.note === reservation.note) refuse(rules.problem("NO_CHANGE", "that is the reservation as it already is"));
      const noted = { ...reservation, ...details };
      await this.d.store.putReservation(ws, noted);
      return noted;
    }
    const held = await this.commitHold(ws, email, change.holdId, id);
    const restaurant = (await this.d.store.lockRestaurant(ws, reservation.restaurantId)) ?? unknownRestaurant(reservation.restaurantId);
    // The terms are worked out against the reservation as it is now, not as it was when the table was held.
    const agreed = rules.changeTerms(restaurant, reservation, held.offer, this.d.clock);
    if (!agreed.ok) return refuse(agreed.problem);
    const { terms } = agreed;
    const { offer } = held;
    const chargeId = await this.charge(ws, email, terms.toPay, payment, `Change of reservation ${id} at ${restaurant.name}: ${offer.date} ${offer.time}, party of ${offer.partySize}`);
    if (terms.toRefund > 0) await this.refund(ws, reservation, terms.toRefund);
    const changed: T.Reservation = {
      ...reservation,
      ...details,
      date: offer.date,
      time: offer.time,
      partySize: offer.partySize,
      children: offer.children,
      area: offer.area,
      tables: offer.tables,
      minutes: offer.minutes,
      menuId: offer.menuId,
      pairing: offer.pairing,
      deposit: offer.deposit?.total ?? 0,
      depositReason: offer.deposit?.reason ?? null,
      prepaid: offer.prepaid?.total ?? 0,
      paid: usd(reservation.paid + terms.toPay - terms.toRefund),
      refunded: usd(reservation.refunded + terms.toRefund),
      chargeIds: chargeId ? [...reservation.chargeIds, chargeId] : reservation.chargeIds,
    };
    await this.d.store.putReservation(ws, changed);
    return changed;
  }

  async cancelReservation(ws: string, email: string, id: string): Promise<T.Reservation> {
    const reservation = await this.reservationOf(ws, email, id);
    const standing = rules.standingProblem(reservation, this.d.clock);
    if (standing) refuse(standing);
    const restaurant = (await this.d.store.restaurant(ws, reservation.restaurantId)) ?? unknownRestaurant(reservation.restaurantId);
    const outcome = rules.cancellationOutcome(restaurant, reservation, this.d.clock);
    if (outcome.refund > 0) await this.refund(ws, reservation, outcome.refund);
    const cancelled: T.Reservation = { ...reservation, status: "cancelled", paid: 0, refunded: usd(reservation.refunded + outcome.refund), kept: outcome.kept, cancelledAt: CUJ2_NOW };
    await this.d.store.putReservation(ws, cancelled);
    return cancelled;
  }

  async joinWaitlist(ws: string, email: string, ask: rules.PartyAsk & { restaurantId: string }): Promise<T.WaitlistEntry> {
    const restaurant = (await this.d.store.lockRestaurant(ws, ask.restaurantId)) ?? unknownRestaurant(ask.restaurantId);
    const account = email.trim().toLowerCase();
    const line = await this.d.store.line(ws, restaurant.id, ask.date);
    const refused = rules.waitlistProblem(restaurant, ask, account, await dayState(this.d, ws, restaurant.id, ask.date), line, this.d.clock);
    if (refused) refuse(refused);
    const seq = await this.d.store.next(ws, "waitlist");
    const entry: T.WaitlistEntry = { id: `WL-${1000 + seq}`, restaurantId: restaurant.id, email: account, date: ask.date, time: ask.time, partySize: ask.partySize, status: "waiting", seq, joinedAt: CUJ2_NOW };
    await this.d.store.putWaitlistEntry(ws, entry);
    return entry;
  }

  async leaveWaitlist(ws: string, email: string, id: string): Promise<T.WaitlistEntry> {
    const entry = await this.d.store.waitlistEntry(ws, id);
    if (!entry || !entry.email || !same(entry.email, email)) return refuse(rules.problem("UNKNOWN_WAITLIST_ENTRY", `no place in line ${id}`, 404));
    if (entry.status !== "waiting") refuse(rules.problem("NOT_WAITING", "you have already left that line", 409));
    const left: T.WaitlistEntry = { ...entry, status: "cancelled" };
    await this.d.store.putWaitlistEntry(ws, left);
    return left;
  }

  async requestPrivateDining(ws: string, email: string, ask: PrivateDiningAsk): Promise<T.PrivateDiningRequest> {
    const restaurant = (await this.d.store.restaurant(ws, ask.restaurantId)) ?? unknownRestaurant(ask.restaurantId);
    const refused = rules.privateDiningProblem(restaurant, { ...ask, children: 0 }, this.d.clock);
    if (refused) refuse(refused);
    const seq = await this.d.store.next(ws, "private-dining");
    const request: T.PrivateDiningRequest = { id: `PD-${2000 + seq}`, restaurantId: restaurant.id, email: email.trim().toLowerCase(), date: ask.date, time: ask.time, partySize: ask.partySize, occasion: ask.occasion ?? null, note: ask.note ?? "", status: "requested", requestedAt: CUJ2_NOW };
    await this.d.store.addPrivateDiningRequest(ws, request, seq);
    return request;
  }
}
