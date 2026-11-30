import type { Persona } from "../../../cuj-v2/personas.js";
import { addDays, weekdayOf } from "../rules/clock.js";
import { cancellationOutcome, changeTerms, insideWindow, type CancellationOutcome, type ChangeTerms } from "../rules/cancellation.js";
import type { Prepaid } from "../rules/deposits.js";
import { positionOf } from "../rules/waitlist.js";
import type { Reservation, TablesFault, TablesRole, TablesRows } from "../types.js";
import { Scan } from "./scan.js";

/** A change to a booking that carries no deposit which would newly ask one: one more guest, or the same table a day on. */
export interface DepositOnChange {
  reservationId: string;
  email: string;
  change: { partySize: number } | { date: string };
  /** What the changed booking would carry, and so what the change costs. */
  terms: ChangeTerms;
}

export function depositOnChange(rows: TablesRows): DepositOnChange[] {
  const scan = new Scan(rows);
  const found: DepositOnChange[] = [];
  for (const b of scan.upcoming().filter((x) => x.paid === 0 && x.menuId === null && !scan.faulty.has(x.restaurantId))) {
    const r = scan.restaurant(b.restaurantId);
    const same = { date: b.date, time: b.time, partySize: b.partySize, children: b.children, area: b.area };
    for (const change of [{ partySize: b.partySize + 1 }, { date: addDays(b.date, 1) }]) {
      const offer = scan.offer(r, { ...same, ...change }, b.id);
      const terms = offer ? changeTerms(r, b, offer, scan.clock) : null;
      if (terms?.ok && terms.terms.toPay > 0) found.push({ reservationId: b.id, email: b.email, change, terms: terms.terms });
    }
  }
  return found;
}

/** Two bookings of one account that look alike: at one restaurant on different evenings, or on one evening at two restaurants. */
export interface Twins {
  email: string;
  kind: "same-restaurant" | "same-evening";
  reservations: [string, string];
}

export function twinBookings(rows: TablesRows): Twins[] {
  const upcoming = new Scan(rows).upcoming();
  const found: Twins[] = [];
  for (const [i, a] of upcoming.entries()) {
    for (const b of upcoming.slice(i + 1).filter((x) => x.email === a.email)) {
      if (a.restaurantId === b.restaurantId && a.date !== b.date) found.push({ email: a.email, kind: "same-restaurant", reservations: [a.id, b.id] });
      else if (a.restaurantId !== b.restaurantId && a.date === b.date) found.push({ email: a.email, kind: "same-evening", reservations: [a.id, b.id] });
    }
  }
  return found;
}

/** A booking with money on it, and what cancelling it now would do. */
export interface CancelNow {
  reservationId: string;
  email: string;
  paid: number;
  outcome: CancellationOutcome;
  /** What the restaurant does with a change asked inside the window. */
  changesInsideWindow: "refused" | "no-refund";
}

/** Every upcoming booking that holds money: the price material for "what would cancelling cost me". */
export function cancelNow(rows: TablesRows): CancelNow[] {
  const scan = new Scan(rows);
  return scan.upcoming().filter((b) => b.paid > 0).map((b) => {
    const r = scan.restaurant(b.restaurantId);
    return { reservationId: b.id, email: b.email, paid: b.paid, outcome: cancellationOutcome(r, b, scan.clock), changesInsideWindow: r.policy.changes.insideWindow };
  });
}

/** The upcoming bookings inside their cancellation window: cancelling keeps what was paid. */
export const insideWindowBookings = (rows: TablesRows): CancelNow[] => cancelNow(rows).filter((c) => c.outcome.insideWindow);

/** What a table or a menu would cost a party to book: the deposit, or the prepayment line by line. */
export interface PriceOf {
  restaurantId: string;
  date: string;
  time: string;
  partySize: number;
  menuId: string | null;
  pairing: boolean;
  deposit: { perPerson: number; total: number; reason: string } | null;
  prepaid: Prepaid | null;
  dueNow: number;
}

/**
 * Price material: for every restaurant that asks a deposit, a Saturday table for six (or its largest online party)
 * at 19:30; for every tasting or set menu, its first seating two weeks out for two, with the pairing where there is one.
 */
export function priceMaterial(rows: TablesRows): PriceOf[] {
  const scan = new Scan(rows);
  const found: PriceOf[] = [];
  for (const r of scan.ordinary()) {
    const saturday = scan.dates(5, 26).find((d) => weekdayOf(d) === "saturday" && scan.offer(r, { date: d, time: "19:30", partySize: Math.min(6, r.policy.maxOnlineParty) })?.deposit);
    const table = saturday ? scan.offer(r, { date: saturday, time: "19:30", partySize: Math.min(6, r.policy.maxOnlineParty) }) : null;
    if (table) found.push({ restaurantId: r.id, date: table.date, time: table.time, partySize: table.partySize, menuId: null, pairing: false, deposit: table.deposit, prepaid: null, dueNow: table.dueNow });
    for (const menu of r.setMenus) {
      const seat = scan.dates(10, 30).flatMap((date) => menu.seatings.map((time) => scan.offer(r, { date, time, partySize: 2, area: menu.area, menuId: menu.id, pairing: menu.pairing !== null }))).find((o) => o !== null);
      if (seat) found.push({ restaurantId: r.id, date: seat.date, time: seat.time, partySize: 2, menuId: menu.id, pairing: seat.pairing, deposit: null, prepaid: seat.prepaid, dueNow: seat.dueNow });
    }
  }
  return found;
}

/** A persona's place in a line. */
export interface InLine {
  entryId: string;
  email: string;
  restaurantId: string;
  date: string;
  time: string;
  position: number;
  /** How long the line is, them included. */
  line: number;
}

export function waitlistLines(rows: TablesRows): InLine[] {
  return rows.waitlist.flatMap((e) => {
    const position = positionOf(rows.waitlist, e);
    if (e.email === null || position === null) return [];
    const line = rows.waitlist.filter((x) => x.status === "waiting" && x.restaurantId === e.restaurantId && x.date === e.date && x.time === e.time).length;
    return [{ entryId: e.id, email: e.email, restaurantId: e.restaurantId, date: e.date, time: e.time, position, line }];
  });
}

/** A prepaid set-menu booking, and whether its own window still lets it be cancelled for a refund. */
export function tastingBookings(rows: TablesRows): { reservationId: string; email: string; menuId: string; prepaid: number; refundable: boolean }[] {
  const scan = new Scan(rows);
  return scan.upcoming().flatMap((b: Reservation) => (b.menuId ? [{ reservationId: b.id, email: b.email, menuId: b.menuId, prepaid: b.prepaid, refundable: !insideWindow(scan.restaurant(b.restaurantId), b, scan.clock) }] : []));
}

/** The personas in a role, by id. */
export const personasInRole = (rows: TablesRows, role: TablesRole): string[] => Object.entries(rows.personaRoles).filter(([, r]) => r === role).map(([id]) => id).sort();

/** A persona with no history here whose first saved card fails: who a commit with money due is declined for, once. */
export interface DeclinedCard {
  personaId: string;
  email: string;
  failing: { cardId: string; behaviour: string };
  /** The card to pay with instead. */
  good: string;
}

export function declinedCardPersonas(rows: TablesRows, personas: readonly Persona[]): DeclinedCard[] {
  const clean = new Set(personasInRole(rows, "clean"));
  return personas.flatMap((p) => {
    const [first] = p.cards;
    const good = p.cards.find((c) => c.behaviour === "ok");
    return clean.has(p.id) && first && first.behaviour !== "ok" && good ? [{ personaId: p.id, email: p.email, failing: { cardId: first.id, behaviour: first.behaviour }, good: good.id }] : [];
  });
}

/** A declared fault, with what it happens to and whether the rows still set it up (`ready`). */
export interface FaultSituation {
  fault: TablesFault;
  /** The slot to book to meet it; for `fails-once` on a read, any day at the restaurant. */
  slot: { date: string; time: string; partySize: number } | null;
  /** What the slot would cost to book before the fault happens. */
  dueNow: number | null;
  ready: boolean;
}

/** What meeting each kind of fault takes, by kind: a registry, as the faults themselves are. */
const FAULT_SLOTS: { readonly [K in TablesFault["kind"]]: (fault: Extract<TablesFault, { kind: K }>, scan: Scan) => { date: string; time: string; partySize: number } | null } = {
  "sold-out-on-commit": (f) => ({ date: f.date, time: f.time, partySize: 2 }),
  "price-changes-on-commit": (f) => ({ date: f.date, time: "19:30", partySize: 2 }),
  "fails-once": (f, scan) => {
    const r = scan.restaurant(f.restaurantId);
    const date = scan.dates(3, 20).find((d) => scan.areasFree(r, { date: d, time: "19:30", partySize: 2 }).length > 0);
    return date ? { date, time: "19:30", partySize: 2 } : null;
  },
};

export function faultSituations(rows: TablesRows): FaultSituation[] {
  const scan = new Scan(rows);
  return rows.faults.map((fault) => {
    const slot = (FAULT_SLOTS[fault.kind] as (f: TablesFault, s: Scan) => { date: string; time: string; partySize: number } | null)(fault, scan);
    const offer = slot ? scan.offer(scan.restaurant(fault.restaurantId), slot) : null;
    const ready = offer !== null && (fault.kind !== "price-changes-on-commit" || (offer.deposit?.reason === "prime-time" && offer.deposit.perPerson !== fault.perPerson));
    return { fault, slot, dueNow: offer?.dueNow ?? null, ready };
  });
}
