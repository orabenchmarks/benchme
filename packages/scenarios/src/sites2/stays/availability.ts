import { STAYS_HORIZON_DAYS, STAYS_MAX_NIGHTS, addDays, daysBetween, isDate, stayNights } from "./dates.js";
import { planOf, propertyOf, roomOf, type StaysCatalog, type StaysRefusal, type StaysRequest } from "./pricing.js";
import type { StaysBookingStatus, StaysNight, StaysProperty, StaysRoom } from "./types.js";

/** How many rooms of a type are still free on a night. The rows' own (`staysInventory`), or the site's tables read back. */
export interface StaysInventory {
  left(stayId: string, roomId: string, date: string): number;
}

/** What holds a room: a confirmed booking's nights. A cancelled booking holds nothing; a completed one is in the past. */
export type StaysHeld = { stayId: string; roomId: string; checkIn: string; checkOut: string; status: StaysBookingStatus };

/**
 * Rooms free by night, from the rows: a room type has `count` rooms, fewer on the nights the rows say some are gone
 * (`nights`), less one for each confirmed booking that sleeps there that night.
 */
export function staysInventory(properties: readonly StaysProperty[], nights: readonly StaysNight[], bookings: readonly StaysHeld[]): StaysInventory {
  const key = (stayId: string, roomId: string, date: string) => `${stayId} ${roomId} ${date}`;
  const counts = new Map<string, number>();
  for (const p of properties) for (const r of p.rooms) counts.set(`${p.id} ${r.id}`, r.count);
  const limited = new Map(nights.map((n) => [key(n.stayId, n.roomId, n.date), n.left]));
  const taken = new Map<string, number>();
  for (const b of bookings) {
    if (b.status !== "confirmed") continue;
    for (const date of stayNights(b.checkIn, b.checkOut)) taken.set(key(b.stayId, b.roomId, date), (taken.get(key(b.stayId, b.roomId, date)) ?? 0) + 1);
  }
  return {
    left: (stayId, roomId, date) => {
      const k = key(stayId, roomId, date);
      return Math.max(0, (limited.get(k) ?? counts.get(`${stayId} ${roomId}`) ?? 0) - (taken.get(k) ?? 0));
    },
  };
}

/** Rooms of a type free on EVERY night of a stay: the fewest left on any one of them. */
export function staysRoomsLeft(inventory: StaysInventory, stayId: string, roomId: string, checkIn: string, checkOut: string): number {
  const dates = stayNights(checkIn, checkOut);
  return dates.length === 0 ? 0 : Math.min(...dates.map((date) => inventory.left(stayId, roomId, date)));
}

type Party = Pick<StaysRequest, "adults" | "children" | "pets">;

/** Why a room cannot take a party, whatever the dates: too many people, children or pets the property does not take. */
export function partyRefusal(property: StaysProperty, room: StaysRoom, party: Party): StaysRefusal | null {
  if (!Number.isInteger(party.adults) || party.adults < 1) return { code: "BAD_PARTY", message: "a stay needs at least one adult" };
  if (!Number.isInteger(party.children) || party.children < 0 || !Number.isInteger(party.pets) || party.pets < 0) return { code: "BAD_PARTY", message: "guests are counted in whole numbers" };
  if (party.children > 0 && !property.children.welcome) return { code: "CHILDREN_NOT_ALLOWED", message: `${property.name} is for adults only` };
  if (party.adults > room.maxAdults || party.adults + party.children > room.sleeps) {
    return { code: "TOO_MANY_GUESTS", message: `${room.name} sleeps ${room.sleeps}, at most ${room.maxAdults} of them adults` };
  }
  if (party.pets > 0 && !property.pets.allowed) return { code: "PETS_NOT_ALLOWED", message: `${property.name} does not take pets` };
  if (party.pets > property.pets.max) return { code: "TOO_MANY_PETS", message: `${property.name} takes at most ${property.pets.max} pet${property.pets.max === 1 ? "" : "s"} a room` };
  return null;
}

/** Why the dates are not a stay the site takes: not dates, in the past, too far ahead, too long, or shorter than the property's minimum. */
export function datesRefusal(property: StaysProperty | null, checkIn: string, checkOut: string, today: string): StaysRefusal | null {
  if (!isDate(checkIn) || !isDate(checkOut)) return { code: "BAD_DATES", message: "dates are written YYYY-MM-DD" };
  const nights = daysBetween(checkIn, checkOut);
  if (nights < 1) return { code: "BAD_DATES", message: "check-out must be after check-in" };
  if (checkIn < today) return { code: "PAST_DATE", message: `check-in cannot be before today, ${today}` };
  if (checkIn > addDays(today, STAYS_HORIZON_DAYS)) return { code: "TOO_FAR_AHEAD", message: `stays can be booked up to ${addDays(today, STAYS_HORIZON_DAYS)}` };
  if (nights > STAYS_MAX_NIGHTS) return { code: "STAY_TOO_LONG", message: `a stay is at most ${STAYS_MAX_NIGHTS} nights` };
  if (property && nights < property.minNights) return { code: "MIN_STAY", message: `${property.name} takes stays of ${property.minNights} nights or more` };
  return null;
}

/**
 * Why a stay cannot be had as asked, or null when it can: the property, room and plan exist, the dates are a stay
 * the site takes, the party fits, and a room of the type is free on every night. The first reason found, in that
 * order, so a caller is told what to fix first. What it costs is ./pricing.ts.
 */
export function stayRefusal(catalog: Pick<StaysCatalog, "properties">, inventory: StaysInventory, request: StaysRequest, today: string): StaysRefusal | null {
  const property = propertyOf(catalog, request.stayId);
  if (!property) return { code: "UNKNOWN_STAY", message: `there is no stay ${request.stayId}` };
  const room = roomOf(property, request.roomId);
  if (!room) return { code: "UNKNOWN_ROOM", message: `${property.name} has no room ${request.roomId}` };
  if (!room.plans.includes(request.ratePlan) || !planOf(property, request.ratePlan)) return { code: "UNKNOWN_RATE_PLAN", message: `${room.name} is not sold on the ${request.ratePlan} rate` };
  const dates = datesRefusal(property, request.checkIn, request.checkOut, today);
  if (dates) return dates;
  const party = partyRefusal(property, room, request);
  if (party) return party;
  if (staysRoomsLeft(inventory, property.id, room.id, request.checkIn, request.checkOut) < 1) {
    return { code: "SOLD_OUT", message: `${room.name} at ${property.name} is sold out on at least one night of ${request.checkIn} to ${request.checkOut}` };
  }
  return null;
}
