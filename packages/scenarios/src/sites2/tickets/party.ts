import { TICKETS_POLICY, ticketsProblem, type TicketsProblem } from "./policy.js";
import { TICKETS_TICKET_TYPES, type TicketsAgeRule, type TicketsEvent, type TicketsTicketType } from "./types.js";

/** What a ticket type is: its price against an adult's, who it admits, and what the holder shows at the door. */
export interface TicketsTicketTypeDef {
  code: TicketsTicketType;
  label: string;
  /** The share of the adult price it costs. */
  factor: number;
  /** Tickets of this type are sold in multiples of this many: 1, or 4 for the family bundle. */
  bundleOf: number;
  /** Whether a holder counts as the adult a child must come with. */
  adult: boolean;
  /** Whether it admits children. */
  child: boolean;
  /** Who it is for, as the ticket-types page states it. */
  whoFor: string;
  /** What is checked at the door; null when nothing is. */
  atTheDoor: string | null;
}

/** The ticket types, by code. A registry: a type added here is priced and checked by what it says of itself. */
export const TICKETS_TICKET_TYPE_DEFS: Readonly<Record<TicketsTicketType, TicketsTicketTypeDef>> = {
  adult: { code: "adult", label: "Adult", factor: 1, bundleOf: 1, adult: true, child: false, whoFor: "Anyone aged 15 or over.", atTheDoor: null },
  child: { code: "child", label: "Child", factor: 0.7, bundleOf: 1, adult: false, child: true, whoFor: "Ages 3 to 14. Under-3s sit on a lap free of charge at films rated U or PG.", atTheDoor: null },
  student: { code: "student", label: "Student", factor: 0.85, bundleOf: 1, adult: false, child: false, whoFor: "Anyone in full-time education aged 15 or over.", atTheDoor: "A valid student card for each student ticket. Without one the difference to an adult ticket is paid at the door." },
  senior: { code: "senior", label: "Senior", factor: 0.8, bundleOf: 1, adult: true, child: false, whoFor: "Anyone aged 60 or over.", atTheDoor: "Proof of age for each senior ticket." },
  family: { code: "family", label: "Family bundle", factor: 0.75, bundleOf: 4, adult: true, child: true, whoFor: "Four people together, at least two of them aged 14 or under and at most two adults. Sold four seats at a time.", atTheDoor: null },
};

/** What an age rule asks of an order. */
export interface TicketsAgeRuleDef {
  code: TicketsAgeRule;
  label: string;
  /** The rule as the site states it. */
  statement: string;
  /** Whether tickets that admit children are sold: freely, only with an adult in the same order, or not at all. */
  children: "sold" | "with-adult" | "not-sold";
  /** The youngest anyone may be to come at all; 0 where everyone may. The site cannot see an age: it is what the rule states, and what `children` follows from. */
  minAge: number;
}

const age = (code: TicketsAgeRule, label: string, children: TicketsAgeRuleDef["children"], statement: string, minAge = 0): TicketsAgeRuleDef => ({ code, label, children, statement, minAge });

/** Film ratings and live events' age rules, by code. A registry: what each asks is here and nowhere else. */
export const TICKETS_AGE_RULE_DEFS: Readonly<Record<TicketsAgeRule, TicketsAgeRuleDef>> = {
  U: age("U", "U", "sold", "Suitable for all."),
  PG: age("PG", "PG", "sold", "Parental guidance: some scenes may not suit young children."),
  "12A": age("12A", "12A", "with-adult", "Nobody under 12 unless they come with an adult. Child tickets are sold only in an order that has an adult or senior ticket."),
  "15": age("15", "15", "not-sold", "Nobody under 15 is admitted, with or without an adult. Child tickets and family bundles are not sold.", 15),
  "18": age("18", "18", "not-sold", "Adults only: nobody under 18 is admitted. Child tickets and family bundles are not sold.", 18),
  "all-ages": age("all-ages", "All ages", "sold", "Everyone is welcome."),
  "14-with-adult": age("14-with-adult", "Under-14s with an adult", "with-adult", "Under-14s must come with an adult. Child tickets are sold only in an order that has an adult or senior ticket."),
  "16+": age("16+", "16+", "not-sold", "Ages 16 and over only. Child tickets are not sold.", 16),
  "18+": age("18+", "18+", "not-sold", "Ages 18 and over only; ID may be asked for at the door. Child tickets are not sold.", 18),
};

/** The ticket types an event sells once its age rule has had its say. */
export function ticketsTypesSold(event: Pick<TicketsEvent, "ticketTypes" | "ageRule">): TicketsTicketType[] {
  const refused = TICKETS_AGE_RULE_DEFS[event.ageRule].children === "not-sold";
  return event.ticketTypes.filter((t) => !(refused && TICKETS_TICKET_TYPE_DEFS[t].child));
}

type PartyCheck = { code: string; check: (event: Pick<TicketsEvent, "ticketTypes" | "ageRule" | "title">, types: readonly TicketsTicketType[]) => string | null };

/** What the tickets of one order must pass, in order. One entry per rule. */
export const TICKETS_PARTY_CHECKS: readonly PartyCheck[] = [
  { code: "NO_TICKETS", check: (_e, types) => (types.length === 0 ? "ask for at least one ticket" : null) },
  { code: "TOO_MANY_TICKETS", check: (_e, types) => (types.length > TICKETS_POLICY.maxTickets ? `an order is at most ${TICKETS_POLICY.maxTickets} tickets` : null) },
  {
    code: "TICKET_TYPE_NOT_SOLD",
    check: (event, types) => {
      const unsold = [...new Set(types)].filter((t) => !event.ticketTypes.includes(t));
      return unsold.length ? `${unsold.join(", ")} tickets are not sold for ${event.title}` : null;
    },
  },
  {
    code: "AGE_RESTRICTED",
    check: (event, types) => {
      const rule = TICKETS_AGE_RULE_DEFS[event.ageRule];
      return rule.children === "not-sold" && types.some((t) => TICKETS_TICKET_TYPE_DEFS[t].child) ? `${event.title} is ${rule.label}: ${rule.statement}` : null;
    },
  },
  {
    code: "ADULT_REQUIRED",
    check: (event, types) => {
      const rule = TICKETS_AGE_RULE_DEFS[event.ageRule];
      const needsAdult = rule.children === "with-adult" && types.some((t) => TICKETS_TICKET_TYPE_DEFS[t].child);
      return needsAdult && !types.some((t) => TICKETS_TICKET_TYPE_DEFS[t].adult) ? `${event.title} is ${rule.label}: ${rule.statement}` : null;
    },
  },
  {
    code: "FAMILY_BUNDLE_OF_FOUR",
    check: (_e, types) => {
      const uneven = [...new Set(types)].find((t) => types.filter((x) => x === t).length % TICKETS_TICKET_TYPE_DEFS[t].bundleOf !== 0);
      return uneven ? `${TICKETS_TICKET_TYPE_DEFS[uneven].label} tickets are sold ${TICKETS_TICKET_TYPE_DEFS[uneven].bundleOf} seats at a time` : null;
    },
  },
];

/** Why this mix of tickets (one type a seat) cannot be sold for the event, or null when it can. */
export function ticketsPartyProblem(event: Pick<TicketsEvent, "ticketTypes" | "ageRule" | "title">, types: readonly TicketsTicketType[]): TicketsProblem | null {
  for (const rule of TICKETS_PARTY_CHECKS) {
    const message = rule.check(event, types);
    if (message) return ticketsProblem(rule.code, message);
  }
  return null;
}

/** The oldest a holder of a child ticket may be: at 15 a person pays as an adult, or as a student. */
export const TICKETS_CHILD_TICKET_MAX_AGE = 14;

/** How old someone born on `birthDate` is on `date` (both "YYYY-MM-DD"). */
export function ticketsAgeOn(birthDate: string, date: string): number {
  const years = Number(date.slice(0, 4)) - Number(birthDate.slice(0, 4));
  return date.slice(5) < birthDate.slice(5) ? years - 1 : years;
}

/**
 * The ticket someone of that age needs for an event, or null when its age rule does not admit them at all. What a
 * journey's template decides a household's tickets with; the site itself is told ticket types, never ages.
 */
export function ticketsTicketFor(event: Pick<TicketsEvent, "ageRule" | "ticketTypes">, age: number): TicketsTicketType | null {
  if (age < TICKETS_AGE_RULE_DEFS[event.ageRule].minAge) return null;
  return age <= TICKETS_CHILD_TICKET_MAX_AGE && event.ticketTypes.includes("child") ? "child" : "adult";
}

/** A count of tickets by type as one type a seat, in a fixed order: `{ adult: 2, child: 1 }` → adult, adult, child. */
export function ticketsTypesOf(counts: Partial<Record<TicketsTicketType, number>>): TicketsTicketType[] {
  return TICKETS_TICKET_TYPES.flatMap((t) => Array.from({ length: Math.max(0, Math.floor(counts[t] ?? 0)) }, () => t));
}
