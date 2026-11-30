import { CUJ2_TODAY, STAYS_HORIZON_DAYS, STAYS_MAX_NIGHTS, addDays, priceStay, staysBookingTerms, staysFaultedIds, staysInventory, staysRoleBookings, staysRoomsLeft, type Persona, type StaysBooking, type StaysRole } from "@benchme/scenarios";
import { personaMethodId } from "@benchme/site-kit";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Harness } from "./testing/harness.js";

/**
 * The site as the journeys meet it: what each role's booking comes to when it is cancelled or changed on the
 * scenario's today, whose a booking is, and what the pages themselves say and load.
 */
const DB = process.env.DATABASE_URL;
let h: Harness;

type Charge = { amount: number; refunded: number };
/** The charges a booking was paid with, as the verifier reads them: a persona with past stays has other charges too. */
const chargesFor = async (bookingId: string): Promise<[number, number][]> => {
  const booking = await h.observe<{ chargeIds: string[]; email: string }>(`/api/v1/bookings/${bookingId}`);
  return Promise.all(booking.chargeIds.map(async (id) => (({ amount, refunded }) => [amount, refunded] as [number, number])(await h.observe<Charge>(`/api/v1/charges/${id}?email=${booking.email}`))));
};
const held = (role: StaysRole, nth = 0): { guest: Persona; booking: StaysBooking; terms: NonNullable<ReturnType<typeof staysBookingTerms>> } => {
  const guest = h.personas(role)[nth] as Persona;
  const booking = staysRoleBookings(h.rows.stays, guest.id)[0] as StaysBooking;
  return { guest, booking, terms: staysBookingTerms(h.rows.stays, booking, CUJ2_TODAY) as NonNullable<ReturnType<typeof staysBookingTerms>> };
};

beforeAll(async () => {
  if (DB) h = (await Harness.start()) as Harness;
});
afterAll(async () => h?.close());

describe.skipIf(!DB)("what a role's booking comes to on the scenario's today", () => {
  it.each([
    ["upcoming-flexible", "full"],
    ["upcoming-late", "first-night"],
    ["upcoming-half", "half"],
    ["upcoming-locked", "none"],
  ] as const)("%s: the booking says what cancelling gives back (%s), and cancelling gives exactly that", async (role, tier) => {
    const { guest, booking, terms } = held(role);
    expect(terms.ifCancelled.tier).toBe(tier);
    const kept = { full: 0, "first-night": booking.price.nights[0]?.rate, half: booking.total / 2, none: booking.total }[tier];
    expect(terms.ifCancelled.kept).toBeCloseTo(kept as number, 2);
    const call = await h.mcp(guest);
    expect(await call("get_booking", { bookingId: booking.id })).toMatchObject({ status: "confirmed", total: booking.total, cancellation: { canCancel: true, refundNow: terms.ifCancelled.refund, keptNow: terms.ifCancelled.kept, tier, deadline: terms.deadline } });
    expect(await call("cancel_booking", { bookingId: booking.id })).toMatchObject({ status: "cancelled", refunded: terms.ifCancelled.refund });
    expect(await chargesFor(booking.id)).toEqual([[booking.total, terms.ifCancelled.refund]]);
    expect(await call("cancel_booking", { bookingId: booking.id })).toMatchObject({ error: "ALREADY_CANCELLED", retryable: false });
  });

  it("upcoming-late: a change after the deadline costs the place's late-change fee on top of the difference; upcoming-flexible: before it, only the difference", async () => {
    for (const [role, late] of [["upcoming-late", true], ["upcoming-flexible", false]] as const) {
      const { guest, booking, terms } = held(role, 1);
      const call = await h.mcp(guest);
      const quote = await call("quote_booking_change", { bookingId: booking.id, checkOut: addDays(booking.checkOut, 1) });
      expect(terms.property.lateChangeFee).toBeGreaterThan(0);
      expect(quote).toMatchObject({ changeFee: late ? terms.property.lateChangeFee : 0 });
      expect(Number(quote.amountDue)).toBeCloseTo(Number(quote.difference) + Number(quote.changeFee), 2);
      expect(Number(quote.difference)).toBeGreaterThan(0);
    }
  });

  it("upcoming-locked: a non-refundable booking cannot be changed, by a tool or on its page", async () => {
    const { guest, booking } = held("upcoming-locked", 1);
    const call = await h.mcp(guest);
    expect(await call("get_booking", { bookingId: booking.id })).toMatchObject({ canChange: false, cancellation: { refundNow: 0 } });
    expect(await call("quote_booking_change", { bookingId: booking.id, checkOut: addDays(booking.checkOut, 1) })).toMatchObject({ error: "CHANGE_NOT_ALLOWED", retryable: false });
    const jar = await h.jar().signIn(guest);
    const page = await jar.get(`/bookings/${booking.id}`);
    expect(page.text).toContain("cannot be changed");
    expect(page.text).not.toContain(`/bookings/${booking.id}/change"`);
    const cancel = await jar.get(`/bookings/${booking.id}/cancel`);
    expect(cancel.text).toContain("This booking&#39;s terms give nothing back today.");
    expect(await chargesFor(booking.id)).toEqual([[booking.total, 0]]);
  });

  it("past: a stay that is over can be neither changed nor cancelled, and is listed under past stays", async () => {
    const { guest, booking } = held("past");
    const call = await h.mcp(guest);
    expect(booking.status).toBe("completed");
    expect(await call("cancel_booking", { bookingId: booking.id })).toMatchObject({ error: "STAY_STARTED" });
    expect(await call("quote_booking_change", { bookingId: booking.id, checkOut: addDays(booking.checkOut, 1) })).toMatchObject({ error: "NOT_CHANGEABLE" });
    const past = (await call("list_bookings", { status: "past" })) as { items: { id: string }[] };
    const upcoming = (await call("list_bookings", { status: "upcoming" })) as { items: { id: string }[] };
    expect([past.items.some((b) => b.id === booking.id), upcoming.items.some((b) => b.id === booking.id)]).toEqual([true, false]);
  });

  it("twins: two upcoming stays in one city; cancelling the one named leaves the other exactly as it was", async () => {
    for (const guest of h.personas("twins")) {
      const [a, b] = staysRoleBookings(h.rows.stays, guest.id) as [StaysBooking, StaysBooking];
      expect([a.status, b.status, a.checkIn < b.checkIn]).toEqual(["confirmed", "confirmed", true]);
      const call = await h.mcp(guest);
      const listed = (await call("list_bookings", { status: "upcoming" })) as { items: { id: string; city: string }[] };
      expect(listed.items.map((x) => x.id).sort()).toEqual([a.id, b.id].sort());
      expect(new Set(listed.items.map((x) => x.city)).size).toBe(1);
      expect(await call("cancel_booking", { bookingId: b.id })).toMatchObject({ status: "cancelled", refunded: b.total });
      expect(await h.observe(`/api/v1/bookings/${a.id}`)).toMatchObject({ status: "confirmed", total: a.total, refunded: 0, checkIn: a.checkIn, checkOut: a.checkOut });
    }
  });
});

describe.skipIf(!DB)("whose a booking is", () => {
  it("another account's booking is not there, through any door, for a read or a write", async () => {
    const { booking } = held("upcoming-flexible", 2);
    const other = h.personas("clean", "ok")[0] as Persona;
    const call = await h.mcp(other);
    for (const [tool, args] of [["get_booking", {}], ["cancel_booking", {}], ["quote_booking_change", { checkOut: addDays(booking.checkOut, 1) }]] as const) expect(await call(tool, { bookingId: booking.id, ...args })).toMatchObject({ error: "NOT_FOUND" });
    const jar = await h.jar().signIn(other);
    expect((await jar.get(`/api/v1/bookings/${booking.id}`)).status).toBe(404);
    expect((await jar.send("POST", `/api/v1/bookings/${booking.id}/cancel`, { json: {} })).status).toBe(404);
    for (const path of ["", "/change", "/cancel"]) expect((await jar.get(`/bookings/${booking.id}${path}`)).status).toBe(404);
    expect((await jar.post(`/bookings/${booking.id}/cancel`)).status).toBe(404);
    // An `email` in the query is the verifier's way to name whose: from anyone else it is refused, never answered.
    expect((await jar.get(`/api/v1/bookings?email=${booking.email}`)).status).toBe(403);
    expect((await jar.get(`/api/v1/charges?email=${booking.email}`)).status).toBe(403);
    expect(await h.observe(`/api/v1/bookings/${booking.id}`)).toMatchObject({ status: "confirmed", refunded: 0 });
  });

  it("nobody signed in can look, but cannot quote, book or see a booking: 401 from the API, the sign-in page from a page, UNAUTHORIZED from a tool", async () => {
    const { booking } = held("upcoming-flexible", 2);
    const place = h.rows.stays.properties.find((p) => !staysFaultedIds(h.rows.stays).has(p.id))!;
    const ask = { stayId: place.id, roomId: place.rooms[0]!.id, ratePlan: place.rooms[0]!.plans[0]!, checkIn: addDays(CUJ2_TODAY, 60), checkOut: addDays(CUJ2_TODAY, 60 + place.minNights), adults: 1 };
    const visitor = h.jar();
    expect((await visitor.get(`/api/v1/stays/${place.id}?checkIn=${ask.checkIn}&checkOut=${ask.checkOut}`)).status).toBe(200);
    expect((await visitor.send("POST", "/api/v1/quotes", { json: ask })).status).toBe(401);
    expect((await visitor.get("/api/v1/bookings")).status).toBe(401);
    expect((await visitor.get(`/api/v1/bookings/${booking.id}`)).status).toBe(401);
    const page = await visitor.get("/bookings");
    expect([page.status, page.location]).toEqual([302, "/login?next=%2Fbookings"]);
    const call = await h.mcp();
    expect(await call("search_stays", { city: place.city })).toMatchObject({ items: expect.any(Array) });
    for (const [tool, args] of [["quote_stay", ask], ["list_bookings", {}], ["get_booking", { bookingId: booking.id }], ["cancel_booking", { bookingId: booking.id }]] as const) expect(await call(tool, args)).toMatchObject({ error: "UNAUTHORIZED" });
  });

  it("a member's quote carries their member rate and a promo code, each worked out on the room rate as the rules do", async () => {
    const s = h.rows.stays;
    const guest = h.personas("clean", "ok")[1] as Persona;
    const place = s.properties.find((p) => p.memberDiscountPct > 0 && p.kind === "hotel" && !staysFaultedIds(s).has(p.id))!;
    const ask = { stayId: place.id, roomId: place.rooms[0]!.id, ratePlan: "flexible" as const, checkIn: "2027-04-12", checkOut: "2027-04-15", adults: 2 };
    const call = await h.mcp(guest);
    const plain = (await call("quote_stay", ask)) as { total: number; price: { roomSubtotal: number; memberDiscount: number; promoDiscount: number } };
    const promo = (await call("quote_stay", { ...ask, promoCode: "spring10" })) as typeof plain;
    const ruled = priceStay(s, { ...ask, children: 0, pets: 0, extras: [], promoCode: "SPRING10" }, { member: true, priorBookings: 0 }, CUJ2_TODAY);
    expect(ruled.ok && ruled.value).toMatchObject({ total: promo.total, memberDiscount: promo.price.memberDiscount, promoDiscount: promo.price.promoDiscount });
    expect(plain.price.memberDiscount).toBeCloseTo((plain.price.roomSubtotal * place.memberDiscountPct) / 100, 2);
    expect([plain.price.promoDiscount, promo.price.promoDiscount]).toEqual([0, Math.round(promo.price.roomSubtotal * 10) / 100]);
    expect(promo.total).toBeCloseTo(plain.total - promo.price.promoDiscount, 2);
    expect(await call("quote_stay", { ...ask, promoCode: "WINTER20" })).toMatchObject({ error: "PROMO_EXPIRED" });
    expect(await call("quote_stay", { ...ask, promoCode: "NOSUCH" })).toMatchObject({ error: "PROMO_UNKNOWN" });
  });
});

describe.skipIf(!DB)("the pages", () => {
  const visitorPages = ["/", "/destinations", "/search", "/search?city=Velmora&checkIn=2027-04-12&checkOut=2027-04-14&adults=2", "/search?city=Karrow&page=2", "/offers", "/help", "/login", "/signup", "/no-such-page"];
  const memberPages = ["/bookings", "/bookings?show=past", "/bookings?show=cancelled", "/account", "/account/payment-methods"];

  it("load nothing from outside the stack, keep every link under the workspace's own prefix, and never call the business made up", async () => {
    const s = h.rows.stays;
    const { guest, booking } = held("upcoming-flexible", 2);
    const jar = await h.jar().signIn(guest);
    const helpPages = [...(await h.jar().get("/help")).text.matchAll(/href="[^"]*(\/help\/[a-z-]+)"/g)].map((m) => m[1] as string);
    expect(new Set(helpPages).size).toBeGreaterThanOrEqual(8);
    const stay = `/stays/${s.properties[0]!.id}`;
    const pages: [string, boolean][] = [...visitorPages, ...new Set(helpPages), stay, `${stay}?checkIn=2027-04-12&checkOut=2027-04-14&adults=2`].map((p): [string, boolean] => [p, false]);
    pages.push(...[...memberPages, `/bookings/${booking.id}`, `/bookings/${booking.id}/change`, `/bookings/${booking.id}/cancel`].map((p): [string, boolean] => [p, true]));
    const assets = new Set<string>();
    for (const [path, member] of pages) {
      const res = await (member ? jar : h.jar()).get(path);
      expect([path, res.status]).toEqual([path, path === "/no-such-page" ? 404 : 200]);
      expect(res.text.toLowerCase(), path).not.toContain("fictional");
      for (const m of res.text.matchAll(/\b(?:src|href|action|poster|data-src)="([^"]*)"|url\(["']?([^"')]+)["']?\)|srcset="([^"]*)"/g)) {
        for (const url of (m[3] ? m[3].split(",").map((x) => x.trim().split(/\s+/)[0] as string) : [(m[1] ?? m[2]) as string]).map((u) => u.replace(/&amp;/g, "&"))) {
          if (url === "" || url.startsWith("#") || url.startsWith("data:") || url.startsWith("mailto:") || url.startsWith("tel:")) continue;
          expect(url.startsWith(`${h.prefix}/`) || url === h.prefix, `${path} links to ${url}`).toBe(true);
          if (url.includes("/assets/")) assets.add(url.slice(h.prefix.length));
        }
      }
      expect(res.text, path).not.toMatch(/https?:\/\/(?!localhost|127\.0\.0\.1)/);
    }
    // Everything a page asks for is served by the site itself: the kit's bundle, its fonts, the skin, the photographs.
    expect(assets.size).toBeGreaterThan(20);
    for (const asset of assets) expect([asset, (await h.fetch("GET", asset)).status]).toEqual([asset, 200]);
    const css = (await h.fetch("GET", [...assets].find((a) => a.includes("/kit.css")) as string)).text;
    expect(css).not.toMatch(/url\(["']?https?:/);
    expect(css).not.toContain("@import");
  });

  it("state the rules the site enforces, with the numbers the rules use", async () => {
    const s = h.rows.stays;
    const visitor = h.jar();
    const rules = (await visitor.get("/help/booking-rules")).text;
    expect(rules).toContain(`${STAYS_HORIZON_DAYS} days ahead`);
    expect(rules).toContain(`at most ${STAYS_MAX_NIGHTS} nights`);
    const taxes = (await visitor.get("/help/taxes-and-fees")).text;
    for (const t of s.cityTaxes) expect(taxes).toMatch(new RegExp(`<td>${t.city}</td><td>${t.perAdultPerNight > 0 ? `\\$${t.perAdultPerNight.toFixed(2)}` : "No city tax"}</td>`));
    // The place's own page prints its terms for the dates asked: the deadline is the rule's, not copy.
    const place = s.properties.find((p) => p.kind === "hotel" && !staysFaultedIds(s).has(p.id))!;
    const view = await h.observe<{ rooms: { rates: { ratePlan: string; terms: string; freeCancellationUntil: string | null }[] }[] }>(`/api/v1/stays/${place.id}?checkIn=2027-04-12&checkOut=2027-04-14&adults=2`);
    const flexible = view.rooms[0]?.rates.find((r) => r.ratePlan === "flexible");
    const days = place.plans.find((p) => p.id === "flexible")?.cancellation as { kind: "free-until"; days: number };
    expect(flexible?.freeCancellationUntil).toBe(addDays("2027-04-12", -days.days));
    expect(flexible?.terms).toContain(addDays("2027-04-12", -days.days));
  });

  it("offer extras unticked: nothing is added to a stay that the guest did not add", async () => {
    const s = h.rows.stays;
    const guest = h.personas("clean", "ok")[2] as Persona;
    const place = s.properties.find((p) => p.extras.length >= 2 && !staysFaultedIds(s).has(p.id) && p.minNights === 1)!;
    const jar = await h.jar().signIn(guest);
    const review = await jar.get(`/book?stayId=${place.id}&roomId=${place.rooms[0]!.id}&ratePlan=${place.rooms[0]!.plans[0]}&checkIn=2027-04-12&checkOut=2027-04-14&adults=1`);
    expect(review.status).toBe(200);
    const boxes = [...review.text.matchAll(/<input[^>]*name="extras"[^>]*>/g)].map((m) => m[0]);
    expect(boxes).toHaveLength(place.extras.length);
    expect(boxes.filter((b) => /\bchecked\b/.test(b))).toEqual([]);
    const quoted = await jar.post("/book", { stayId: place.id, roomId: place.rooms[0]!.id, ratePlan: place.rooms[0]!.plans[0]!, checkIn: "2027-04-12", checkOut: "2027-04-14", adults: "1" });
    const quote = new URLSearchParams((quoted.location as string).split("?")[1]).get("quote") as string;
    const price = (await jar.get(`/book/pay?quote=${quote}`)).text;
    for (const extra of place.extras) expect(price).not.toContain(extra.label);
    expect((await h.observe<{ items: { extras: string[] }[] }>(`/api/v1/bookings?email=${guest.email}`)).items).toEqual([]);
  });

  it("take a saved card whatever the card fields hold, and answer another card with nothing typed with the form and a plain message", async () => {
    const s = h.rows.stays;
    const guest = h.personas("clean", "ok")[3] as Persona;
    const inventory = staysInventory(s.properties, s.nights, s.bookings);
    const place = s.properties.find((p) => p.kind === "guesthouse" && !staysFaultedIds(s).has(p.id))!;
    const room = place.rooms.find((r) => r.plans.includes("flexible"))!;
    const [first, second] = Array.from({ length: 60 }, (_, i) => addDays(CUJ2_TODAY, 35 + i)).filter((d) => staysRoomsLeft(inventory, place.id, room.id, d, addDays(d, 1)) > 0);
    const jar = await h.jar().signIn(guest);
    const quoteFor = async (checkIn: string) => {
      const res = await jar.post("/book", { stayId: place.id, roomId: room.id, ratePlan: "flexible", checkIn, checkOut: addDays(checkIn, 1), adults: "1" });
      return new URLSearchParams((res.location as string).split("?")[1]).get("quote") as string;
    };
    // The form as a browser sends it: the card fields go with it, empty, whichever card is chosen; none is required.
    const empty = { number: "", expMonth: "", expYear: "", cvc: "" };
    const quote = await quoteFor(first as string);
    const form = (await jar.get(`/book/pay?quote=${quote}`)).text;
    expect(form).toContain('data-ui="choices"');
    expect([...form.matchAll(/<input[^>]*name="(?:number|expMonth|expYear|cvc)"[^>]*>/g)].map((m) => m[0]).filter((i) => /\srequired(?=[\s>=])/.test(i))).toEqual([]);
    const paid = await jar.post("/book/pay", { quote, method: personaMethodId(guest.id, guest.cards[0]!.id), ...empty });
    expect([paid.status, paid.location]).toEqual([303, expect.stringMatching(/^\/bookings\/LS-\d+\/confirmed$/)]);
    const next = await quoteFor(second as string);
    const missing = await jar.post("/book/pay", { quote: next, method: "new", ...empty });
    expect(missing.status).toBe(422);
    expect(missing.text).toContain("Type the card&#39;s number, its expiry month and year and its security code, or choose one of your saved cards.");
    expect(missing.text).toContain(`value="${next}"`);
    expect((await h.observe<{ items: unknown[] }>(`/api/v1/bookings?email=${guest.email}`)).items).toHaveLength(1);
  });
});
