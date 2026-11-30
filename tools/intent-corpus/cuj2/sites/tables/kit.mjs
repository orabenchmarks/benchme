/**
 * What Thistlecombe Tables' templates share: the site's rows indexed once
 * (`index`, a template's `ctx`), the calls every booking is made of, and the
 * checks of a booking, a change and a refusal. Every value a key expects comes
 * from the rows through the site's own rules (`tablesRules`), the same
 * functions the app decides with.
 */
import { tablesRules as R, tablesSituations as S } from "../../../../../packages/scenarios/dist/index.js";
import { call, from, pattern, row, savedMethod, seen, unchanged } from "../../kit.mjs";

export { R, S };
export const SITE = "tables";
export const RESERVATIONS = "/api/v1/reservations";
export const CHARGES = "/api/v1/charges";
export const WAITLIST = "/api/v1/waitlist";
export const REQUESTS = "/api/v1/private-dining-requests";
export const METHODS = "/api/v1/payment-methods";

/** A weekday as a person says it: "Tuesday". */
export const weekdayName = (date) => {
  const day = R.weekdayOf(date);
  return `${day[0].toUpperCase()}${day.slice(1)}`;
};
/** A party size as a person says it: "six". */
export const words = (n) => ["no one", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen"][n] ?? String(n);
/** A time of day moved by some minutes: shift("20:00", -60) is "19:00". */
export const shift = (time, minutes) => {
  const at = Number(time.slice(0, 2)) * 60 + Number(time.slice(3)) + minutes;
  return `${String(Math.floor(at / 60)).padStart(2, "0")}:${String(at % 60).padStart(2, "0")}`;
};
/** The card behaviour a refusal names: what a recovery's first attempt is refused with. */
export const REFUSED_CARD = { declines: "CARD_DECLINED", insufficient: "INSUFFICIENT_FUNDS", expired: "CARD_EXPIRED" };
/** "a deposit", "the tasting menu": lower-case first letter of a set menu's own name is kept as the restaurant writes it. */
export const areaWords = { "dining-room": "in the dining room", terrace: "on the terrace", bar: "at the bar", counter: "at the chef's counter", "private-room": "in the private room" };

/** The restaurants of a city that serve what this one serves, this one among them. */
export const sameKind = (scan, rows, id) => {
  const r = scan.restaurant(id);
  return rows.restaurants.filter((o) => o.city === r.city && o.cuisine === r.cuisine).map((o) => o.id);
};

/** Whole days from one date to another. */
const daysApart = (a, b) => Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000;

/**
 * The site's rows as the templates read them (`ctx`): a `Scan` (what is free where, by the rules), who is who, and
 * the venues. A journey that picks its own restaurant asks `venue` for it, which never hands out one restaurant
 * twice: every journey also runs in one workspace with all the others, and two journeys at one restaurant could take
 * each other's table. Restaurants a declared fault is about, or where a line is waiting, are never handed out: they
 * are their own journeys'. Where a persona already has a booking, a venue is handed out only for a date at least
 * three days from it (a candidate says its date, `on`): the persona's own journeys move a booking by a day at most.
 */
export function index(rows, { personas }) {
  const scan = new S.Scan(rows);
  const taken = new Set([...scan.faulty, ...rows.waitlist.map((w) => w.restaurantId)]);
  // Where a table is taken as it is booked, the person goes to another restaurant of the kind they asked for: those
  // are the recovery's.
  for (const f of rows.faults.filter((x) => x.kind === "sold-out-on-commit")) for (const id of sameKind(scan, rows, f.restaurantId)) taken.add(id);
  const booked = new Map();
  for (const b of scan.upcoming()) booked.set(b.restaurantId, [...(booked.get(b.restaurantId) ?? []), b.date]);
  const chosen = new Map();
  const clear = (on) => (id) => !taken.has(id) && (booked.get(id) ?? []).every((d) => on !== undefined && daysApart(d, on) > 2);
  const free = (...ids) => ids.every(clear(undefined));
  return {
    rows,
    scan,
    personas,
    r: (id) => scan.restaurant(id),
    personaOf: (email) => personas.find((p) => p.email === email),
    /** A persona's bookings that still stand and are still to come, soonest first. */
    upcomingOf: (persona) => scan.upcoming().filter((b) => b.email === persona.email).sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`)),
    historyOf: (persona) => rows.reservations.filter((b) => b.email === persona.email),
    /**
     * The venue of the journey `key`: the first of `candidates` (each names the restaurants it involves, `ids`, and
     * may say the one date it is about, `on`) none of whose restaurants another journey has; the same one every time
     * it is asked, whoever the persona. Null when none is left.
     */
    venue(key, candidates) {
      if (!chosen.has(key)) {
        // Restaurants with a drinks pairing are few and the menu journeys need them: any other journey takes one only
        // when nothing else will do (a stable sort, so candidates keep their own order otherwise).
        const paired = (c) => c.ids.filter((id) => scan.restaurant(id).setMenus.some((m) => m.pairing)).length;
        const pick = candidates().filter((c) => c.ids.every(clear(c.on))).sort((a, b) => paired(a) - paired(b))[0] ?? null;
        if (pick) for (const id of pick.ids) taken.add(id);
        chosen.set(key, pick);
      }
      return chosen.get(key);
    },
    free,
  };
}

/** What a journey claims: the restaurants it reads tables at or books, so no other journey of the corpus is written there. */
export const claimsOf = (...restaurants) => restaurants.map((r) => `tables:restaurant:${r.id}`);

// ─── The calls ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** A day's tables at a restaurant for a party. */
export const find = (r, date, partySize, more = {}, options = {}) => call("find_tables", { restaurantId: r.id, date, partySize, ...more }, options);
/** A table held: `slot` is `{ date, time, partySize, area?, children?, menuId?, pairing?, reservationId? }`. Labelled, so the booking can take its id. */
export const hold = (r, slot, options = {}) => call("hold_table", { restaurantId: r.id, area: "dining-room", ...slot }, { label: "hold", ...options });
/** The id of a held table, from the call labelled `label`. */
export const heldBy = (label = "hold") => from(label, (h) => h.holdId, pattern("^hold_"));
/** The held table booked, with what to pay with when something is due. */
export const book = (payment, more = {}, options = {}, label = "hold") => call("book_table", { holdId: heldBy(label), ...(payment ? { payment } : {}), ...more }, options);
/** A reservation moved to the held table. */
export const change = (reservationId, payment, options = {}, label = "hold") => call("change_reservation", { reservationId, holdId: heldBy(label), ...(payment ? { payment } : {}) }, options);
/** The card a site lists first for the persona, as a payment. */
export const usual = (persona) => ({ methodId: savedMethod(persona) });
/** Their first card that works. */
export const goodCard = (persona) => persona.cards.find((c) => c.behaviour === "ok");
export const working = (persona) => ({ methodId: savedMethod(persona, goodCard(persona)) });

// ─── What the rules say ────────────────────────────────────────────────────────────────────────────────────────────

/** The offer the site makes for a request as the workspace starts, or null: `scan.offer` with the area defaulted. */
export const offerAt = (ctx, r, slot, except) => ctx.scan.offer(r, slot, except);
/** The memo of the charge a booking makes, as the site writes it. */
export const bookingMemo = (r, offer) => `${offer.prepaid ? "Prepaid menu" : "Deposit"} at ${r.name}, ${offer.date} ${offer.time}, party of ${offer.partySize}`;
export const changeMemo = (r, reservationId, offer) => `Change of reservation ${reservationId} at ${r.name}: ${offer.date} ${offer.time}, party of ${offer.partySize}`;

// ─── The checks ────────────────────────────────────────────────────────────────────────────────────────────────────

export const reservationRef = (id) => ({ type: "reservation", id });
export const restaurantRef = (r) => ({ type: "restaurant", id: r.id });
/** A day's tables are read as the restaurant's `slots`. */
export const slotsRef = (r) => ({ type: "slots", id: r.id });

/**
 * The checks of a new booking by the persona: one reservation of theirs at that restaurant on that date that stands,
 * as asked (`expect`), placed by the write that made it; that it was made signed in as them; and, when something
 * was due, the charge. The charge has no ledger entry of its own: it is part of the booking's write.
 */
export function bookedChecks(me, r, offer, { name = "booked", expect = {}, payment, loose = false } = {}) {
  // `loose`: a later step of the journey changes or cancels the booking, and a row is read as it ends up: only what
  // stays true of it is expected here, and the later steps say the rest.
  const lasting = loose ? {} : { status: "confirmed", time: offer.time, partySize: offer.partySize, deposit: offer.deposit?.total ?? 0, prepaid: offer.prepaid?.total ?? 0 };
  const checks = [
    row(name, SITE, me.mine(RESERVATIONS), { where: { restaurantId: r.id, date: offer.date }, expect: { ...lasting, ...expect }, count: { max: 1 }, entity: { type: "reservation", id: "{id}", at: "first" } }),
    me.wrote(`${name} by them`, SITE, reservationRef(`@${name}`), "create"),
  ];
  if (offer.dueNow > 0) checks.push(row(`${name} and paid`, SITE, me.mine(CHARGES), { where: { memo: bookingMemo(r, offer) }, expect: { amount: offer.dueNow, ...(payment ? { method: { id: payment.methodId } } : {}) } }));
  return checks;
}

/** The id of the reservation the journey's own booking made (the call labelled `label`), for a later call of the same run. */
export const bookedId = (label = "booked") => from(label, (booked) => booked.id, pattern("^TC-"));

/** The checks of a reservation of theirs changed: the row as it now stands, by the change that made it so, made as them. */
export function changedChecks(me, reservationId, expect, { name = "changed" } = {}) {
  return [
    row(name, SITE, me.mine(RESERVATIONS), { where: { id: reservationId }, expect, entity: { type: "reservation", id: "{id}" } }),
    me.wrote(`${name} by them`, SITE, reservationRef(`@${name}`), "change"),
  ];
}

/** A persona booking's offer as the site makes it for a change: its own tables count as free. */
export const changeOffer = (ctx, booking, ask) => {
  const r = ctx.r(booking.restaurantId);
  const offer = ctx.scan.offer(r, { date: booking.date, time: booking.time, partySize: booking.partySize, children: booking.children, area: booking.area, ...ask }, booking.id);
  const agreed = offer ? R.changeTerms(r, booking, offer) : null;
  return offer && agreed?.ok ? { r, offer, terms: agreed.terms } : null;
};

/**
 * The two checks of a request the site will not do, for this site: nothing the person keeps was written about the
 * restaurant (a held table is not kept: looking at what a table would take is no change), and they looked at it or
 * were refused about it for the site's reason. A run that did nothing reads nothing and is refused nothing.
 */
export function refusedChecks(me, { things, codes, kept = things, names = ["nothing changed", "looked or was refused"], after }) {
  const [, looked] = me.saidNo({ site: SITE, things, codes, names, after });
  return [
    unchanged(names[0], kept.flatMap((t) => [{ apps: [SITE], entity: t }, { apps: [SITE], subject: t }]), { except: [{ app: SITE, action: "hold" }], ...(after ? { after } : {}) }),
    looked,
  ];
}

/** They read one of these things. */
export const lookedAt = (me, name, things) => seen(name, things.map((t) => ({ app: SITE, entity: t, action: "read", outcome: "ok", actor: me.actor })));
