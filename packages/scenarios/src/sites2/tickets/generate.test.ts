import { describe, expect, it } from "vitest";
import { cujV2 } from "../../cuj-v2/index.js";
import type { Persona } from "../../cuj-v2/personas.js";
import { CUJ2_CITIES, CUJ2_NOW, CUJ2_TODAY } from "../../cuj-v2/world.js";
import { FAULT_KINDS } from "../../cuj-v2/faults.js";
import { ticketsFreeExchangesLeft, ticketsOrderTerms } from "./after-sale.js";
import { TICKETS_ROLE_COUNTS, ticketsPersonasIn } from "./generate-roles.js";
import { ticketsFreeExchangeDays, ticketsIndex, ticketsOccupancyOf } from "./index-rows.js";
import { TICKETS_SEAT_KINDS, ticketsGrid } from "./layout.js";
import { TICKETS_POLICY, ticketsAddDays, ticketsHoursUntil } from "./policy.js";
import { ticketsBandOf, ticketsBookingFee, ticketsUnitPrice } from "./pricing.js";
import { ticketsSeatingOf } from "./hold.js";
import { ticketsSeatsLeft } from "./seating.js";
import { ticketsUpcomingOrders } from "./situations.js";
import { TICKETS_ROLES, type TicketsRows } from "./types.js";

const SEEDS = [1, 7, 4242, 99991];
const generated = new Map<number, { rows: TicketsRows; personas: Persona[] }>();
const at = (seed: number) => {
  if (!generated.has(seed)) {
    const all = cujV2.generate(seed);
    generated.set(seed, { rows: all.tickets, personas: all.personas });
  }
  return generated.get(seed)!;
};
const sum = (xs: number[]) => Math.round(xs.reduce((a, b) => a + b, 0) * 100) / 100;

describe("Orrowen's rows", () => {
  it("are the same for the same seed and differ for another", () => {
    expect(cujV2.generate(4242).tickets).toEqual(at(4242).rows);
    expect(at(7).rows.showings.map((s) => s.eventId)).not.toEqual(at(4242).rows.showings.map((s) => s.eventId));
  });

  it("draw from streams of their own: the personas and the world are untouched by them", () => {
    expect(at(4242).personas).toHaveLength(48);
    expect(Object.keys(cujV2.generate(4242))).toContain("tickets");
  });
});

describe.each(SEEDS)("at seed %i", (seed) => {
  const { rows, personas } = at(seed);
  const index = ticketsIndex(rows);
  const future = rows.showings.filter((s) => s.date >= CUJ2_TODAY);

  it("has two cinemas in every city, the first with the large-format screen, and one or two live venues", () => {
    for (const city of CUJ2_CITIES) {
      const here = rows.venues.filter((v) => v.city === city.name);
      const cinemas = here.filter((v) => v.kind === "cinema");
      expect([city.name, cinemas.length, cinemas[0]?.screens.some((s) => s.kind === "large"), cinemas.every((v) => v.screens.length >= 3)]).toEqual([city.name, 2, true, true]);
      expect([1, 2]).toContain(here.filter((v) => v.kind === "live").length);
      for (const v of here) expect((city.neighbourhoods as readonly string[]).includes(v.neighbourhood)).toBe(true);
    }
    expect(new Set(rows.venues.map((v) => v.id)).size).toBe(rows.venues.length);
  });

  it("draws every seat map from the seat kinds: wheelchair spaces with a companion seat beside each, recliners in pairs, some seats out of use", () => {
    for (const screen of rows.venues.flatMap((v) => v.screens)) {
      const grid = ticketsGrid(screen);
      for (const row of screen.rows) for (const ch of row.seats) expect(Object.keys(TICKETS_SEAT_KINDS)).toContain(ch);
      for (const seat of grid.seats) {
        if (seat.kind.key === "wheelchair") expect([seat.label, grid.companionOf(seat)?.kind.key]).toEqual([seat.label, "companion"]);
        if (seat.kind.key === "companion") expect([seat.label, grid.spaceOf(seat)?.kind.key]).toEqual([seat.label, "wheelchair"]);
        if (seat.kind.paired) expect([seat.label, grid.partner(seat)?.kind.paired]).toEqual([seat.label, true]);
        expect(screen.tiers.map((t) => t.code)).toContain(seat.tier);
      }
    }
    const cinemaScreens = rows.venues.filter((v) => v.kind === "cinema").flatMap((v) => v.screens);
    expect(cinemaScreens.every((s) => s.rows.some((r) => r.seats.includes("x")) && s.rows.some((r) => r.seats.includes("p")) && s.rows.some((r) => r.seats.includes("r")))).toBe(true);
    // A screen up a flight of stairs has no wheelchair spaces, and its venue says so.
    for (const venue of rows.venues.filter((v) => v.kind === "cinema")) {
      const without = venue.screens.filter((s) => !s.rows.some((r) => r.seats.includes("w")));
      expect([venue.id, without.length]).toEqual([venue.id, venue.access.lift ? 0 : 1]);
    }
    const halls = rows.venues.filter((v) => v.kind === "live").map((v) => v.screens[0]!);
    expect(halls.some((s) => s.areas.length === 1 && s.areas[0]!.capacity >= 300)).toBe(true);
    expect(halls.every((s) => s.rows.some((r) => r.seats.includes("v")) && s.tiers.find((t) => t.code === "restricted")?.onRequest === true)).toBe(true);
  });

  it("has forty films and thirty live events, each with what a detail page states", () => {
    const films = rows.events.filter((e) => e.kind === "film");
    expect([films.length, rows.events.length - films.length, new Set(rows.events.map((e) => e.id)).size]).toEqual([40, 30, 70]);
    expect(new Set(films.map((f) => f.ageRule))).toEqual(new Set(["U", "PG", "12A", "15", "18"]));
    expect(films.filter((f) => f.formats.includes("3d")).length).toBeGreaterThanOrEqual(8);
    expect(films.filter((f) => f.formats.includes("large")).length).toBeGreaterThanOrEqual(8);
    expect(films.filter((f) => f.subtitles === "English" && f.language !== "English")).toHaveLength(8);
    for (const e of rows.events) expect([e.id, e.runtimeMinutes >= 50, e.people.length >= 1, e.synopsis.length > 20, e.ticketTypes.includes("adult")]).toEqual([e.id, true, true, true, true]);
    expect(new Set(rows.events.filter((e) => e.kind !== "film").map((e) => e.kind))).toEqual(new Set(["concert", "theatre", "comedy", "family"]));
    expect(rows.events.filter((e) => e.kind !== "film").map((e) => e.ageRule)).toEqual(expect.arrayContaining(["all-ages", "14-with-adult", "16+", "18+"]));
  });

  it("has film showtimes in every city on each of the 21 days from today, and every live event on a dated night with its doors before its start", () => {
    for (let day = 0; day < 21; day++) {
      const date = ticketsAddDays(CUJ2_TODAY, day);
      for (const city of CUJ2_CITIES) expect([date, city.name, future.some((s) => s.date === date && s.city === city.name && s.format !== "live")]).toEqual([date, city.name, true]);
    }
    expect(future.every((s) => s.date <= ticketsAddDays(CUJ2_TODAY, 20))).toBe(true);
    const live = future.filter((s) => s.format === "live");
    expect(new Set(live.map((s) => s.eventId)).size).toBe(30);
    // Every one of the forty films is on somewhere, in two cities or more.
    for (const film of rows.events.filter((e) => e.kind === "film")) expect([film.id, new Set(future.filter((s) => s.eventId === film.id).map((s) => s.city)).size >= 2]).toEqual([film.id, true]);
    expect(live.every((s) => s.doorsTime < s.time)).toBe(true);
    expect(new Set(rows.showings.map((s) => s.id)).size).toBe(rows.showings.length);
    // Nobody is in two places: a live venue has one event an evening.
    const evenings = live.filter((s) => s.time >= "17:00").map((s) => `${s.venueId} ${s.date}`);
    expect(new Set(evenings).size).toBe(evenings.length);
  });

  it("prices every showing in every tier of its screen, in the band its day and time put it in, with a member price on the members' night only", () => {
    for (const s of future) {
      const screen = index.screen(s);
      expect([s.id, Object.keys(s.prices).sort()]).toEqual([s.id, screen.tiers.map((t) => t.code).sort()]);
      if (!s.change?.from) expect([s.id, s.band]).toEqual([s.id, ticketsBandOf(index.venue(s.venueId).kind, s.date, s.time)]);
      // Tiers are listed cheapest first: best available relies on it.
      const inOrder = screen.tiers.map((t) => s.prices[t.code]!);
      expect([s.id, [...inOrder].sort((a, b) => a - b)]).toEqual([s.id, inOrder]);
    }
    const memberNights = future.filter((s) => s.memberSaving !== null);
    expect(memberNights.length).toBeGreaterThan(20);
    expect(memberNights.every((s) => s.format !== "live" && new Date(`${s.date}T00:00:00Z`).getUTCDay() === 3 && s.time >= "18:00")).toBe(true);
    expect(new Set(future.map((s) => s.band))).toEqual(new Set(["matinee", "saver", "standard", "peak", "gala"]));
    expect(new Set(future.flatMap((s) => s.access))).toEqual(new Set(["captioned", "audio-described", "relaxed"]));
  });

  it("sells only seats that exist and are for sale, never a wheelchair space, and leaves most showings with room", () => {
    for (const s of future) {
      const grid = ticketsGrid(index.screen(s));
      const bad = s.sold.filter((label) => !grid.get(label)?.kind.sellable || grid.get(label)?.kind.access);
      expect([s.id, bad]).toEqual([s.id, []]);
      expect(new Set(s.sold).size).toBe(s.sold.length);
    }
    const withRoom = future.filter((s) => ticketsSeatsLeft(ticketsSeatingOf(index.screen(s), s, ticketsOccupancyOf(index, s.id))) >= 8).length;
    expect(withRoom / future.length).toBeGreaterThan(0.85);
  });

  it("gives every persona one role: no account, no history; the counts are the budget's", () => {
    expect(Object.keys(rows.personaRoles).sort()).toEqual(personas.map((p) => p.id).sort());
    for (const role of TICKETS_ROLES) {
      const expected = role === "no-account" ? 16 : TICKETS_ROLE_COUNTS[role];
      expect([role, ticketsPersonasIn(rows.personaRoles, role).length]).toEqual([role, expected]);
    }
    for (const p of personas) expect([p.id, rows.personaRoles[p.id] === "no-account"]).toEqual([p.id, !p.accounts.includes("tickets")]);
    for (const role of ["clean", "no-account"] as const) for (const id of ticketsPersonasIn(rows.personaRoles, role)) expect([id, index.ordersOf(id).length]).toEqual([id, 0]);
    // Recover journeys need a card that fails in front of an empty history: each failure is there, a decline twice.
    const cleanCards = ticketsPersonasIn(rows.personaRoles, "clean").map((id) => personas.find((p) => p.id === id)!.cards[0]!.behaviour);
    expect([cleanCards.filter((b) => b === "declines").length >= 2, cleanCards.includes("insufficient"), cleanCards.includes("expired"), cleanCards.filter((b) => b === "ok").length >= 5]).toEqual([true, true, true, true]);
    const cleanFamilies = ticketsPersonasIn(rows.personaRoles, "clean").filter((id) => personas.find((p) => p.id === id)!.household.some((m) => m.relation === "child"));
    expect(cleanFamilies.length).toBeGreaterThanOrEqual(3);
  });

  it("writes every order as the rules would have sold it: its seats free, its prices the rules', its sums right", () => {
    expect(new Set(rows.orders.map((o) => o.id)).size).toBe(rows.orders.length);
    for (const order of rows.orders) {
      const showing = index.showing(order.showingId);
      const venue = index.venue(showing.venueId);
      const grid = ticketsGrid(index.screen(showing));
      const others = ticketsOccupancyOf(index, showing.id, { orderId: order.id });
      for (const t of order.tickets) {
        if (t.seat) expect([order.id, t.seat, others.sold.has(t.seat), grid.get(t.seat)?.tier]).toEqual([order.id, t.seat, false, t.tier]);
        expect([order.id, t.price]).toEqual([order.id, ticketsUnitPrice(showing, t.tier, t.type, { member: order.member, band: showing.change?.from ? ticketsBandOf(venue.kind, showing.change.from.date, showing.change.from.time) : showing.band })]);
      }
      expect([order.id, order.ticketsTotal, order.bookingFee, order.flexTotal]).toEqual([order.id, sum(order.tickets.map((t) => t.price)), ticketsBookingFee(venue.kind, order.tickets.length, order.member), order.fare === "flex" ? TICKETS_POLICY.flexSupplement * order.tickets.length : 0]);
      expect([order.id, order.total, order.paid]).toEqual([order.id, sum([order.ticketsTotal, order.flexTotal, order.bookingFee, order.extrasTotal]), sum([order.total, ...order.exchanges.map((x) => x.fee + x.difference)])]);
      expect(order.tickets.length).toBeLessThanOrEqual(TICKETS_POLICY.maxTickets);
      expect(order.placedAt < CUJ2_NOW && order.placedAt.slice(0, 10) <= showing.date).toBe(true);
      const persona = personas.find((p) => p.id === order.personaId)!;
      expect([order.email, persona.cards.find((c) => c.id === order.paidWith)?.behaviour]).toEqual([persona.email, "ok"]);
    }
  });

  it("gives each role the history its name says", () => {
    const upcoming = (role: (typeof TICKETS_ROLES)[number]) => ticketsPersonasIn(rows.personaRoles, role).map((id) => ticketsUpcomingOrders(rows, id));
    const terms = (role: (typeof TICKETS_ROLES)[number]) => upcoming(role).map((orders) => orders.map((o) => ({ ...ticketsOrderTerms({ order: o, showing: index.showing(o.showingId), extras: rows.extras }), fare: o.fare, live: index.showing(o.showingId).format === "live" })));
    expect(upcoming("past").map((o) => o.length)).toEqual([0, 0]);
    expect(ticketsPersonasIn(rows.personaRoles, "past").map((id) => index.ordersOf(id).length)).toEqual([15, 5]);
    for (const t of terms("upcoming-film")) expect(t).toEqual([expect.objectContaining({ fare: "standard", live: false, canExchange: true, canRefund: false })]);
    for (const t of terms("upcoming-flexible")) expect(t).toEqual([expect.objectContaining({ fare: "flex", canExchange: true, canRefund: true })]);
    expect(terms("upcoming-inside-2h").map((t) => t.map((x) => [x.fare, x.canExchange, x.canRefund]))).toEqual([[["standard", false, false]], [["flex", false, false]]]);
    for (const t of terms("upcoming-live")) expect(t).toEqual([expect.objectContaining({ fare: "standard", live: true, canExchange: true, canRefund: false })]);
    for (const t of terms("cancelled-event")) expect(t).toEqual([expect.objectContaining({ fare: "standard", canExchange: false, canRefund: true })]);
    expect(upcoming("rescheduled-event")[0]!.map((o) => index.showing(o.showingId).status)).toEqual(["rescheduled"]);
    expect(terms("rescheduled-event")[0]).toEqual([expect.objectContaining({ canRefund: true, canExchange: true })]);

    // Twins: two upcoming orders that look alike. The first persona's are the same film at the same cinema on two days, one of them flexible.
    const [sameFilm, sameNight] = upcoming("twins").map((orders) => orders.map((o) => ({ o, s: index.showing(o.showingId) })));
    expect([sameFilm!.length, new Set(sameFilm!.map((x) => `${x.s.eventId} ${x.s.venueId}`)).size, new Set(sameFilm!.map((x) => x.s.date)).size, sameFilm!.map((x) => x.o.fare).sort()]).toEqual([2, 1, 2, ["flex", "standard"]]);
    expect([sameNight!.length, new Set(sameNight!.map((x) => x.s.date)).size, new Set(sameNight!.map((x) => x.s.eventId)).size, new Set(sameNight!.map((x) => x.s.city)).size]).toEqual([2, 1, 2, 1]);

    // A cancelled showing's order is still confirmed and owed everything it paid.
    for (const id of ticketsPersonasIn(rows.personaRoles, "cancelled-event")) {
      const owed = index.ordersOf(id).filter((o) => index.showing(o.showingId).status === "cancelled");
      expect(owed).toHaveLength(1);
      expect(ticketsOrderTerms({ order: owed[0]!, showing: index.showing(owed[0]!.showingId), extras: rows.extras })).toMatchObject({ canRefund: true, refundAmount: owed[0]!.paid, canExchange: false });
    }
    expect(ticketsPersonasIn(rows.personaRoles, "cancelled-event").map((id) => index.showing(index.ordersOf(id).find((o) => index.showing(o.showingId).status === "cancelled")!.showingId).format === "live")).toEqual([false, true]);
  });

  it("makes members of the member roles alone: three with both free exchanges left, one with none until the 12th", () => {
    const members = [...ticketsPersonasIn(rows.personaRoles, "member"), ...ticketsPersonasIn(rows.personaRoles, "member-spent")].sort();
    expect(rows.memberships.map((m) => m.personaId).sort()).toEqual(members);
    const left = (id: string, today = CUJ2_TODAY) => ticketsFreeExchangesLeft(rows.memberships.find((m) => m.personaId === id)!.joinedOn, ticketsFreeExchangeDays(index.ordersOf(id)), today);
    expect(ticketsPersonasIn(rows.personaRoles, "member").map((id) => left(id))).toEqual([2, 2, 2]);
    const [spent] = ticketsPersonasIn(rows.personaRoles, "member-spent") as [string];
    expect([left(spent), left(spent, "2027-03-11"), left(spent, "2027-03-12")]).toEqual([0, 0, 2]);
    // Their film is after the month turns: waiting until the 12th makes the exchange free.
    const [film] = ticketsUpcomingOrders(rows, spent);
    expect(ticketsHoursUntil(index.showing(film!.showingId), "2027-03-12T09:00:00Z")).toBeGreaterThan(TICKETS_POLICY.exchangeCutoffHours);
    for (const id of members) expect([id, index.ordersOf(id).every((o) => o.member && o.bookingFee === 0)]).toEqual([id, true]);
  });

  it("declares three faults of each kind, each on a showing of its own that is in no history and has room", () => {
    for (const kind of FAULT_KINDS) expect([kind, rows.faults.filter((f) => f.kind === kind).length]).toEqual([kind, 3]);
    expect(new Set(rows.faults.map((f) => f.showingId)).size).toBe(rows.faults.length);
    expect(new Set(rows.faults.map((f) => f.key)).size).toBe(rows.faults.length);
    for (const f of rows.faults) {
      const s = index.showing(f.showingId);
      expect([f.key, s.status, index.ordersOn(s.id).length, ticketsHoursUntil(s) > 24]).toEqual([f.key, "scheduled", 0, true]);
      expect(ticketsSeatsLeft(ticketsSeatingOf(index.screen(s), s, ticketsOccupancyOf(index, s.id)))).toBeGreaterThanOrEqual(20);
      if (f.kind === "price-changes-on-commit") expect([f.key, f.band !== s.band, ticketsUnitPrice(s, Object.keys(s.prices)[0]!, "adult", { band: f.band! }) > ticketsUnitPrice(s, Object.keys(s.prices)[0]!, "adult")]).toEqual([f.key, true, true]);
      // A night that sells out whole has a later night of the same event at the same venue to fall back on.
      if (f.scope === "showing") expect(rows.showings.some((x) => x.eventId === s.eventId && x.venueId === s.venueId && x.date > s.date && x.status === "scheduled")).toBe(true);
    }
    expect(rows.faults.map((f) => `${f.kind}@${f.at}`).sort()).toEqual(["fails-once@buy_tickets", "fails-once@get_seat_map", "fails-once@hold_seats", ...Array<string>(3).fill("price-changes-on-commit@buy_tickets"), ...Array<string>(3).fill("sold-out-on-commit@buy_tickets")]);
  });

  it("states its policies in help pages written from the policy's own numbers, and never calls anything fictional", () => {
    const page = (slug: string) => rows.help.find((h) => h.slug === slug)!.body;
    expect(rows.help.map((h) => h.slug)).toEqual(["refunds-and-exchanges", "prices-and-booking-fees", "ticket-types", "age-ratings", "seating", "accessibility", "reel-club", "extras", "doors-and-times", "cancelled-and-moved-events"]);
    expect(page("refunds-and-exchanges")).toMatch(/up to 2 hours before/);
    expect(page("refunds-and-exchanges")).toMatch(/\$2\.50 for each ticket/);
    expect(page("refunds-and-exchanges")).toMatch(/up to 24 hours before/);
    expect(page("prices-and-booking-fees")).toMatch(/\$1\.50 a ticket for films, never more than \$6\.00 an order/);
    expect(page("seating")).toMatch(/at most 8 tickets/);
    expect(page("seating")).toMatch(/held for 8 minutes/);
    expect(page("ticket-types")).toMatch(/student card/);
    expect(page("age-ratings").split("\n").slice(0, 5).map((l) => l.slice(2, 5).replace(/:.*/, ""))).toEqual(["U", "PG", "12A", "15", "18"]);
    expect(JSON.stringify(rows)).not.toMatch(/fictional/i);
    expect(rows.policy).toEqual(TICKETS_POLICY);
    expect(rows.extras.map((e) => e.code)).toEqual(["combo-solo", "combo-duo", "combo-family", "programme", "parking", "protection"]);
  });
});
