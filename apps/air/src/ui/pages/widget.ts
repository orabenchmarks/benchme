import { air } from "@benchme/scenarios";
import { attrs, esc, href, icon, type Html, type PageCtx } from "@benchme/site-ui";
import { CABIN_NAME, type Looking, type Places } from "../parts.js";

/** The last day flights are sold for: the schedule runs 120 days from today. */
export const lastBookable = (today: string): string => air.addDays(today, 119);

export interface WidgetValues extends Partial<Looking> {
  /** "oneway" or "return": what the trip-type switch shows. */
  trip?: "oneway" | "return" | undefined;
}

/**
 * The booking widget: one GET form to the results page. Trip type, from, to, the dates, who travels by type, the
 * cabin. Every control is a native one, so it searches with scripts off; the site's script turns the two dates into
 * one calendar and greys the return date for a one-way trip, and the kit's turns the three counts into a popover.
 */
export function bookingWidget(ctx: PageCtx, places: Places, v: WidgetValues = {}, o: { compact?: boolean; submit?: string } = {}): Html {
  const trip = v.trip ?? (v.depart && !v.ret ? "oneway" : "return");
  const [min, max] = [ctx.today, lastBookable(ctx.today)];
  const airports = (name: string, value: string | undefined, placeholder: string) =>
    `<select name="${name}" required><option value="">${esc(placeholder)}</option>${places.airports.map((a) => `<option${attrs({ value: a.code, selected: a.code === value })}>${esc(a.city)} (${esc(a.code)})</option>`).join("")}</select>`;
  const radio = (value: string, label: string) => `<label class="tm-seg"><input${attrs({ type: "radio", name: "trip", value, checked: trip === value })}><span>${esc(label)}</span></label>`;
  const count = (name: string, label: string, hint: string, value: number, minimum: number, noun: readonly [string, string]) =>
    `<label class="search-bar__counter"><span class="search-bar__label">${esc(label)} <span class="search-bar__hint">${esc(hint)}</span></span><input${attrs({ type: "number", name, value, min: minimum, max: 9, inputmode: "numeric", "data-one": noun[0], "data-many": noun[1] })}></label>`;
  return `<form class="tm-search${o.compact ? " tm-search--compact" : ""}" method="get" action="${esc(href(ctx.prefix, "/flights"))}" role="search" aria-label="Find flights" data-ui="tm-search">
<fieldset class="tm-search__trip"><legend class="visually-hidden">Trip type</legend>${radio("return", "Return")}${radio("oneway", "One way")}</fieldset>
<div class="tm-search__grid">
<div class="search-bar__field tm-search__from">${icon("takeoff", "icon search-bar__icon")}<label><span class="search-bar__label">From</span>${airports("from", v.from, "Leaving from")}</label></div>
<div class="search-bar__field tm-search__to">${icon("landing", "icon search-bar__icon")}<label><span class="search-bar__label">To</span>${airports("to", v.to, "Going to")}</label></div>
<div class="search-bar__field tm-search__dates" data-ui="tm-dates">${icon("calendar", "icon search-bar__icon")}<label><span class="search-bar__label">Depart</span><input${attrs({ type: "date", name: "depart", value: v.depart, min, max, required: true, "data-role": "depart" })}></label><label><span class="search-bar__label">Return</span><input${attrs({ type: "date", name: "return", value: v.ret, min, max, "data-role": "return" })}></label></div>
<div class="search-bar__field search-bar__field--counters tm-search__who" data-ui="counters" data-label="Passengers">${icon("users", "icon search-bar__icon")}${count("adults", "Adults", "12 and over", v.adults ?? 1, 1, ["adult", "adults"])}${count("children", "Children", "2 to 11", v.children ?? 0, 0, ["child", "children"])}${count("infants", "Infants", "under 2, on a lap", v.infants ?? 0, 0, ["infant", "infants"])}</div>
<div class="search-bar__field tm-search__cabin">${icon("armchair", "icon search-bar__icon")}<label><span class="search-bar__label">Cabin</span><select name="cabin">${(["economy", "business"] as const).map((c) => `<option${attrs({ value: c, selected: (v.cabin ?? "economy") === c })}>${CABIN_NAME[c]}</option>`).join("")}</select></label></div>
<div class="tm-search__submit"><button class="btn btn--lg tm-btn-sun" type="submit">${icon("search", "icon icon--sm")}<span>${esc(o.submit ?? "Search flights")}</span></button></div>
</div></form>`;
}
