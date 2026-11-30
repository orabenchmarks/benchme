import { tablesRules as rules, type TablesTypes as T } from "@benchme/scenarios";
import { attrs, button, esc, href, icon, notice, plural, type Html, type PageCtx } from "@benchme/site-ui";
import { partyOptions, restaurantHref } from "../parts.js";
import { AREA, DEPOSIT_REASON, OCCASION, clock, day, sentence, shortDay, tablesLine, usd, usdCents } from "../words.js";

/** What a visitor has asked the booking box for: a day for a party, and perhaps a time, an area or a set menu. */
export interface Asking {
  date?: string | undefined;
  time?: string | undefined;
  partySize: number;
  children: number;
  area?: T.AreaKind | undefined;
  menuId?: string | undefined;
}

export interface BookState {
  asking: Asking;
  /** The day the rules answered for the date asked. */
  day?: rules.DaySlots | undefined;
  /** Why the day could not be shown (a party too large to book online, a date past the window, a failure to retry). */
  refusal?: { code: string; message: string } | undefined;
  /** Why the last thing posted from the box (a hold, a place in line, a request) was refused. */
  error?: string | undefined;
}

const askHref = (ctx: PageCtx, id: string, a: Asking, change: Partial<Asking> = {}) => restaurantHref(ctx, id, { ...a, ...change }, "#book");

const hidden = (fields: Record<string, string | number | undefined>): Html =>
  Object.entries(fields)
    .filter(([, v]) => v !== undefined && v !== "")
    .map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(String(v))}">`)
    .join("");

/** The next dates the restaurant opens, from today: what a closed day offers instead. */
function nextOpen(row: T.Restaurant, from: string, count: number): string[] {
  const out: string[] = [];
  for (let i = 1; i < 21 && out.length < count; i++) {
    const d = rules.addDays(from, i);
    if (d > rules.lastBookableDate()) break;
    if (!rules.closedOn(row, d)) out.push(d);
  }
  return out;
}

/** What one area's table at one time takes to book, in words. */
function dueLine(o: rules.AreaOffer): string {
  if (o.prepaid) return `${usdCents(o.prepaid.total)} paid when you book`;
  if (o.deposit) return `${usd(o.deposit.total)} deposit (${usd(o.deposit.perPerson)} a person, ${DEPOSIT_REASON[o.deposit.reason]}), off your bill on the night`;
  return "Nothing to pay now";
}

function offerForm(ctx: PageCtx, row: T.Restaurant, a: Asking, time: string, o: rules.AreaOffer): Html {
  const area = row.areas.find((x) => x.kind === o.area);
  const roof = o.area === "terrace" && area ? (area.covered ? (area.heated ? " · covered and heated" : " · covered") : " · open air") : "";
  return `<li class="tt-offer"><div class="tt-offer__what"><p class="tt-offer__area">${icon(AREA[o.area].icon, "icon icon--sm")}<span>${esc(area?.name ?? AREA[o.area].label)}${esc(roof)}</span></p>
<p class="tt-offer__detail">${esc(`${tablesLine(o.tables)}, ${time} to ${clock(o.until)}`)}</p><p class="tt-offer__due${o.dueNow > 0 ? " tt-offer__due--money" : ""}">${esc(dueLine(o))}</p></div>
<form method="post" action="${esc(href(ctx.prefix, `/restaurants/${encodeURIComponent(row.id)}/hold`))}">${hidden({ date: a.date, time, partySize: a.partySize, children: a.children, area: o.area, menuId: a.menuId })}${button({ label: "Hold this table", size: "sm" })}</form></li>`;
}

function waitlistForm(ctx: PageCtx, row: T.Restaurant, a: Asking, time: string): Html {
  return `<div class="tt-wait"><p class="tt-wait__title">${icon("users", "icon icon--sm")}<span>No table for ${a.partySize} at ${esc(time)}</span></p>
<p>Join the waitlist for ${esc(time)} on ${esc(day(a.date ?? ""))}. It is not a booking and costs nothing; you can see your place in line, and leave it, under your reservations.</p>
<form method="post" action="${esc(href(ctx.prefix, `/restaurants/${encodeURIComponent(row.id)}/waitlist`))}">${hidden({ date: a.date, time, partySize: a.partySize, children: a.children })}${button({ label: "Join the waitlist", variant: "secondary", size: "sm" })}</form></div>`;
}

function privateDining(ctx: PageCtx, row: T.Restaurant, a: Asking): Html {
  const pd = row.policy.privateDining;
  if (!pd || a.partySize > pd.maxParty) {
    return notice({ tone: "info", title: `${row.name} cannot seat ${a.partySize} guests`, body: `<p>Tables are booked online for up to ${row.policy.maxOnlineParty}${pd ? `, and private dining is for up to ${pd.maxParty}` : ", and the house takes no private parties"}. A larger party will need another restaurant.</p>` });
  }
  const times = a.date ? rules.seatingsOn(row, a.date).map((s) => s.time) : [];
  const timeField = times.length
    ? `<label class="field"><span class="field__label">Time</span><select class="field__input field__select" name="time">${times.map((t) => `<option${attrs({ value: t, selected: t === (a.time ?? "19:30") })}>${t}</option>`).join("")}</select></label>`
    : `<label class="field"><span class="field__label">Time</span><input class="field__input" name="time" value="${esc(a.time ?? "19:30")}" pattern="[0-2][0-9]:[0-5][0-9]"></label>`;
  return `<div class="tt-private"><p class="tt-private__title">${icon("door", "icon icon--sm")}<span>Private dining for ${a.partySize}</span></p>
<p>Online bookings here are for up to ${row.policy.maxOnlineParty}. For ${row.policy.maxOnlineParty + 1} to ${pd.maxParty} guests, send a private dining request: the minimum spend is ${usd(pd.minSpendPerPerson)} a person. It is a request, not a booking, and the restaurant answers it itself.</p>
<form class="tt-private__form" method="post" action="${esc(href(ctx.prefix, `/restaurants/${encodeURIComponent(row.id)}/private-dining`))}">${hidden({ date: a.date, partySize: a.partySize })}${timeField}
<label class="field"><span class="field__label">Occasion <span class="field__optional">optional</span></span><select class="field__input field__select" name="occasion"><option value="">Nothing in particular</option>${Object.entries(OCCASION).map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join("")}</select></label>
<label class="field"><span class="field__label">A note for the restaurant <span class="field__optional">optional</span></span><textarea class="field__input tt-textarea" name="note" maxlength="300" rows="3" placeholder="A long table, a cake, a speech"></textarea></label>
${button({ label: "Send the request", variant: "secondary", size: "sm" })}</form></div>`;
}

function slotsOf(ctx: PageCtx, row: T.Restaurant, a: Asking, dayslots: rules.DaySlots): Html {
  if (!dayslots.open) {
    const next = a.date ? nextOpen(row, a.date, 4) : [];
    return `${notice({ tone: "warn", title: `Closed on ${day(dayslots.date)}`, body: `<p>${esc(sentence(dayslots.closed ?? "Closed that day"))}</p>` })}${next.length ? `<p class="tt-book__label">Open on</p><ul class="tt-chips">${next.map((d) => `<li><a class="tt-chip" href="${esc(askHref(ctx, row.id, a, { date: d, time: undefined }))}">${esc(shortDay(d))}</a></li>`).join("")}</ul>` : ""}`;
  }
  if (dayslots.slots.length === 0) return notice({ tone: "info", title: "No seating left that day", body: "<p>Every seating time that day has passed. Try another day.</p>" });
  const services = (["lunch", "dinner"] as const).map((service) => {
    const slots = dayslots.slots.filter((s) => s.service === service);
    if (slots.length === 0) return "";
    const buttons = slots.map((s) => `<li><a${attrs({ class: `tt-time${s.available ? "" : " tt-time--full"}${s.time === a.time ? " is-selected" : ""}`, href: askHref(ctx, row.id, a, { time: s.time }), "aria-current": s.time === a.time ? "true" : undefined, title: s.available ? undefined : "No table: join the waitlist" })}>${s.time}</a></li>`).join("");
    return `<div class="tt-times"><p class="tt-book__label">${service === "lunch" ? "Lunch" : "Dinner"}</p><ul>${buttons}</ul></div>`;
  });
  const menus = !a.menuId && dayslots.setMenus.length
    ? `<div class="tt-book__menus"><p class="tt-book__label">Set menus that day</p><ul>${dayslots.setMenus.map((m) => `<li><a class="tt-menu-link" href="${esc(askHref(ctx, row.id, a, { menuId: m.menuId, time: undefined, area: undefined }))}"><span>${esc(m.name)}</span><span>${esc(usd(m.pricePerPerson))} a person · ${m.seatings.map((s) => s.time).join(", ")}</span></a></li>`).join("")}</ul></div>`
    : "";
  const picked = a.time ? dayslots.slots.find((s) => s.time === a.time) : undefined;
  const chosen = !a.time
    ? `<p class="tt-book__hint">Pick a time to see the tables free then.</p>`
    : !picked
      ? notice({ tone: "info", title: `No seating at ${a.time}`, body: "<p>Choose one of the seating times above.</p>" })
      : picked.available
        ? `<div class="tt-chosen"><p class="tt-chosen__head">${esc(`${shortDay(dayslots.date)} · ${picked.time} · ${plural(a.partySize, "guest")}`)}</p><ul class="tt-offers">${picked.areas.map((o) => offerForm(ctx, row, a, picked.time, o)).join("")}</ul><p class="tt-book__small">Holding a table keeps it yours for five minutes while you check the details. Nothing is booked until you confirm.</p></div>`
        : waitlistForm(ctx, row, a, picked.time);
  return `${services.join("")}${menus}${chosen}`;
}

/** The booking box: the day asked for, its seating times, the tables at the time chosen, and what each takes to book. */
export function bookingBox(ctx: PageCtx, row: T.Restaurant, s: BookState): Html {
  const a = s.asking;
  const menu = a.menuId ? row.setMenus.find((m) => m.id === a.menuId) : undefined;
  const areaOptions = [`<option value="">Anywhere</option>`, ...row.areas.map((x) => `<option${attrs({ value: x.kind, selected: a.area === x.kind })}>${esc(x.name)}</option>`)].join("");
  // Every count is offered whatever the party, so a change of party never leaves the choice stale; the rules say if it is more than the party allows.
  const childOptions = Array.from({ length: 8 }, (_, i) => `<option${attrs({ value: String(i), selected: i === a.children })}>${i === 0 ? "No children" : `${i} under 12`}</option>`).join("");
  const menuOptions = row.setMenus.length ? `<label class="tt-book__field tt-book__field--wide"><span>What to book</span><select name="menuId"><option value="">A table, à la carte</option>${row.setMenus.map((m) => `<option${attrs({ value: m.id, selected: m.id === a.menuId })}>${esc(`${m.name}, ${usd(m.pricePerPerson)} a person`)}</option>`).join("")}</select></label>` : "";
  const form = `<form class="tt-book__form" method="get" action="${esc(href(ctx.prefix, `/restaurants/${encodeURIComponent(row.id)}`))}" data-ui="live-filter">
<label class="tt-book__field"><span>Date</span><input type="date" name="date"${attrs({ value: a.date ?? "", min: ctx.today, max: rules.lastBookableDate(), required: true })}></label>
<label class="tt-book__field"><span>Party</span><select name="partySize">${partyOptions(Math.max(20, row.policy.privateDining?.maxParty ?? 0), a.partySize)}</select></label>
<label class="tt-book__field"><span>Children</span><select name="children">${childOptions}</select></label>
<label class="tt-book__field"><span>Seating</span><select name="area">${areaOptions}</select></label>${menuOptions}
<button class="btn btn--primary btn--block tt-book__go" type="submit">${icon("search", "icon icon--sm")}<span>Find a table</span></button></form>`;
  let result: Html;
  if (s.refusal?.code === "PARTY_TOO_LARGE") result = privateDining(ctx, row, a);
  else if (s.refusal) result = `${notice({ tone: s.refusal.code === "TRY_AGAIN" ? "error" : "warn", title: s.refusal.code === "TRY_AGAIN" ? "We could not load the tables" : "We cannot show that day", body: `<p>${esc(sentence(s.refusal.message))}</p>` })}${s.refusal.code === "TRY_AGAIN" ? `<p>${button({ label: "Try again", href: askHref(ctx, row.id, a), variant: "secondary", size: "sm" })}</p>` : ""}`;
  else if (s.day) result = slotsOf(ctx, row, a, s.day);
  else {
    const soon = [0, 1, 2, 3, 4, 5, 6].map((i) => rules.addDays(ctx.today, i)).filter((d) => !rules.closedOn(row, d)).slice(0, 4);
    result = `<p class="tt-book__hint">Choose a date to see the tables free that day.</p><ul class="tt-chips">${soon.map((d, i) => `<li><a class="tt-chip" href="${esc(askHref(ctx, row.id, a, { date: d }))}">${esc(d === ctx.today ? "Tonight" : i === 1 && d === rules.addDays(ctx.today, 1) ? "Tomorrow" : shortDay(d))}</a></li>`).join("")}</ul>`;
  }
  const lead = menu ? `<p class="tt-book__menu">${icon("utensils", "icon icon--sm")}<span>${esc(menu.name)}: ${esc(usd(menu.pricePerPerson))} a person, paid when you book. <a class="link" href="${esc(askHref(ctx, row.id, a, { menuId: undefined, time: undefined }))}">Book à la carte instead</a></span></p>` : "";
  return `<section class="tt-book" id="book" aria-labelledby="book-title"><h2 class="tt-book__title" id="book-title">Book a table</h2><p class="tt-book__sub">Free to book · online for up to ${row.policy.maxOnlineParty}</p>${form}
<div class="tt-book__result" data-live-region="book">${s.error ? notice({ tone: "error", title: "That did not go through", body: `<p>${esc(s.error)}</p>` }) : ""}${lead}${result}</div></section>`;
}
