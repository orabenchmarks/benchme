import { shuffle, type Rng } from "../../../prng.js";
import { addDays } from "../dates.js";
import type { StaysFault, StaysProperty, StaysRoom } from "../types.js";
import { NIGHTS_AHEAD } from "./calendar.js";

/**
 * The declared faults: two that sell a room out as it is booked, two that raise a room's rate as it is booked, and
 * one each that makes a booking, a change and a cancellation fail once. Each is at a hotel or boutique hotel of its
 * own, in five cities at least, and no ordinary history touches those seven properties: whoever books, changes or
 * cancels there first meets the fault, so the journeys written against one are the only ones that go there.
 */
export function generateFaults(properties: readonly StaysProperty[], today: string, rng: Rng): StaysFault[] {
  const hotels = shuffle(rng, properties.filter((p) => p.kind === "hotel" || p.kind === "boutique"));
  // The first of each city, then on down the shuffled list.
  const faulted = [...new Map(hotels.map((p) => [p.city, p])).values(), ...hotels].filter((p, i, all) => all.indexOf(p) === i).slice(0, 7);
  const [soldA, soldB, priceA, priceB, failBook, failChange, failCancel] = faulted as [StaysProperty, StaysProperty, StaysProperty, StaysProperty, StaysProperty, StaysProperty, StaysProperty];
  const until = addDays(today, NIGHTS_AHEAD);
  // The cheapest room: the one a guest who asks for "a double" is given.
  const first = (p: StaysProperty) => (p.rooms[0] as StaysRoom).id;
  return [
    { key: `sold-out:${soldA.id}:${first(soldA)}`, kind: "sold-out-on-commit", stayId: soldA.id, roomId: first(soldA), from: today, to: until },
    { key: `sold-out:${soldB.id}:${first(soldB)}`, kind: "sold-out-on-commit", stayId: soldB.id, roomId: first(soldB), from: today, to: until },
    { key: `price-change:${priceA.id}:${first(priceA)}`, kind: "price-changes-on-commit", stayId: priceA.id, roomId: first(priceA), upliftPct: 8 },
    { key: `price-change:${priceB.id}:${first(priceB)}`, kind: "price-changes-on-commit", stayId: priceB.id, roomId: first(priceB), upliftPct: 12 },
    { key: `fails-once:book:${failBook.id}`, kind: "fails-once", stayId: failBook.id, op: "book" },
    { key: `fails-once:change:${failChange.id}`, kind: "fails-once", stayId: failChange.id, op: "change" },
    { key: `fails-once:cancel:${failCancel.id}`, kind: "fails-once", stayId: failCancel.id, op: "cancel" },
  ];
}
