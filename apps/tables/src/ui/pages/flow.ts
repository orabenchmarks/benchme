import { tablesRules as rules, type TablesTypes as T } from "@benchme/scenarios";
import type { PaymentMethod } from "@benchme/site-kit";
import { attrs, button, cardFields, choiceCards, esc, flowLayout, href, icon, notice, panel, priceBreakdown, secureLine, stepper, summaryRail, type Choice, type Html, type PageCtx, type PriceLine } from "@benchme/site-ui";
import type { HoldView } from "../../db/tables-repo.js";
import type { Photo } from "../photos.js";
import { pic, restaurantHref } from "../parts.js";
import { AREA, DEPOSIT_REASON, OCCASION, clock, day, instant, partyLine, span, tablesLine, usd, usdCents } from "../words.js";

/** What a held table (or a booked one) is, for the summary beside every step and the lines of what it costs. */
export interface Table {
  restaurantId: string;
  restaurantName: string;
  date: string;
  time: string;
  until: string;
  partySize: number;
  children: number;
  area: T.AreaKind;
  tables: readonly number[];
  menuId: string | null;
  pairing: boolean;
}

/** The lines of what is paid when a table is booked: a deposit, or a set menu line by line. They add up to the total. */
export function dueLines(row: T.Restaurant, t: Table, money: { deposit: rules.Deposit | null; prepaid: rules.Prepaid | null }): PriceLine[] {
  const menu = row.setMenus.find((m) => m.id === t.menuId);
  if (money.prepaid && menu) {
    return [
      { label: `${menu.name} × ${t.partySize}`, amount: money.prepaid.menu, note: `${usd(menu.pricePerPerson)} a person` },
      ...(money.prepaid.pairing > 0 && menu.pairing ? [{ label: `${menu.pairing.name[0]?.toUpperCase()}${menu.pairing.name.slice(1)} × ${t.partySize}`, amount: money.prepaid.pairing, note: `${usd(menu.pairing.pricePerPerson)} a person` }] : []),
      ...(money.prepaid.serviceCharge > 0 ? [{ label: `Service charge (${row.serviceCharge?.percent ?? 0}%)`, amount: money.prepaid.serviceCharge, kind: "fee" as const, note: "on the menu and any drinks" }] : []),
    ];
  }
  if (money.deposit) return [{ label: `Deposit, ${usd(money.deposit.perPerson)} × ${t.partySize}`, amount: money.deposit.total, note: `Asked ${DEPOSIT_REASON[money.deposit.reason]}; comes off your bill` }];
  return [];
}

export function tableRows(row: T.Restaurant, t: Table): { label: string; value: string }[] {
  const menu = row.setMenus.find((m) => m.id === t.menuId);
  const area = row.areas.find((a) => a.kind === t.area);
  return [
    { label: "Date", value: day(t.date) },
    { label: "Time", value: `${t.time} to ${clock(t.until)}` },
    { label: "Guests", value: partyLine(t.partySize, t.children) },
    { label: "Seating", value: `${area?.name ?? AREA[t.area].label}, ${tablesLine(t.tables)}` },
    ...(menu ? [{ label: "Menu", value: `${menu.name}${t.pairing && menu.pairing ? ` with ${menu.pairing.name}` : ""}` }] : []),
  ];
}

/** The summary beside every step: the restaurant, the table, and what booking it takes. */
export function tableRail(ctx: PageCtx, row: T.Restaurant, photo: Photo, t: Table, money: { deposit: rules.Deposit | null; prepaid: rules.Prepaid | null; dueNow: number }, o: { title?: string; footer: Html; dueLabel?: string }): Html {
  const lines = dueLines(row, t, money);
  return summaryRail({
    title: o.title ?? "Your table",
    image: pic(ctx, photo),
    heading: t.restaurantName,
    lines: [`${row.neighbourhood}, ${row.city}`],
    rows: tableRows(row, t),
    body: lines.length ? priceBreakdown({ lines, total: { label: o.dueLabel ?? "To pay now", amount: money.dueNow } }) : `<p class="tt-nothing-due">${icon("check", "icon icon--sm")}<span>Nothing to pay now. You pay the restaurant on the night.</span></p>`,
    footer: o.footer,
  });
}

/** Until when cancelling is free, and what is lost after, for this table. */
export function termsLine(row: T.Restaurant, freeUntil: string, freeUntilHours: number, due: number, menuId: string | null): string {
  const menu = row.setMenus.find((m) => m.id === menuId);
  if (due <= 0) return `No deposit is held, so cancelling costs nothing. If you can, cancel by ${instant(freeUntil)}, ${freeUntilHours} hours before, so the table goes to someone else.`;
  return `Cancel by ${instant(freeUntil)} (${freeUntilHours} hours before${menu ? `, the ${menu.name}'s own time` : ""}) and the ${usdCents(due)} comes back in full. After that it is kept.`;
}

const STEPS_PAID = ["Your table", "Payment", "Confirmed"] as const;
const STEPS_FREE = ["Your table", "Confirmed"] as const;
export const flowSteps = (paid: boolean, current: number, back?: string): Html =>
  stepper({ label: "Booking steps", current, steps: (paid ? STEPS_PAID : STEPS_FREE).map((label, i) => (i === 0 && back ? { label, href: back } : { label })) });

/** How long a hold is still good: a countdown with scripts on, the time it lapses with them off. */
export function holdClock(expiresAt: string): Html {
  const at = new Date(expiresAt).toISOString().slice(11, 16);
  return `<div class="tt-hold" data-countdown="${esc(expiresAt)}" role="status">${icon("clock")}<p><strong>This table is held for you until ${esc(at)} (UTC)</strong><span class="tt-hold__left" data-countdown-left></span><span class="tt-hold__sub">Nobody else can book it until then. If the time runs out, the table is let go and you can hold it again if it is still free.</span></p></div>`;
}

export const tableOf = (h: HoldView): Table => ({ restaurantId: h.restaurantId, restaurantName: h.restaurantName, date: h.date, time: h.time, until: h.until, partySize: h.partySize, children: h.children, area: h.area, tables: h.tables, menuId: h.menuId, pairing: h.pairing });

const details = (v: { occasion?: string | undefined; note?: string | undefined }): Html =>
  `<div class="tt-details"><label class="field"><span class="field__label">The occasion <span class="field__optional">optional</span></span><select class="field__input field__select" name="occasion"><option value="">Nothing in particular</option>${Object.entries(OCCASION).map(([value, label]) => `<option${attrs({ value, selected: v.occasion === value })}>${esc(label)}</option>`).join("")}</select></label>
<label class="field"><span class="field__label">A note for the restaurant <span class="field__optional">optional</span></span><textarea class="field__input tt-textarea" name="note" maxlength="300" rows="3" placeholder="An allergy, a high chair, a quiet corner">${esc(v.note ?? "")}</textarea><span class="field__hint">Up to 300 characters. The restaurant reads it before you arrive.</span></label></div>`;

export interface ReviewData {
  hold: HoldView;
  row: T.Restaurant;
  photo: Photo;
  occasion?: string | undefined;
  note?: string | undefined;
  error?: string | undefined;
}

/** Step one: the held table, what it takes, what cancelling costs; the occasion and a note; then payment or the booking. */
export function reviewPage(ctx: PageCtx, d: ReviewData): Html {
  const h = d.hold;
  const t = tableOf(h);
  const menu = d.row.setMenus.find((m) => m.id === h.menuId);
  const back = restaurantHref(ctx, h.restaurantId, { date: h.date, time: h.time, partySize: h.partySize, children: h.children, menuId: h.menuId ?? undefined }, "#book");
  const paid = h.dueNow > 0;
  const terms = termsLine(d.row, h.cancellation.freeUntil, h.cancellation.freeUntilHours, h.dueNow, h.menuId);
  const changes = d.row.policy.changes.insideWindow === "refused" ? "Closer to the time than that, the restaurant takes no change." : "Closer to the time than that, the restaurant will still move you where it has room, but gives nothing back.";
  const pairingOffer = menu?.pairing && !h.pairing
    ? `<section class="tt-upsell"><div><p class="eyebrow">Make it an evening</p><p class="tt-upsell__title">Add ${esc(menu.pairing.name)} to every course</p><p>${esc(usd(menu.pairing.pricePerPerson))} a person, ${esc(usd(menu.pairing.pricePerPerson * h.partySize))} for your party, paid with the menu.</p></div>
<form method="post" action="${esc(href(ctx.prefix, `/restaurants/${encodeURIComponent(h.restaurantId)}/hold`))}">${Object.entries({ date: h.date, time: h.time, partySize: h.partySize, children: h.children, area: h.area, menuId: h.menuId ?? "", pairing: "1" }).map(([k, v]) => `<input type="hidden" name="${k}" value="${esc(String(v))}">`).join("")}${button({ label: "Add the drinks", variant: "secondary", size: "sm" })}</form></section>`
    : "";
  const tasting = !menu ? d.row.setMenus.find((m) => m.days.includes(rules.weekdayOf(h.date)) && h.partySize >= m.minParty && h.partySize <= m.maxParty) : undefined;
  const menuOffer = tasting
    ? `<section class="tt-upsell"><div><p class="eyebrow">On that evening</p><p class="tt-upsell__title">${esc(tasting.name)}: ${tasting.courses} courses</p><p>${esc(usd(tasting.pricePerPerson))} a person, seated at ${esc(tasting.seatings.join(" and "))}. Paid when you book.</p></div><a class="btn btn--secondary btn--sm" href="${esc(restaurantHref(ctx, h.restaurantId, { date: h.date, partySize: h.partySize, children: h.children, menuId: tasting.id }, "#book"))}">See the menu's tables</a></section>`
    : "";
  const action = paid
    ? `<form class="tt-flow-form" method="get" action="${esc(href(ctx.prefix, `/hold/${encodeURIComponent(h.holdId)}/pay`))}">${panel({ title: "For the restaurant", body: details(d) })}<div class="tt-flow-actions">${button({ label: "Continue to payment", size: "lg", icon: "lock" })}<a class="link" href="${esc(back)}">Choose another table</a></div></form>`
    : `<form class="tt-flow-form" method="post" action="${esc(href(ctx.prefix, `/hold/${encodeURIComponent(h.holdId)}/book`))}">${panel({ title: "For the restaurant", body: details(d) })}<div class="tt-flow-actions">${button({ label: "Confirm the reservation", size: "lg", icon: "check" })}<a class="link" href="${esc(back)}">Choose another table</a></div></form>`;
  const main = `${d.error ? notice({ tone: "error", title: "That did not go through", body: `<p>${esc(d.error)}</p>` }) : ""}${holdClock(h.expiresAt)}
${panel({ title: "The table", body: `<ul class="tt-table-facts"><li>${icon("calendar")}<span><strong>${esc(day(h.date))}</strong> at ${esc(h.time)}, until ${esc(clock(h.until))} (${esc(span(h.minutes))})</span></li><li>${icon("users")}<span>${esc(partyLine(h.partySize, h.children))}</span></li><li>${icon(AREA[h.area].icon)}<span>${esc(d.row.areas.find((a) => a.kind === h.area)?.name ?? AREA[h.area].label)}: ${esc(tablesLine(h.tables))}</span></li>${menu ? `<li>${icon("utensils")}<span>${esc(menu.name)}${h.pairing && menu.pairing ? `, with ${esc(menu.pairing.name)}` : ""}</span></li>` : ""}</ul>` })}
${paid ? "" : panel({ title: "What you pay", body: `<p class="tt-line">${icon("check")}<span>Nothing now. You pay the restaurant on the night.</span></p>` })}
${pairingOffer}${menuOffer}
${panel({ title: "If your plans change", body: `<p>${esc(terms)}</p><p class="tt-muted">You can change the date, time, party or seating from your reservation until then, subject to what is free. ${esc(changes)}</p>` })}
${action}`;
  return flowLayout({
    stepper: flowSteps(paid, 0),
    title: "Review your table",
    intro: `${h.restaurantName} · ${day(h.date)} at ${h.time}`,
    main,
    rail: tableRail(ctx, d.row, d.photo, t, h, { footer: `<p>${icon("info", "icon icon--sm")} ${esc(terms)}</p>` }),
  });
}

/** How a payment is chosen: the saved cards, then a new one whose fields open under it. */
export function paymentChoices(methods: readonly PaymentMethod[], chosen?: string, today?: string): Html {
  const pick = chosen ?? methods[0]?.id ?? "new";
  const expired = (m: PaymentMethod) => today !== undefined && `${m.expYear}-${String(m.expMonth).padStart(2, "0")}` < today.slice(0, 7);
  const choices: Choice[] = [
    ...methods.map((m, i) => ({ value: m.id, title: m.label, detail: [`Expires ${String(m.expMonth).padStart(2, "0")}/${m.expYear}${expired(m) ? " · expired" : ""}`], checked: pick === m.id, ...(i === 0 ? { badge: "Saved" } : {}) })),
    { value: "new", title: "A new card", detail: ["Used for this payment only; it is not saved."], checked: pick === "new", reveal: cardFields() },
  ];
  return choiceCards({ legend: "Pay with", name: "method", choices, hideLegend: true });
}

export interface PayData extends ReviewData {
  methods: readonly PaymentMethod[];
  chosen?: string | undefined;
}

/** Step two, when a table takes money: what is paid, and with what. */
export function paymentPage(ctx: PageCtx, d: PayData): Html {
  const h = d.hold;
  const back = href(ctx.prefix, `/hold/${encodeURIComponent(h.holdId)}`);
  const terms = termsLine(d.row, h.cancellation.freeUntil, h.cancellation.freeUntilHours, h.dueNow, h.menuId);
  const main = `${d.error ? notice({ tone: "error", title: "The payment did not go through", body: `<p>${esc(d.error)}</p><p>Nothing was charged and nothing was booked. Your table is still held: choose another card and try again.</p>` }) : ""}${holdClock(h.expiresAt)}
<form class="tt-flow-form" method="post" action="${esc(href(ctx.prefix, `/hold/${encodeURIComponent(h.holdId)}/book`))}" novalidate><input type="hidden" name="occasion" value="${esc(d.occasion ?? "")}"><input type="hidden" name="note" value="${esc(d.note ?? "")}">
${panel({ title: "Pay with", intro: h.prepaid ? "The menu is paid in full now." : "The deposit is charged now and comes off your bill on the night.", body: paymentChoices(d.methods, d.chosen, ctx.today) })}
<div class="tt-flow-actions">${button({ label: `Pay ${usdCents(h.dueNow)} and book`, size: "lg", icon: "lock" })}<a class="link" href="${esc(back)}">Back to your table</a></div>${secureLine("Card details travel encrypted, and we never show a saved card's number.")}
<p class="tt-muted">${esc(terms)} By booking you accept the restaurant's house rules and our <a class="link" href="${esc(href(ctx.prefix, "/help/terms"))}">terms</a>.</p></form>`;
  return flowLayout({ stepper: flowSteps(true, 1, back), title: "Payment", intro: `${h.restaurantName} · ${day(h.date)} at ${h.time}`, main, rail: tableRail(ctx, d.row, d.photo, tableOf(h), h, { footer: `<p>${icon("info", "icon icon--sm")} ${esc(terms)}</p>` }) });
}
