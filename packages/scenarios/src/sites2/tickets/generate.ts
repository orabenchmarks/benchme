import type { Persona } from "../../cuj-v2/personas.js";
import type { World } from "../../cuj-v2/world.js";
import { shuffle, substream } from "../../prng.js";
import { siteGenerator } from "../registry.js";
import { TICKETS_EXTRAS, TICKETS_HELP } from "./content.js";
import { ticketsEvents } from "./generate-events.js";
import { ticketsFilmRuns, ticketsFilmShowings } from "./generate-films.js";
import { TICKETS_ROLE_HISTORIES } from "./generate-history-roles.js";
import { TicketsHistory } from "./generate-history.js";
import { ticketsLiveShowings } from "./generate-live.js";
import { ticketsPersonaRoles, ticketsPersonasIn } from "./generate-roles.js";
import { ticketsSellSeats } from "./generate-sales.js";
import { ticketsVenues } from "./generate-venues.js";
import { ticketsGrid } from "./layout.js";
import { TICKETS_POLICY } from "./policy.js";
import { TICKETS_ROLES, type TicketsFault, type TicketsRows, type TicketsShowing } from "./types.js";

/**
 * The declared faults: three of each kind, each on a showing of its own that no history and no planted situation
 * uses, so a `recover` journey written against one meets it exactly once and nobody else's journey meets it at all.
 */
function declareFaults(seed: number, h: TicketsHistory): TicketsFault[] {
  const rng = substream(seed, "tickets:faults");
  const roomy = (s: TicketsShowing) => s.sold.length < 0.55 * ticketsGrid(h.booker.venue(s).screens.find((x) => x.id === s.screenId)!).seats.length;
  const evening = (s: TicketsShowing) => h.dayOf(s) >= 2 && h.dayOf(s) <= 12 && s.time >= "17:00" && s.time <= "20:45" && roomy(s);
  const cities = new Set<string>();
  /** The first candidate in the seed's order, in a city the faults have not used yet where one is left. */
  const take = (candidates: TicketsShowing[]): TicketsShowing => {
    const list = shuffle(rng, candidates);
    const found = list.find((s) => !cities.has(s.city)) ?? list[0];
    if (!found) throw new Error("tickets: no showing left to declare a fault on");
    cities.add(found.city);
    h.booker.reserved.add(found.id);
    return found;
  };
  const film = (fits: (s: TicketsShowing) => boolean = () => true) => take(h.open("film", (s) => evening(s) && fits(s)));
  const live = (fits: (s: TicketsShowing) => boolean = () => true) => take(h.open("live", (s) => h.dayOf(s) >= 3 && roomy(s) && fits(s)));
  const laterNight = (s: TicketsShowing) => h.open("live", (x) => x.eventId === s.eventId && x.venueId === s.venueId && x.date > s.date).length > 0;
  const fault = (kind: TicketsFault["kind"], at: TicketsFault["at"], showing: TicketsShowing, more: Partial<TicketsFault> = {}): TicketsFault => ({ key: `${kind}:${at}:${showing.id}`, kind, at, showingId: showing.id, ...more });
  // A weekday evening that is neither the members' night nor already at its dearest: the price that can still go up.
  const plain = (s: TicketsShowing) => s.band === "standard" && s.memberSaving === null;
  return [
    fault("sold-out-on-commit", "buy_tickets", film(), { scope: "seats" }),
    fault("sold-out-on-commit", "buy_tickets", film(), { scope: "seats" }),
    fault("sold-out-on-commit", "buy_tickets", live(laterNight), { scope: "showing" }),
    fault("price-changes-on-commit", "buy_tickets", film(plain), { band: "peak" }),
    fault("price-changes-on-commit", "buy_tickets", film(plain), { band: "peak" }),
    fault("price-changes-on-commit", "buy_tickets", live((s) => s.band === "standard"), { band: "gala" }),
    fault("fails-once", "get_seat_map", film()),
    fault("fails-once", "buy_tickets", film()),
    fault("fails-once", "hold_seats", live()),
  ];
}

/** Two changes operations made that are in nobody's history: a cancelled film showing and a moved live night, for a question about what is still on. */
function spareChanges(seed: number, h: TicketsHistory): void {
  const rng = substream(seed, "tickets:operations");
  const film = shuffle(rng, h.open("film", (s) => h.dayOf(s) >= 2 && s.time >= "17:00"))[0];
  if (film) h.cancel(film, "The screen is closed for the evening for urgent repairs.");
  shuffle(rng, h.open("live", (s) => h.dayOf(s) >= 3 && h.dayOf(s) <= 12)).some((s) => h.reschedule(s, "A performer's travel was disrupted; the performance has moved to a later evening. Tickets stay valid for the new date."));
}

/**
 * Orrowen's rows for a seed: the venues, what is on, three weeks of showings with their seats as the public has
 * left them, the personas' histories by role, and the declared faults. Every part draws from streams of its own
 * (`tickets:…`), so no other site's rows move it and it moves none.
 */
export function ticketsRows(seed: number, world: World, personas: readonly Persona[]): TicketsRows {
  const venues = ticketsVenues(seed);
  const events = ticketsEvents(seed);
  const runs = ticketsFilmRuns(seed, events.filter((e) => e.kind === "film"));
  const showings = [...ticketsFilmShowings(seed, venues.filter((v) => v.kind === "cinema"), runs, world.today), ...ticketsLiveShowings(seed, venues, world.today)];
  const planted = ticketsSellSeats(seed, venues, showings, runs, world.today);
  const personaRoles = ticketsPersonaRoles(seed, personas);
  const history = new TicketsHistory({ seed, today: world.today, venues, events, showings, runs, extras: TICKETS_EXTRAS, reserved: [...planted.premiumOnly, ...planted.gapOnly, ...planted.soldOut] });
  for (const role of TICKETS_ROLES) {
    ticketsPersonasIn(personaRoles, role).forEach((id, nth) => TICKETS_ROLE_HISTORIES[role](history, personas.find((p) => p.id === id) as Persona, nth));
  }
  spareChanges(seed, history);
  const faults = declareFaults(seed, history);
  showings.sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time) || a.id.localeCompare(b.id));
  return { policy: TICKETS_POLICY, venues, events, showings, extras: [...TICKETS_EXTRAS], help: [...TICKETS_HELP], orders: history.booker.orders, memberships: history.memberships, faults, personaRoles };
}

export const ticketsSite = siteGenerator("tickets", (seed, { world, personas }) => ticketsRows(seed, world, personas));
