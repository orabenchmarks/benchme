import { CARE_WEEKDAYS, careRules } from "@benchme/scenarios";
import { date, esc, icon, type Html } from "@benchme/site-ui";
import type { SiteFacts, SlotView } from "../services/catalog.js";

/**
 * A clinician's free times, a week at a time: seven days from a Monday, each day's starts as buttons of one form.
 * The same on a clinician's profile (to book) and on an appointment (to move it); which week is shown is in the
 * address, so previous and next are links and the whole of it works with scripts off.
 */
export interface Week {
  /** The Monday the week starts on. */
  start: string;
  days: string[];
  /** The Mondays of the weeks before and after, where the booking window reaches them. */
  prev: string | null;
  next: string | null;
}

/** The Monday of the week a date falls in. */
export function mondayOf(isoDate: string): string {
  return careRules.addDays(isoDate, -CARE_WEEKDAYS.indexOf(careRules.weekdayOf(isoDate)));
}

/**
 * The week to show: the one asked for when it is inside the booking window, else the week of the first free time,
 * else this week.
 */
export function weekOf(facts: SiteFacts, asked: string | undefined, slots: readonly Pick<SlotView, "date">[]): Week {
  const { first, last } = careRules.bookingWindow(facts.clock, facts.policy);
  const [firstWeek, lastWeek] = [mondayOf(first), mondayOf(last)];
  const wanted = asked && careRules.isDate(asked) ? mondayOf(asked) : slots[0] ? mondayOf(slots[0].date) : firstWeek;
  const start = wanted < firstWeek ? firstWeek : wanted > lastWeek ? lastWeek : wanted;
  return { start, days: Array.from({ length: 7 }, (_, i) => careRules.addDays(start, i)), prev: start > firstWeek ? careRules.addDays(start, -7) : null, next: start < lastWeek ? careRules.addDays(start, 7) : null };
}

/**
 * The week as a grid. `slot` renders one free start (a submit button of the form the grid sits in); `hrefFor` gives
 * the address of the same page at another week. A day with nothing free says so, and a week with nothing free
 * points at the next one that has something.
 */
export function weekGrid(o: { week: Week; today: string; slots: readonly SlotView[]; slot: (s: SlotView) => Html; hrefFor: (monday: string) => string; label: string }): Html {
  const inWeek = o.slots.filter((s) => s.date >= o.week.start && s.date <= (o.week.days[6] as string));
  const later = o.slots.find((s) => s.date > (o.week.days[6] as string));
  const day = (iso: string): Html => {
    const mine = inWeek.filter((s) => s.date === iso);
    const [dow, rest] = [date(iso, "short").split(" ")[0], date(iso, "short").split(" ").slice(1).join(" ")];
    return `<div class="cv-week__day${mine.length ? "" : " is-empty"}${iso === o.today ? " is-today" : ""}" data-date="${esc(iso)}"><p class="cv-week__date"><strong>${esc(dow ?? "")}</strong><span>${esc(rest)}</span></p><div class="cv-week__slots">${mine.length ? mine.map(o.slot).join("") : `<span class="cv-week__none">${iso < o.today ? "Past" : "No times"}</span>`}</div></div>`;
  };
  const step = (monday: string | null, label: string, glyph: string, side: "prev" | "next") =>
    monday
      ? `<a class="cv-week__step" href="${esc(o.hrefFor(monday))}#times" rel="${side}">${side === "prev" ? icon(glyph, "icon icon--sm") : ""}<span>${label}</span>${side === "next" ? icon(glyph, "icon icon--sm") : ""}</a>`
      : `<span class="cv-week__step is-off" aria-hidden="true">${side === "prev" ? icon(glyph, "icon icon--sm") : ""}<span>${label}</span>${side === "next" ? icon(glyph, "icon icon--sm") : ""}</span>`;
  const nothing = inWeek.length === 0 ? `<p class="cv-week__empty">${later ? `Nothing free this week. The next free time is <a class="link" href="${esc(o.hrefFor(mondayOf(later.date)))}#times">${esc(date(later.date, "short"))} at ${esc(later.time)}</a>.` : "Nothing free this week, or in the weeks after it that can be booked."}</p>` : "";
  return `<div class="cv-week" role="group" aria-label="${esc(o.label)}"><div class="cv-week__bar">${step(o.week.prev, "Previous week", "chevron-left", "prev")}<p class="cv-week__range">${esc(date(o.week.start, "short"))} – ${esc(date(o.week.days[6] as string, "short"))}</p>${step(o.week.next, "Next week", "chevron-right", "next")}</div>${nothing}<div class="cv-week__grid">${o.week.days.map(day).join("")}</div></div>`;
}
