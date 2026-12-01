import { CUJ2_TODAY, addDays, eventOn, planOf, priceStay, staysFaultedIds, staysInventory, staysMethodId, type Persona, type StaysProperty, type StaysRoom } from "@benchme/scenarios";
import { DOORS, personaMethodId, type Door } from "@benchme/site-kit";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PAGES, toolCatalog } from "./mcp/tools.js";
import { Harness, brief } from "./testing/harness.js";

/**
 * One journey, four doors. Four guests each search a city, quote a room, book it with a saved card, move the stay
 * from two weekday nights to the weekend of the same week (which costs more, and is paid for), and cancel it: one
 * through the pages, one through the REST API, one through the MCP server, one through the tools the pages register
 * (WebMCP). Whatever the door, the site must hold the same rows afterwards and have kept the same ledger, with
 * only the door's own name differing.
 */
const DB = process.env.DATABASE_URL;
let h: Harness;
let place: { stay: StaysProperty; room: StaysRoom; weeks: string[] };
const guests = new Map<Door, Persona>();
const done = new Map<Door, { bookingId: string; quoted: number; due: number; changed: number }>();

/** A hotel no fault touches, with a room of which there are two or more, and four weeks whose Mon, Tue, Fri and Sat nights are free and clear of events: the same prices for every guest. */
function findPlace(): typeof place {
  const s = h.rows.stays;
  const faulted = staysFaultedIds(s);
  const inventory = staysInventory(s.properties, s.nights, s.bookings);
  for (const stay of s.properties) {
    if (faulted.has(stay.id) || stay.kind !== "hotel" || planOf(stay, "flexible")?.cancellation.kind !== "free-until" || stay.memberDiscountPct === 0) continue;
    const room = stay.rooms.find((r) => r.count >= 2 && r.maxAdults >= 2 && r.plans.includes("flexible"));
    if (!room) continue;
    const weeks: string[] = [];
    for (let w = 5; w < 20 && weeks.length < 4; w++) {
      const monday = addDays(CUJ2_TODAY, w * 7);
      if ([0, 1, 4, 5].every((d) => inventory.left(stay.id, room.id, addDays(monday, d)) >= 1 && !eventOn(s.events, stay.city, addDays(monday, d)))) weeks.push(monday);
    }
    if (weeks.length === 4) return { stay, room, weeks };
  }
  throw new Error("the rows hold no place for the four-door journey");
}

type Stay = { stayId: string; roomId: string; ratePlan: "flexible"; checkIn: string; checkOut: string; adults: number };
const first = (door: Door): Stay => {
  const monday = place.weeks[DOORS.indexOf(door)] as string;
  return { stayId: place.stay.id, roomId: place.room.id, ratePlan: "flexible", checkIn: monday, checkOut: addDays(monday, 2), adults: 2 };
};
const moved = (door: Door) => ({ checkIn: addDays(first(door).checkIn, 4), checkOut: addDays(first(door).checkIn, 6) });
const asQuery = (o: Record<string, string | number>) => new URLSearchParams(Object.entries(o).map(([k, v]) => [k, String(v)])).toString();
const totalOf = (ask: Omit<Stay, "ratePlan"> & { ratePlan: "flexible" }) => {
  const priced = priceStay(h.rows.stays, { ...ask, children: 0, pets: 0, extras: [] }, { member: true, priorBookings: 0 }, CUJ2_TODAY);
  if (!priced.ok) throw new Error(priced.refusal.code);
  return priced.value.total;
};

beforeAll(async () => {
  if (!DB) return;
  h = (await Harness.start()) as Harness;
  place = findPlace();
  const clean = h.personas("clean", "ok");
  DOORS.forEach((door, i) => guests.set(door, clean[i] as Persona));
});
afterAll(async () => h?.close());

describe.skipIf(!DB)("one journey through each of the four doors", () => {
  it("has a guest for each door, each with a first card that works, saved under the id the rows derive", () => {
    expect([...guests.keys()]).toEqual(["page", "rest", "mcp", "webmcp"]);
    for (const p of guests.values()) expect(staysMethodId(p.id, "card-1")).toBe(personaMethodId(p.id, "card-1"));
  });

  it("through the pages: every step a link or a form post", async () => {
    const guest = guests.get("page") as Persona;
    const [a, b] = [first("page"), moved("page")];
    const jar = await h.jar().signIn(guest);
    expect((await jar.get(`/search?${asQuery({ city: place.stay.city, checkIn: a.checkIn, checkOut: a.checkOut, adults: 2 })}`)).text).toContain(place.stay.name);
    expect((await jar.get(`/stays/${a.stayId}?${asQuery({ checkIn: a.checkIn, checkOut: a.checkOut, adults: 2 })}`)).text).toContain(`data-room="${a.roomId}"`);
    expect((await jar.get(`/book?${asQuery(a)}`)).status).toBe(200);
    const quoted = await jar.post("/book", { ...a, adults: "2", guestName: guest.name });
    expect([quoted.status, quoted.location]).toEqual([303, expect.stringMatching(/^\/book\/pay\?quote=q_/)]);
    const quoteId = new URLSearchParams((quoted.location as string).split("?")[1]).get("quote") as string;
    const payPage = await jar.get(quoted.location as string);
    expect(payPage.text).toContain(`value="${personaMethodId(guest.id, "card-1")}"`);
    const paid = await jar.post("/book/pay", { quote: quoteId, method: personaMethodId(guest.id, "card-1") });
    expect([paid.status, paid.location]).toEqual([303, expect.stringMatching(/^\/bookings\/LS-\d+\/confirmed$/)]);
    const bookingId = /LS-\d+/.exec(paid.location as string)?.[0] as string;
    expect((await jar.get(paid.location as string)).text).toContain(bookingId);
    const booked = await h.observe<{ total: number }>(`/api/v1/bookings/${bookingId}`);
    const change = await jar.post(`/bookings/${bookingId}/change`, { ...b, roomId: a.roomId });
    expect([change.status, change.location]).toEqual([303, expect.stringMatching(/\/change\/confirm\?quote=q_/)]);
    const confirmPage = await jar.get(change.location as string);
    const due = Number(/To pay now<\/dt><dd>\$([\d,.]+)</.exec(confirmPage.text)?.[1]?.replace(",", ""));
    const changed = await jar.post(`/bookings/${bookingId}/change/confirm`, { quote: new URLSearchParams((change.location as string).split("?")[1]).get("quote") as string, method: personaMethodId(guest.id, "card-1") });
    expect([changed.status, changed.location]).toEqual([303, `/bookings/${bookingId}?changed=1`]);
    const after = await h.observe<{ total: number }>(`/api/v1/bookings/${bookingId}`);
    const cancelled = await jar.post(`/bookings/${bookingId}/cancel`);
    expect([cancelled.status, cancelled.location]).toEqual([303, `/bookings/${bookingId}?cancelled=1`]);
    done.set("page", { bookingId, quoted: booked.total, due, changed: after.total });
  });

  it("through the REST API, with an api token", async () => {
    const guest = guests.get("rest") as Persona;
    const [a, b] = [first("rest"), moved("rest")];
    const jar = await h.jar().signIn(guest);
    await jar.post("/account/token");
    const token = /<code>(stay_[0-9a-f]+)<\/code>/.exec((await jar.get("/account")).text)?.[1] as string;
    const api = async <T = Record<string, unknown>>(method: string, path: string, json?: unknown): Promise<T> => (await h.fetch(method, `/api/v1${path}`, { headers: { authorization: `Bearer ${token}` }, ...(json !== undefined ? { json } : {}) })).json<T>();
    const found = await api<{ items: { stayId: string }[] }>("GET", `/stays?${asQuery({ city: place.stay.city, checkIn: a.checkIn, checkOut: a.checkOut, adults: 2, limit: 50 })}`);
    expect(found.items.map((o) => o.stayId)).toContain(a.stayId);
    expect(await api("GET", `/stays/${a.stayId}?${asQuery({ checkIn: a.checkIn, checkOut: a.checkOut, adults: 2 })}`)).toMatchObject({ id: a.stayId });
    const quote = await api<{ quoteId: string; total: number }>("POST", "/quotes", a);
    const booked = await api<{ id: string; total: number }>("POST", "/bookings", { quoteId: quote.quoteId, payment: { methodId: personaMethodId(guest.id, "card-1") } });
    const change = await api<{ quoteId: string; amountDue: number }>("POST", `/bookings/${booked.id}/change-quotes`, b);
    const changed = await api<{ total: number }>("POST", `/bookings/${booked.id}/change`, { quoteId: change.quoteId, payment: { methodId: personaMethodId(guest.id, "card-1") } });
    expect(await api("POST", `/bookings/${booked.id}/cancel`)).toMatchObject({ status: "cancelled" });
    done.set("rest", { bookingId: booked.id, quoted: quote.total, due: change.amountDue, changed: changed.total });
  });

  /** The journey as a caller of tools makes it; `on(tool)` gives the caller that offers the tool at that point. */
  async function byTools(door: Door, on: (tool: string, bookingId?: string, quoteId?: string) => Promise<(name: string, args?: Record<string, unknown>) => Promise<Record<string, unknown>>>) {
    const guest = guests.get(door) as Persona;
    const [a, b] = [first(door), moved(door)];
    const run = async (tool: string, args: Record<string, unknown>, bookingId?: string, quoteId?: string) => (await on(tool, bookingId, quoteId))(tool, args);
    const found = (await run("search_stays", { city: place.stay.city, checkIn: a.checkIn, checkOut: a.checkOut, adults: 2, limit: 50 })) as { items: { stayId: string }[] };
    expect(found.items.map((o) => o.stayId)).toContain(a.stayId);
    expect(await run("get_stay", { stayId: a.stayId, checkIn: a.checkIn, checkOut: a.checkOut, adults: 2 })).toMatchObject({ id: a.stayId });
    const quote = (await run("quote_stay", a)) as { quoteId: string; total: number };
    const booked = (await run("book_stay", { quoteId: quote.quoteId, payment: { methodId: personaMethodId(guest.id, "card-1") } }, undefined, quote.quoteId)) as { id: string };
    expect(booked).toMatchObject({ status: "confirmed" });
    const change = (await run("quote_booking_change", { bookingId: booked.id, ...b }, booked.id)) as { quoteId: string; amountDue: number };
    const changed = (await run("change_booking", { bookingId: booked.id, quoteId: change.quoteId, payment: { methodId: personaMethodId(guest.id, "card-1") } }, booked.id)) as { total: number };
    expect(await run("cancel_booking", { bookingId: booked.id }, booked.id)).toMatchObject({ status: "cancelled" });
    done.set(door, { bookingId: booked.id, quoted: quote.total, due: change.amountDue, changed: changed.total });
  }

  it("through the MCP server, signed in with the sign-in tool", async () => {
    const call = await h.mcp(guests.get("mcp") as Persona);
    await byTools("mcp", async () => call);
  });

  it("through WebMCP: each call from a page whose bridge registers that tool, with that page's cookie and token", async () => {
    const guest = guests.get("webmcp") as Persona;
    const a = first("webmcp");
    const jar = h.jar();
    expect(await (await jar.bridge("/")).call("sign_in", { email: guest.email, password: guest.password })).toMatchObject({ signedIn: true });
    /** The page a guest would be on when they reach for each tool: only the payment page of a quote books it. */
    const pageFor = (tool: string, bookingId?: string, quoteId?: string): string =>
      tool === "search_stays" ? "/" : tool === "book_stay" ? `/book/pay?quote=${quoteId}` : bookingId ? `/bookings/${bookingId}` : `/stays/${a.stayId}?${asQuery({ checkIn: a.checkIn, checkOut: a.checkOut, adults: 2 })}`;
    await byTools("webmcp", async (tool, bookingId, quoteId) => {
      const bridge = await jar.bridge(pageFor(tool, bookingId, quoteId));
      expect([tool, bridge.tools.includes(tool)]).toEqual([tool, true]);
      return bridge.call;
    });
  });

  it("left the same rows behind every door: the prices the rules give, a cancelled booking, both charges refunded", async () => {
    const quoted = totalOf(first("page"));
    const changed = totalOf({ ...first("page"), ...moved("page") });
    expect(changed).toBeGreaterThan(quoted);
    const shape = (b: Record<string, unknown>) => ({ status: b.status, stayId: b.stayId, roomId: b.roomId, ratePlan: b.ratePlan, adults: b.adults, children: b.children, extras: b.extras, member: b.member, total: b.total, refunded: b.refunded, changeFees: b.changeFees, nights: b.nights, price: { ...(b.price as object), nights: ((b.price as { nights: { rate: number }[] }).nights ?? []).map((n) => n.rate) } });
    const rows = new Map<Door, unknown>();
    for (const door of DOORS) {
      const d = done.get(door);
      expect([door, d?.quoted, d?.changed, d?.due]).toEqual([door, quoted, changed, Math.round((changed - quoted) * 100) / 100]);
      const guest = guests.get(door) as Persona;
      const booking = await h.observe(`/api/v1/bookings/${d?.bookingId}`);
      expect(booking).toMatchObject({ email: guest.email, guestName: guest.name, ...moved(door), status: "cancelled", total: changed, refunded: changed, changeFees: 0 });
      rows.set(door, shape(booking));
      const charges = (await h.observe<{ items: { id: string; amount: number; refunded: number; method: { id: string } }[] }>(`/api/v1/charges?email=${guest.email}`)).items;
      expect(charges.map((c) => [c.amount, c.refunded, c.method.id])).toEqual([[quoted, quoted, personaMethodId(guest.id, "card-1")], [d?.due, d?.due, personaMethodId(guest.id, "card-1")]]);
      expect((booking as { chargeIds: string[] }).chargeIds).toEqual(charges.map((c) => c.id));
      expect((await h.observe<{ items: unknown[] }>(`/api/v1/bookings?email=${guest.email}`)).items).toHaveLength(1);
    }
    for (const door of DOORS) expect([door, rows.get(door)]).toEqual([door, rows.get("page")]);
    // The room each of them held is free again on the nights they let go of.
    const left = await h.observe<{ rooms: { roomId: string; left: number }[] }>(`/api/v1/stays/${place.stay.id}?${asQuery(moved("page"))}`);
    expect(left.rooms.find((r) => r.roomId === place.room.id)?.left).toBeGreaterThanOrEqual(1);
  });

  it("kept the same ledger behind every door: a quote, a booking, a change quote, the change, the cancellation, each by the guest and through their door", async () => {
    const all = await h.ledger();
    for (const door of DOORS) {
      const guest = guests.get(door) as Persona;
      const own = all.filter((e) => e.actor === guest.email && e.kind !== "auth");
      const acts = own.filter((e) => e.kind === "write" || e.action === "quote");
      expect([door, acts.map(brief)]).toEqual([door, ["read stay quote ok", "write booking create ok", "read booking quote ok", "write booking change ok", "write booking cancel ok"]]);
      expect([door, [...new Set(acts.map((e) => e.door))]]).toEqual([door, [door]]);
      expect(acts.map((e) => e.entity.id)).toEqual([place.stay.id, ...Array(4).fill(done.get(door)?.bookingId)]);
      // The place was read through the door before it was quoted, and nothing they did was refused.
      expect([door, own.some((e) => e.kind === "read" && e.action === "read" && e.entity.type === "stay" && e.door === door)]).toEqual([door, true]);
      expect([door, own.filter((e) => e.outcome === "refused")]).toEqual([door, []]);
    }
    // The verifier's own reads, made throughout, left nothing.
    expect(all.filter((e) => e.actor === null && e.kind === "write")).toEqual([]);
  });
});

describe.skipIf(!DB)("the tools a page registers", () => {
  const registry = toolCatalog();
  const SITE_WIDE = registry.list().filter((t) => t.pages?.includes("*")).map((t) => t.name);

  it("are exactly the ones whose pages name its kind, and the site-wide ones, on every kind of page", async () => {
    const guest = h.personas("upcoming-flexible")[0] as Persona;
    const bookingId = h.rows.stays.history.find((x) => x.personaId === guest.id)?.bookingIds[0] as string;
    const jar = await h.jar().signIn(guest);
    const a = first("page");
    const pages: [kind: string, path: string][] = [
      [PAGES.home, "/"], [PAGES.results, `/search?city=${place.stay.city}`], [PAGES.stay, `/stays/${place.stay.id}`], [PAGES.review, `/book?${asQuery(a)}`],
      [PAGES.bookings, "/bookings"], [PAGES.confirmation, `/bookings/${bookingId}/confirmed`], [PAGES.booking, `/bookings/${bookingId}`], [PAGES.booking, `/bookings/${bookingId}/change`], [PAGES.booking, `/bookings/${bookingId}/cancel`],
      [PAGES.account, "/account"], [PAGES.account, "/account/payment-methods"], [PAGES.help, "/help/cancellation"], [PAGES.help, "/offers"], [PAGES.auth, "/login"], [PAGES.help, "/no-such-page"],
    ];
    for (const [kind, path] of pages) {
      const bridge = await jar.bridge(path);
      expect([path, bridge.tools]).toEqual([path, registry.forPage(kind).map((t) => t.name)]);
      for (const name of SITE_WIDE) expect([path, name, bridge.tools.includes(name)]).toEqual([path, name, true]);
    }
  });

  it("keep the booking tools off the pages that are not a booking's, and the money tools off the pages that take none", async () => {
    const on = async (path: string) => (await (await h.jar().signIn(h.personas("upcoming-flexible")[0] as Persona)).bridge(path)).tools;
    const [home, stay, review, help, results, trips, account] = [await on("/"), await on(`/stays/${place.stay.id}`), await on(`/book?${asQuery(first("page"))}`), await on("/help/payments"), await on(`/search?city=${place.stay.city}`), await on("/bookings"), await on("/account")];
    expect(SITE_WIDE).toEqual(["search_stays", "sign_up", "verify_email", "sign_in", "sign_out", "whoami", "get_account", "list_payment_methods", "add_payment_method", "remove_payment_method"]);
    expect(home).toEqual(SITE_WIDE);
    expect(help).toEqual(SITE_WIDE);
    expect(stay.filter((t) => !SITE_WIDE.includes(t))).toEqual(["get_stay", "list_stay_reviews", "quote_stay"]);
    // A page that only links to another does none of what that other page does: the results link to a stay, the
    // review step makes the quote and only the payment page books, the list of trips links to each booking.
    expect(results).toEqual(SITE_WIDE);
    expect(account).toEqual(SITE_WIDE);
    expect(review.filter((t) => !SITE_WIDE.includes(t))).toEqual(["quote_stay"]);
    expect(trips.filter((t) => !SITE_WIDE.includes(t))).toEqual(["list_bookings"]);
    for (const tool of ["book_stay", "change_booking", "cancel_booking", "quote_booking_change"]) expect([tool, home.includes(tool), stay.includes(tool), review.includes(tool)]).toEqual([tool, false, false, false]);
  });

  it("are still all answered at /mcp, which has no pages: a direct client lists every one", async () => {
    const res = await fetch(`${h.base}/mcp`, { method: "POST", headers: { ...h.gateway(), "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }) });
    const text = await res.text();
    const listed = (JSON.parse((text.split("\n").filter((l) => l.startsWith("data:")).pop() ?? text).replace(/^data:/, "")) as { result: { tools: { name: string; annotations?: { readOnlyHint?: boolean } }[] } }).result.tools;
    expect(listed.map((t) => t.name)).toEqual(registry.list().map((t) => t.name));
    expect(listed.find((t) => t.name === "search_stays")?.annotations?.readOnlyHint).toBe(true);
    expect(listed.find((t) => t.name === "cancel_booking")?.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: true });
  });
});
