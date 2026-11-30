import { SERVICES, type Restaurant, type ServiceHours, type ServiceName } from "../types.js";
import { SLOT_MINUTES, clockOf, minutesOf, sayDate, weekdayOf } from "./clock.js";

/** Why a restaurant serves nobody on a date: its weekly closing day, or a closure with a date on it. */
export interface ClosedDay {
  kind: "closing-day" | "closure";
  reason: string;
}

/** The closure that shuts a restaurant on `date`, or null when it opens. */
export function closedOn(restaurant: Restaurant, date: string): ClosedDay | null {
  const dated = restaurant.closures.find((c) => c.date === date);
  if (dated) return { kind: "closure", reason: `closed on ${sayDate(date)}: ${dated.reason}` };
  const weekday = weekdayOf(date);
  if (restaurant.closedDay === weekday) return { kind: "closing-day", reason: `closed every ${weekday[0]!.toUpperCase()}${weekday.slice(1)}` };
  return null;
}

/** A date's sittings as the restaurant keeps them: none on a day it is closed. */
export function servicesOn(restaurant: Restaurant, date: string): { name: ServiceName; hours: ServiceHours }[] {
  if (closedOn(restaurant, date)) return [];
  const day = restaurant.hours[weekdayOf(date)];
  return SERVICES.flatMap((name) => (day[name] ? [{ name, hours: day[name] as ServiceHours }] : []));
}

/** Every seating time of one sitting: on the half hour from when it opens to its last seating. */
export function seatingTimes(hours: ServiceHours): string[] {
  const times: string[] = [];
  for (let m = minutesOf(hours.opens); m <= minutesOf(hours.lastSeating); m += SLOT_MINUTES) times.push(clockOf(m));
  return times;
}

/** A date's seating times, lunch before dinner, each with its sitting. */
export function seatingsOn(restaurant: Restaurant, date: string): { time: string; service: ServiceName }[] {
  return servicesOn(restaurant, date).flatMap(({ name, hours }) => seatingTimes(hours).map((time) => ({ time, service: name })));
}

/** The sitting a seating time belongs to on that date, or null when it is not a seating time there. */
export function serviceAt(restaurant: Restaurant, date: string, time: string): ServiceName | null {
  return seatingsOn(restaurant, date).find((s) => s.time === time)?.service ?? null;
}

/** One sitting's hours on a date, or null when it is not served. */
export function hoursOf(restaurant: Restaurant, date: string, service: ServiceName): ServiceHours | null {
  return servicesOn(restaurant, date).find((s) => s.name === service)?.hours ?? null;
}
