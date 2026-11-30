import { usd } from "../../cuj-v2/world.js";
import { stayRefusal, type StaysInventory } from "./availability.js";
import { addDays } from "./dates.js";
import { planOf, priceStay, propertyOf, refused, type StaysCatalog, type StaysGuest, type StaysRefusal, type StaysRequest, type StaysRuled, type StaysUplift } from "./pricing.js";
import type { StaysBooking, StaysCancellation, StaysPrice } from "./types.js";

/** What cancelling a booking today comes to. */
export interface StaysCancelOutcome {
  /** What goes back to the guest, and what the property keeps: together, the booking's total. */
  refund: number;
  kept: number;
  /** Which part of the rule decided: everything back, all but the first night, half, or nothing. */
  tier: "full" | "first-night" | "half" | "none";
}

type Cancelled = Pick<StaysBooking, "checkIn" | "total" | "price">;
type CancelRule<K extends StaysCancellation["kind"]> = {
  /** The last day the rule's better terms hold, or null when it has none. */
  deadline(rule: Extract<StaysCancellation, { kind: K }>, checkIn: string): string | null;
  outcome(rule: Extract<StaysCancellation, { kind: K }>, booking: Cancelled, today: string): StaysCancelOutcome;
  /** The rule as the property and policy pages state it, for a stay beginning on `checkIn`. */
  terms(rule: Extract<StaysCancellation, { kind: K }>, checkIn: string): string;
};

const split = (total: number, kept: number, tier: StaysCancelOutcome["tier"]): StaysCancelOutcome => {
  const held = usd(Math.min(total, Math.max(0, kept)));
  return { refund: usd(total - held), kept: held, tier };
};

/**
 * One rule per kind of cancellation terms (Strategy): a kind is added here and in the type, and nothing that cancels,
 * quotes a refund or prints the terms changes. Every rule reads the world's today, handed in, never the wall clock.
 */
const CANCELLATION: { [K in StaysCancellation["kind"]]: CancelRule<K> } = {
  "free-until": {
    deadline: (rule, checkIn) => addDays(checkIn, -rule.days),
    outcome: (rule, b, today) => (today <= addDays(b.checkIn, -rule.days) ? split(b.total, 0, "full") : split(b.total, b.price.nights[0]?.rate ?? 0, "first-night")),
    terms: (rule, checkIn) => `Free cancellation until ${addDays(checkIn, -rule.days)}. After that, the first night is charged.`,
  },
  "half-until": {
    deadline: (rule, checkIn) => addDays(checkIn, -rule.days),
    outcome: (rule, b, today) => (today <= addDays(b.checkIn, -rule.days) ? split(b.total, usd(b.total / 2), "half") : split(b.total, b.total, "none")),
    terms: (rule, checkIn) => `Cancel by ${addDays(checkIn, -rule.days)} for half back. After that, nothing is refunded.`,
  },
  "non-refundable": {
    deadline: () => null,
    outcome: (_rule, b) => split(b.total, b.total, "none"),
    terms: () => "Non-refundable: cancelling gives nothing back, and the dates and room cannot be changed.",
  },
};

const ruleFor = <K extends StaysCancellation["kind"]>(rule: Extract<StaysCancellation, { kind: K }>): CancelRule<K> => CANCELLATION[rule.kind] as CancelRule<K>;

/** The last day a booking's better cancellation terms hold (and a change is free), or null for terms with no such day. */
export const cancellationDeadline = (rule: StaysCancellation, checkIn: string): string | null => ruleFor(rule).deadline(rule, checkIn);
/** The cancellation terms in words, for a stay beginning on `checkIn`. */
export const cancellationTerms = (rule: StaysCancellation, checkIn: string): string => ruleFor(rule).terms(rule, checkIn);
/** Whether a stay beginning on `checkIn` can still be cancelled today for everything back. */
export const freeToCancel = (rule: StaysCancellation, checkIn: string, today: string): boolean => rule.kind === "free-until" && today <= addDays(checkIn, -rule.days);

type Held = Pick<StaysBooking, "id" | "status" | "checkIn">;

/** Why a booking cannot be cancelled at all: it already is, or the stay has begun. */
export function cancelRefusal(booking: Held, today: string): StaysRefusal | null {
  if (booking.status === "cancelled") return { code: "ALREADY_CANCELLED", message: `booking ${booking.id} is already cancelled` };
  if (booking.status === "completed" || today > booking.checkIn) return { code: "STAY_STARTED", message: `booking ${booking.id} began on ${booking.checkIn}: a stay that has begun cannot be cancelled here` };
  return null;
}

/** What cancelling `booking` today gives back, under its rate plan's rule. */
export function cancellationOutcome(rule: StaysCancellation, booking: Cancelled, today: string): StaysCancelOutcome {
  return ruleFor(rule).outcome(rule, booking, today);
}

/** What a guest may change on a booking: its dates, its room (within the same property), or both. */
export interface StaysChange {
  checkIn?: string | undefined;
  checkOut?: string | undefined;
  roomId?: string | undefined;
}

export interface StaysChangeQuote {
  /** The booking as it would be. */
  request: StaysRequest;
  price: StaysPrice;
  currentTotal: number;
  /** The new total less the current one: negative when the new stay costs less. */
  difference: number;
  /** Charged for a change made after the booking's free-change deadline; 0 before it. */
  changeFee: number;
  /** What the change costs in all: charged when positive, refunded when negative. */
  amountDue: number;
  /** The booking's promo code does not apply to the new stay and was left off its price. */
  promoDropped: boolean;
}

/** Why a booking cannot be changed at all: its status, its terms, or its stay has begun. */
export function changeRefusal(booking: Held, rule: StaysCancellation, today: string): StaysRefusal | null {
  if (booking.status !== "confirmed") return { code: "NOT_CHANGEABLE", message: `booking ${booking.id} is ${booking.status}: only a confirmed booking can be changed` };
  if (rule.kind === "non-refundable") return { code: "CHANGE_NOT_ALLOWED", message: "a non-refundable booking cannot be changed" };
  if (today >= booking.checkIn) return { code: "STAY_STARTED", message: `booking ${booking.id} begins on ${booking.checkIn}: changes close the day before check-in` };
  return null;
}

/**
 * What changing a booking's dates or room comes to: the new stay priced as a new booking would be today (same rate
 * plan, party and extras), against what the booking cost. A change is free up to the booking's cancellation deadline
 * and costs the property's late-change fee after it. The booking's promo code is kept while it still applies.
 *
 * `inventory` must not count the booking's own nights: the room it holds is free for it to move within.
 */
export function quoteChange(catalog: StaysCatalog, inventory: StaysInventory, booking: StaysBooking, change: StaysChange, guest: StaysGuest, today: string, uplift?: StaysUplift): StaysRuled<StaysChangeQuote> {
  const property = propertyOf(catalog, booking.stayId);
  const plan = property && planOf(property, booking.ratePlan);
  if (!property || !plan) return refused("UNKNOWN_STAY", `there is no stay ${booking.stayId}`);
  const no = changeRefusal(booking, plan.cancellation, today);
  if (no) return { ok: false, refusal: no };
  const request: StaysRequest = {
    stayId: booking.stayId,
    roomId: change.roomId ?? booking.roomId,
    ratePlan: booking.ratePlan,
    checkIn: change.checkIn ?? booking.checkIn,
    checkOut: change.checkOut ?? booking.checkOut,
    adults: booking.adults,
    children: booking.children,
    pets: booking.pets,
    extras: booking.extras,
    promoCode: booking.promoCode,
  };
  if (request.roomId === booking.roomId && request.checkIn === booking.checkIn && request.checkOut === booking.checkOut) return refused("NO_CHANGE", "that is the booking as it already is");
  const unfit = stayRefusal(catalog, inventory, request, today);
  if (unfit) return { ok: false, refusal: unfit };
  let price = priceStay(catalog, request, guest, today, uplift);
  let promoDropped = false;
  if (!price.ok && price.refusal.code.startsWith("PROMO_")) {
    request.promoCode = null;
    promoDropped = true;
    price = priceStay(catalog, request, guest, today, uplift);
  }
  if (!price.ok) return price;
  const deadline = cancellationDeadline(plan.cancellation, booking.checkIn);
  const changeFee = deadline !== null && today <= deadline ? 0 : property.lateChangeFee;
  const difference = usd(price.value.total - booking.total);
  return { ok: true, value: { request, price: price.value, currentTotal: booking.total, difference, changeFee, amountDue: usd(difference + changeFee), promoDropped } };
}
