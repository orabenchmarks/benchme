import { ticketsGrid, type TicketsGrid, type TicketsSeat } from "./layout.js";
import { ticketsProblem, type TicketsProblem } from "./policy.js";
import type { TicketsScreen } from "./types.js";

/** What is taken at a showing, whoever took it. */
export interface TicketsOccupancy {
  sold: ReadonlySet<string>;
  /** Seats in a hold that has not run out. */
  held: ReadonlySet<string>;
  /** Standing places sold or held, by area code. */
  areas: Readonly<Record<string, number>>;
}

/** A showing's seats as a buyer meets them. */
export interface TicketsSeating {
  screen: TicketsScreen;
  occupancy: TicketsOccupancy;
  /** True in the last hour before the start, when wheelchair spaces and companion seats go on general sale. */
  accessReleased: boolean;
}

export const TICKETS_SEAT_STATUSES = ["free", "sold", "held", "access", "blocked"] as const;
/** `access`: free, and kept for wheelchair users and their companions. */
export type TicketsSeatStatus = (typeof TICKETS_SEAT_STATUSES)[number];

export function ticketsSeatStatus(seat: TicketsSeat, s: Pick<TicketsSeating, "occupancy" | "accessReleased">): TicketsSeatStatus {
  if (!seat.kind.sellable) return "blocked";
  if (s.occupancy.sold.has(seat.label)) return "sold";
  if (s.occupancy.held.has(seat.label)) return "held";
  return seat.kind.access && !s.accessReleased ? "access" : "free";
}

const taken = (seat: TicketsSeat, s: TicketsSeating) => s.occupancy.sold.has(seat.label) || s.occupancy.held.has(seat.label);

/** What a buyer says of the party when naming seats. */
export interface TicketsSelectionOptions {
  /** How many wheelchair users are in the party: that many wheelchair spaces may be taken. */
  wheelchairUsers?: number;
}

type Selection = { grid: TicketsGrid; seating: TicketsSeating; labels: string[]; seats: TicketsSeat[]; chosen: Set<string>; options: TicketsSelectionOptions };
type SelectionCheck = { code: string; check: (sel: Selection) => string | null };

/** The first free seat a selection would leave on its own between two taken seats, if any. */
function strandedSeat(sel: Selection): TicketsSeat | null {
  const isTaken = (seat: TicketsSeat) => sel.chosen.has(seat.label) || taken(seat, sel.seating);
  for (const seat of sel.seats) {
    for (const side of [-1, 1] as const) {
      const gap = sel.grid.beside(seat, side);
      if (!gap || isTaken(gap) || ticketsSeatStatus(gap, sel.seating) !== "free") continue;
      const beyond = sel.grid.beside(gap, side);
      if (beyond && beyond.kind.sellable && isTaken(beyond)) return gap;
    }
  }
  return null;
}

/**
 * What a set of named seats must pass, in order: each is one rule of the seating policy, and the first that fails is
 * the refusal. A rule is added here; `ticketsSelectionProblem` knows none of them by name.
 */
export const TICKETS_SELECTION_CHECKS: readonly SelectionCheck[] = [
  { code: "NO_SEATS", check: (sel) => (sel.labels.length === 0 ? "name at least one seat" : null) },
  {
    code: "UNKNOWN_SEAT",
    check: (sel) => {
      const unknown = sel.labels.filter((l) => !sel.grid.get(l));
      return unknown.length ? `no such seat here: ${unknown.join(", ")}` : null;
    },
  },
  { code: "DUPLICATE_SEAT", check: (sel) => (sel.chosen.size !== sel.labels.length ? "a seat is named twice" : null) },
  {
    code: "SEAT_NOT_FOR_SALE",
    check: (sel) => {
      const blocked = sel.seats.filter((s) => !s.kind.sellable);
      return blocked.length ? `not for sale: ${blocked.map((s) => s.label).join(", ")}` : null;
    },
  },
  {
    code: "SEAT_TAKEN",
    check: (sel) => {
      const gone = sel.seats.filter((s) => taken(s, sel.seating));
      return gone.length ? `already taken: ${gone.map((s) => s.label).join(", ")}` : null;
    },
  },
  {
    code: "RECLINER_PAIR",
    check: (sel) => {
      const split = sel.seats.find((s) => s.kind.paired && !sel.chosen.has(sel.grid.partner(s)?.label ?? ""));
      return split ? `${split.label} is half of a recliner pair, sold together with ${sel.grid.partner(split)?.label ?? "the seat beside it"}` : null;
    },
  },
  {
    code: "WHEELCHAIR_SPACE",
    check: (sel) => {
      if (sel.seating.accessReleased) return null;
      const spaces = sel.seats.filter((s) => s.kind.key === "wheelchair");
      return spaces.length > (sel.options.wheelchairUsers ?? 0) ? `${spaces.map((s) => s.label).join(", ")}: a wheelchair space is kept for a wheelchair user until the last hour before the start` : null;
    },
  },
  {
    code: "COMPANION_SEAT",
    check: (sel) => {
      if (sel.seating.accessReleased) return null;
      const alone = sel.seats.find((s) => s.kind.key === "companion" && !sel.chosen.has(sel.grid.spaceOf(s)?.label ?? ""));
      return alone ? `${alone.label} is the companion seat of wheelchair space ${sel.grid.spaceOf(alone)?.label ?? ""} and is sold only with it until the last hour before the start` : null;
    },
  },
  {
    code: "SINGLE_SEAT_GAP",
    check: (sel) => {
      const stranded = strandedSeat(sel);
      return stranded ? `that would leave seat ${stranded.label} empty on its own between taken seats` : null;
    },
  },
];

/** Why these named seats cannot be held together, or null when they can. Labels are taken in any case ("f7"). */
export function ticketsSelectionProblem(seating: TicketsSeating, labels: readonly string[], options: TicketsSelectionOptions = {}): TicketsProblem | null {
  const grid = ticketsGrid(seating.screen);
  const upper = labels.map((l) => l.trim().toUpperCase());
  const sel: Selection = { grid, seating, labels: upper, seats: upper.flatMap((l) => grid.get(l) ?? []), chosen: new Set(upper), options };
  for (const rule of TICKETS_SELECTION_CHECKS) {
    const message = rule.check(sel);
    if (message) return ticketsProblem(rule.code, message);
  }
  return null;
}

/** Every unbroken run of free seats of one tier, row by row: what a party could sit in side by side. */
export function ticketsFreeRuns(seating: TicketsSeating, tier?: string): TicketsSeat[][] {
  const runs: TicketsSeat[][] = [];
  for (const row of ticketsGrid(seating.screen).rows) {
    let run: TicketsSeat[] = [];
    for (const seat of row) {
      const last = run[run.length - 1];
      const fits = ticketsSeatStatus(seat, seating) === "free" && (tier === undefined || seat.tier === tier);
      if (fits && (!last || (last.pos + 1 === seat.pos && last.tier === seat.tier))) run.push(seat);
      else {
        if (run.length) runs.push(run);
        run = fits ? [seat] : [];
      }
    }
    if (run.length) runs.push(run);
  }
  return runs;
}

export interface TicketsTierAvailability {
  tier: string;
  name: string;
  /** Free seats (or standing places) on general sale. */
  free: number;
  /** The most free seats side by side in one row; for a standing area, its free places. */
  largestBlock: number;
}

/** What is free in each tier of a showing, cheapest tier first. */
export function ticketsTierAvailability(seating: TicketsSeating): TicketsTierAvailability[] {
  return seating.screen.tiers.map(({ code, name }) => {
    const area = seating.screen.areas.find((a) => a.tier === code);
    if (area) {
      const left = Math.max(0, area.capacity - (seating.occupancy.areas[area.code] ?? 0));
      return { tier: code, name, free: left, largestBlock: left };
    }
    const runs = ticketsFreeRuns(seating, code);
    return { tier: code, name, free: runs.reduce((n, r) => n + r.length, 0), largestBlock: runs.reduce((n, r) => Math.max(n, r.length), 0) };
  });
}

/** Free seats and standing places on general sale, in all. */
export const ticketsSeatsLeft = (seating: TicketsSeating): number => ticketsTierAvailability(seating).reduce((n, t) => n + t.free, 0);

export interface TicketsBestRequest {
  count: number;
  /** The tier to sit in; left out, the cheapest tier that seats the party together. */
  tier?: string | undefined;
  wheelchairUsers?: number | undefined;
}
/** Where a party was put: seats side by side in one row, or places in a standing area. */
export interface TicketsPlacement {
  tier: string;
  seats: string[];
  area: string | null;
}

/** The row a block is best in: two thirds back in a cinema, the front of the tier in a hall. */
const idealRow = (screen: TicketsScreen, rowIndexes: number[]): number => (screen.kind === "standard" || screen.kind === "large" ? Math.round((screen.rows.length - 1) * 0.62) : Math.min(...rowIndexes));

function bestBlock(seating: TicketsSeating, count: number, tier: string): string[] | null {
  const grid = ticketsGrid(seating.screen);
  const runs = ticketsFreeRuns(seating, tier).filter((r) => r.length >= count);
  if (runs.length === 0) return null;
  const ideal = idealRow(seating.screen, grid.seats.filter((s) => s.tier === tier).map((s) => s.rowIndex));
  let best: { labels: string[]; score: number } | null = null;
  for (const run of runs) {
    const row = grid.rows[run[0]!.rowIndex]!;
    const centre = (row[0]!.pos + row[row.length - 1]!.pos) / 2;
    for (let at = 0; at + count <= run.length; at++) {
      const block = run.slice(at, at + count);
      const labels = block.map((s) => s.label);
      // A block is only as good as the rules it passes: a split pair or a stranded seat rules it out.
      if (ticketsSelectionProblem(seating, labels)) continue;
      const score = Math.abs(block[0]!.rowIndex - ideal) * 4 + Math.abs((block[0]!.pos + block[count - 1]!.pos) / 2 - centre);
      if (!best || score < best.score) best = { labels, score };
    }
  }
  return best?.labels ?? null;
}

/** Wheelchair spaces for the party's wheelchair users, each with its companion seat where a companion comes. */
function accessPlacement(seating: TicketsSeating, count: number, users: number): TicketsPlacement | TicketsProblem {
  const grid = ticketsGrid(seating.screen);
  const companions = count - users;
  if (companions < 0 || companions > users) return ticketsProblem("NAME_THE_SEATS", "best available seats a wheelchair user with at most one companion each: name the seats for a larger party");
  const open = (seat: TicketsSeat | undefined) => !!seat && seat.kind.sellable && !taken(seat, seating);
  const spaces = grid.seats.filter((s) => s.kind.key === "wheelchair" && open(s));
  const withCompanion = spaces.filter((s) => open(grid.companionOf(s)));
  const picked = [...withCompanion.slice(0, companions), ...spaces.filter((s) => !withCompanion.slice(0, companions).includes(s))].slice(0, users);
  if (picked.length < users || withCompanion.length < companions) return ticketsProblem("NO_WHEELCHAIR_SPACE", "not enough free wheelchair spaces, with a companion seat where one is asked for, at this showing");
  const seats = picked.flatMap((space, i) => (i < companions ? [space.label, grid.companionOf(space)!.label] : [space.label]));
  return { tier: picked[0]!.tier, seats, area: null };
}

/**
 * The best places for a party that wants to be together: seats side by side in one row of the tier, near the middle
 * of a good row, leaving no single seat stranded; or standing places. It keeps the party together or says it cannot:
 * it never splits one.
 */
export function ticketsBestAvailable(seating: TicketsSeating, req: TicketsBestRequest): TicketsPlacement | TicketsProblem {
  const { screen } = seating;
  if (req.count < 1) return ticketsProblem("NO_SEATS", "ask for at least one ticket");
  if ((req.wheelchairUsers ?? 0) > 0) return accessPlacement(seating, req.count, req.wheelchairUsers ?? 0);
  if (req.tier !== undefined && !screen.tiers.some((t) => t.code === req.tier)) return ticketsProblem("UNKNOWN_TIER", `no tier "${req.tier}" here: ${screen.tiers.map((t) => t.code).join(", ")}`);
  const availability = ticketsTierAvailability(seating);
  // Left to choose, it takes the cheapest tier that seats the party together, and never one that is sold only on request.
  for (const tier of req.tier !== undefined ? [req.tier] : screen.tiers.filter((t) => !t.onRequest).map((t) => t.code)) {
    const area = screen.areas.find((a) => a.tier === tier);
    if (area) {
      if ((availability.find((t) => t.tier === tier)?.free ?? 0) >= req.count) return { tier, seats: [], area: area.code };
      continue;
    }
    const block = bestBlock(seating, req.count, tier);
    if (block) return { tier, seats: block, area: null };
  }
  const onRequest = new Set(screen.tiers.filter((t) => t.onRequest).map((t) => t.code));
  const asked = availability.filter((t) => (req.tier === undefined ? !onRequest.has(t.tier) : t.tier === req.tier));
  const free = asked.reduce((n, t) => n + t.free, 0);
  const where = req.tier !== undefined ? ` in ${req.tier}` : "";
  if (free < req.count) return ticketsProblem(free === 0 ? "SOLD_OUT" : "NOT_ENOUGH_SEATS", free === 0 ? `nothing is left${where} at this showing` : `only ${free} left${where} at this showing`);
  return ticketsProblem("CANNOT_SEAT_TOGETHER", `no ${req.count} seats together${where} without leaving a single seat on its own: ${asked.map((t) => `${t.tier} has ${t.free} free, ${t.largestBlock} at most side by side`).join("; ")}`);
}

export const ticketsIsPlacement = (found: TicketsPlacement | TicketsProblem): found is TicketsPlacement => "seats" in found;
