import {
  TICKETS_AGE_RULE_DEFS,
  TICKETS_POLICY,
  TICKETS_SEAT_KINDS,
  TICKETS_TICKET_TYPE_DEFS,
  ticketsBandDef,
  ticketsGrid,
  ticketsHasStarted,
  ticketsSeatStatus,
  ticketsSeatsLeft,
  ticketsTierAvailability,
  ticketsTypesSold,
  ticketsUnitPrice,
  type TicketsBand,
  type TicketsEvent,
  type TicketsExtra,
  type TicketsSeat,
  type TicketsSeating,
  type TicketsShowing,
  type TicketsShowingChange,
  type TicketsTicketType,
  type TicketsVenue,
} from "@benchme/scenarios";

/**
 * What the doors answer with, built from the seeded rows and the rules: pure functions, so REST, the tools and
 * (phase B) the pages show one thing. Field names here are the contract with the corpus.
 */

export type ShowtimeStatus = "on-sale" | "sold-out" | "cancelled" | "started";

export interface ShowtimeView {
  id: string;
  eventId: string;
  title: string;
  kind: TicketsEvent["kind"];
  ageRule: string;
  runtimeMinutes: number;
  venue: { id: string; name: string; city: string; neighbourhood: string };
  screen: string;
  date: string;
  time: string;
  doorsTime: string;
  format: TicketsShowing["format"];
  language: string;
  subtitles: string | null;
  access: TicketsShowing["access"];
  band: TicketsBand;
  bandLabel: string;
  /** The cheapest adult ticket on general sale, the time of the showing counted. */
  adultFrom: number;
  /** The same for a Reel Club member, where the showing has a member price; else null. */
  memberFrom: number | null;
  status: ShowtimeStatus;
  /** Set when the showing was cancelled or moved: what happened, and for a moved one where it was before. */
  change: TicketsShowingChange | null;
  seatsLeft: number;
}

/** A showing as it stands now: its seeded row, what is taken, and the band it is priced in (a declared fault may have moved it). */
export interface ShowingNow {
  showing: TicketsShowing;
  seating: TicketsSeating;
  band: TicketsBand;
}

const statusOf = (now: ShowingNow, clock: string, left: number): ShowtimeStatus => (now.showing.status === "cancelled" ? "cancelled" : ticketsHasStarted(now.showing, clock) ? "started" : left === 0 ? "sold-out" : "on-sale");
const generalTiers = (venue: TicketsVenue, showing: TicketsShowing) => (venue.screens.find((s) => s.id === showing.screenId)?.tiers ?? []).filter((t) => !t.onRequest).map((t) => t.code);

export function showtimeView(now: ShowingNow, event: TicketsEvent, venue: TicketsVenue, clock: string): ShowtimeView {
  const { showing, band } = now;
  const left = showing.status === "cancelled" ? 0 : ticketsSeatsLeft(now.seating);
  const from = (member: boolean) => Math.min(...generalTiers(venue, showing).map((tier) => ticketsUnitPrice(showing, tier, "adult", { band, member })));
  return {
    id: showing.id,
    eventId: event.id,
    title: event.title,
    kind: event.kind,
    ageRule: event.ageRule,
    runtimeMinutes: event.runtimeMinutes,
    venue: { id: venue.id, name: venue.name, city: venue.city, neighbourhood: venue.neighbourhood },
    screen: now.seating.screen.name,
    date: showing.date,
    time: showing.time,
    doorsTime: showing.doorsTime,
    format: showing.format,
    language: event.language,
    subtitles: event.subtitles,
    access: showing.access,
    band,
    bandLabel: ticketsBandDef(band).label,
    adultFrom: from(false),
    memberFrom: showing.memberSaving === null ? null : from(true),
    status: statusOf(now, clock, left),
    change: showing.change,
    seatsLeft: left,
  };
}

/** Seat numbers as ranges: [1, 2, 3, 7] → "1-3,7". Compact, and nothing to count along. */
export function ranges(numbers: readonly number[]): string {
  const out: string[] = [];
  const sorted = [...numbers].sort((a, b) => a - b);
  for (let i = 0; i < sorted.length; i++) {
    let j = i;
    while (sorted[j + 1] === (sorted[j] as number) + 1) j++;
    out.push(i === j ? String(sorted[i]) : `${sorted[i]}-${sorted[j]}`);
    i = j;
  }
  return out.join(",");
}

export interface SeatMapView {
  showing: ShowtimeView;
  /** What each character of a row's `layout` is. */
  legend: Record<string, string>;
  /** Front row first. A row's seats are numbered from 1 along `layout`, skipping `_`; a seat's label is the row and its number ("F7"). */
  rows: { row: string; section: string; tier: string; layout: string; free: string; taken: string; kept: string }[];
  areas: { code: string; name: string; tier: string; capacity: number; free: number }[];
  /** By tier, cheapest first: what is free, and what each ticket type sold for the event costs there. */
  tiers: { tier: string; name: string; onRequest: boolean; free: number; largestBlock: number; prices: Partial<Record<TicketsTicketType, number>>; memberPrices: Partial<Record<TicketsTicketType, number>> | null }[];
  wheelchairSpaces: { space: string; companion: string | null; status: string }[];
  bookingFee: { perTicket: number; cap: number };
  /** The supplement on each ticket of a flexible order; null where the flexible fare is not sold. */
  flexSupplement: number | null;
  extras: { code: string; name: string; detail: string; price: number; per: TicketsExtra["per"] }[];
  maxTickets: number;
  holdMinutes: number;
}

export function seatMapView(now: ShowingNow, event: TicketsEvent, venue: TicketsVenue, extras: readonly TicketsExtra[], clock: string): SeatMapView {
  const { showing, seating, band } = now;
  const screen = seating.screen;
  const grid = ticketsGrid(screen);
  const sold = ticketsTypesSold(event);
  const availability = ticketsTierAvailability(seating);
  const prices = (tier: string, member: boolean) => Object.fromEntries(sold.map((t) => [t, ticketsUnitPrice(showing, tier, t, { band, member })]));
  const numbered = (seats: readonly TicketsSeat[], statuses: readonly string[]) => ranges(seats.filter((s) => statuses.includes(ticketsSeatStatus(s, seating))).map((s) => s.n));
  return {
    showing: showtimeView(now, event, venue, clock),
    legend: Object.fromEntries(Object.values(TICKETS_SEAT_KINDS).map((k) => [k.code, k.label])),
    rows: screen.rows.map((r, i) => ({ row: r.row, section: r.section, tier: r.tier, layout: r.seats, free: numbered(grid.rows[i]!, ["free"]), taken: numbered(grid.rows[i]!, ["sold", "held"]), kept: numbered(grid.rows[i]!, ["access"]) })),
    areas: screen.areas.map((a) => ({ code: a.code, name: a.name, tier: a.tier, capacity: a.capacity, free: Math.max(0, a.capacity - (seating.occupancy.areas[a.code] ?? 0)) })),
    tiers: screen.tiers.map((t) => {
      const a = availability.find((x) => x.tier === t.code)!;
      return { tier: t.code, name: t.name, onRequest: t.onRequest ?? false, free: a.free, largestBlock: a.largestBlock, prices: prices(t.code, false), memberPrices: showing.memberSaving === null ? null : prices(t.code, true) };
    }),
    wheelchairSpaces: grid.seats.filter((s) => s.kind.key === "wheelchair").map((s) => ({ space: s.label, companion: grid.companionOf(s)?.label ?? null, status: ticketsSeatStatus(s, seating) })),
    bookingFee: TICKETS_POLICY.bookingFee[venue.kind],
    flexSupplement: venue.kind === "cinema" ? TICKETS_POLICY.flexSupplement : null,
    extras: venue.extras.flatMap((code) => extras.filter((e) => e.code === code)).map((e) => ({ code: e.code, name: e.name, detail: e.detail, price: e.code === "parking" && venue.parking ? venue.parking.price : e.price, per: e.per })),
    maxTickets: TICKETS_POLICY.maxTickets,
    holdMinutes: TICKETS_POLICY.holdMinutes,
  };
}

export interface EventDetail extends TicketsEvent {
  ageLabel: string;
  ageStatement: string;
  /** The ticket types sold for it, with who each is for and what is checked at the door. */
  ticketTypeDetails: { type: TicketsTicketType; label: string; share: number; whoFor: string; atTheDoor: string | null }[];
  /** Where it is on from now, venue by venue. */
  venues: { id: string; name: string; city: string; showings: number; firstDate: string; lastDate: string }[];
}

export function eventDetail(event: TicketsEvent, venues: EventDetail["venues"]): EventDetail {
  const rule = TICKETS_AGE_RULE_DEFS[event.ageRule];
  return {
    ...event,
    ageLabel: rule.label,
    ageStatement: rule.statement,
    ticketTypeDetails: ticketsTypesSold(event).map((t) => {
      const def = TICKETS_TICKET_TYPE_DEFS[t];
      return { type: t, label: def.label, share: def.factor, whoFor: def.whoFor, atTheDoor: def.atTheDoor };
    }),
    venues,
  };
}

/** A venue without its seat maps: a list's item, and the head of a venue's page. */
export const venueSummary = ({ screens, ...venue }: TicketsVenue) => ({ ...venue, screens: screens.map((s) => ({ id: s.id, name: s.name, kind: s.kind, seats: ticketsGrid(s).seats.filter((x) => x.kind.sellable).length, standing: s.areas.reduce((n, a) => n + a.capacity, 0), wheelchairSpaces: ticketsGrid(s).seats.filter((x) => x.kind.key === "wheelchair").length })) });
export type VenueView = ReturnType<typeof venueSummary>;
