import type { TicketsScreen } from "./types.js";

/**
 * What a place in a row is. A registry, not a switch: a kind added here is drawn, priced and sold by what it says of
 * itself, and no rule names a kind.
 */
export interface TicketsSeatKind {
  /** The character a row's `seats` holds for it. */
  code: string;
  key: "standard" | "premium" | "recliner" | "wheelchair" | "companion" | "restricted" | "blocked" | "aisle";
  label: string;
  /** False for an aisle: no seat, no number, and it parts the seats either side. */
  seat: boolean;
  /** False for a seat that is never sold (removed, broken, behind a desk). */
  sellable: boolean;
  /** The tier a seat of this kind is priced in, when it is not its row's. */
  tier: string | null;
  /** Kept for wheelchair users and their companions until shortly before the start. */
  access: boolean;
  /** Sold two at a time: a seat of this kind goes with the one beside it. */
  paired: boolean;
}

const kind = (code: string, key: TicketsSeatKind["key"], label: string, more: Partial<TicketsSeatKind> = {}): TicketsSeatKind => ({ code, key, label, seat: true, sellable: true, tier: null, access: false, paired: false, ...more });

export const TICKETS_SEAT_KINDS: Readonly<Record<string, TicketsSeatKind>> = {
  s: kind("s", "standard", "Standard seat"),
  p: kind("p", "premium", "Premium seat", { tier: "premium" }),
  r: kind("r", "recliner", "Recliner, sold as a pair", { tier: "recliner", paired: true }),
  w: kind("w", "wheelchair", "Wheelchair space", { access: true }),
  c: kind("c", "companion", "Companion seat beside a wheelchair space", { access: true }),
  v: kind("v", "restricted", "Restricted view", { tier: "restricted" }),
  x: kind("x", "blocked", "Not for sale", { sellable: false }),
  _: kind("_", "aisle", "Aisle", { seat: false, sellable: false }),
};

export const ticketsSeatKind = (code: string): TicketsSeatKind => {
  const found = TICKETS_SEAT_KINDS[code];
  if (!found) throw new Error(`no seat kind "${code}"`);
  return found;
};

/** One seat of a screen, placed. */
export interface TicketsSeat {
  /** "F7": the row and the seat's number in it. */
  label: string;
  row: string;
  rowIndex: number;
  n: number;
  /** Its place in the row's string, aisles counted: two seats are side by side when their places differ by one. */
  pos: number;
  kind: TicketsSeatKind;
  tier: string;
  section: string;
}

/**
 * A screen's seats as the rules read them: every seat by label, who sits beside whom (an aisle parts two seats),
 * which recliner goes with which, and which companion seat belongs to which wheelchair space.
 */
export interface TicketsGrid {
  readonly seats: readonly TicketsSeat[];
  readonly rows: readonly (readonly TicketsSeat[])[];
  get(label: string): TicketsSeat | undefined;
  /** The seat one place to the left (-1) or right (+1); undefined at an aisle or the row's end. */
  beside(seat: TicketsSeat, side: -1 | 1): TicketsSeat | undefined;
  /** The other recliner of a pair; undefined for a seat that is not sold in pairs. */
  partner(seat: TicketsSeat): TicketsSeat | undefined;
  /** A companion seat's wheelchair space. */
  spaceOf(companion: TicketsSeat): TicketsSeat | undefined;
  /** A wheelchair space's companion seat. */
  companionOf(space: TicketsSeat): TicketsSeat | undefined;
}

const grids = new WeakMap<TicketsScreen, TicketsGrid>();

/** The grid of a screen. Built once per screen object: a layout does not change. */
export function ticketsGrid(screen: TicketsScreen): TicketsGrid {
  const cached = grids.get(screen);
  if (cached) return cached;
  const rows: TicketsSeat[][] = screen.rows.map((r, rowIndex) => {
    const out: TicketsSeat[] = [];
    let n = 0;
    [...r.seats].forEach((code, pos) => {
      const k = ticketsSeatKind(code);
      if (!k.seat) return;
      n += 1;
      out.push({ label: `${r.row}${n}`, row: r.row, rowIndex, n, pos, kind: k, tier: k.tier ?? r.tier, section: r.section });
    });
    return out;
  });
  const seats = rows.flat();
  const byLabel = new Map(seats.map((s) => [s.label, s]));
  const byPlace = new Map(seats.map((s) => [`${s.rowIndex}:${s.pos}`, s]));
  const beside = (seat: TicketsSeat, side: -1 | 1) => byPlace.get(`${seat.rowIndex}:${seat.pos + side}`);

  // Recliners pair off from the left of each unbroken run of them: (1,2), (3,4) …
  const partners = new Map<string, TicketsSeat>();
  for (const row of rows) {
    let run: TicketsSeat[] = [];
    const close = () => {
      for (let i = 0; i + 1 < run.length; i += 2) {
        partners.set(run[i]!.label, run[i + 1]!);
        partners.set(run[i + 1]!.label, run[i]!);
      }
      run = [];
    };
    for (const seat of row) {
      const last = run[run.length - 1];
      if (seat.kind.paired && (!last || last.pos + 1 === seat.pos)) run.push(seat);
      else {
        close();
        if (seat.kind.paired) run.push(seat);
      }
    }
    close();
  }

  const neighbourOfKind = (seat: TicketsSeat, key: TicketsSeatKind["key"]) => [beside(seat, -1), beside(seat, 1)].find((s) => s?.kind.key === key);
  const grid: TicketsGrid = {
    seats,
    rows,
    get: (label) => byLabel.get(label.trim().toUpperCase()),
    beside,
    partner: (seat) => partners.get(seat.label),
    spaceOf: (companion) => (companion.kind.key === "companion" ? neighbourOfKind(companion, "wheelchair") : undefined),
    companionOf: (space) => (space.kind.key === "wheelchair" ? neighbourOfKind(space, "companion") : undefined),
  };
  grids.set(screen, grid);
  return grid;
}

/** Seat labels in the order a ticket lists them: by row from the front, then by number. */
export function ticketsSortSeats(grid: TicketsGrid, labels: readonly string[]): string[] {
  const place = (label: string) => {
    const s = grid.get(label);
    return s ? s.rowIndex * 1000 + s.n : Number.MAX_SAFE_INTEGER;
  };
  return [...labels].sort((a, b) => place(a) - place(b) || a.localeCompare(b));
}
