import { TablesTypes as T, tablesRules as rules } from "@benchme/scenarios";
import { attrs, esc, href, icon, list, plural, query, type Html, type PageCtx } from "@benchme/site-ui";
import { lookingQuery, restaurantHref } from "../parts.js";
import { AREA, COURSE, DIETARY, DRESS, FEATURE, SUITS, WEEKDAY, day, span, usd } from "../words.js";
import type { Asking } from "./restaurant-book.js";

/** The parts of a restaurant's page that say what it is: the menu, the set menus, the hours, the rooms, the house rules. */

const cap = (s: string): string => `${s[0]?.toUpperCase() ?? ""}${s.slice(1)}`;

export function aboutBlock(view: rules.RestaurantView, row: T.Restaurant): Html {
  const facts: { icon: string; label: string; value: string }[] = [
    { icon: "utensils", label: "Cooking", value: `${view.cuisine === "plant-based" ? "Plant-based" : cap(view.cuisine)}, about $${view.typicalSpend} a head before drinks` },
    { icon: "user", label: "Dress", value: DRESS[view.dressCode] },
    { icon: "clock", label: "Your table", value: `${span(row.turnTimes[0]?.minutes ?? 120)} for two, longer for more` },
    { icon: "glass", label: "Your own wine", value: row.corkage.allowed ? `Welcome, ${usd(row.corkage.feePerBottle ?? 0)} corkage a bottle` : "Not opened here" },
  ];
  const provides = [...view.dietary.map((d) => DIETARY[d]), ...view.features.map((f) => FEATURE[f].label)];
  return `<section class="tt-block" id="about" aria-labelledby="about-title"><h2 id="about-title">About ${esc(view.name)}</h2><p class="tt-lede">${esc(view.description)}</p>
<ul class="tt-facts">${facts.map((f) => `<li>${icon(f.icon)}<span><span class="tt-facts__label">${esc(f.label)}</span><span class="tt-facts__value">${esc(f.value)}</span></span></li>`).join("")}</ul>
${provides.length ? `<ul class="tt-tags tt-tags--lg">${provides.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>` : ""}</section>`;
}

const allergens = (item: T.MenuItem): string => (item.allergens.length ? `Contains ${list(item.allergens)}` : "No listed allergens");

export function menuBlock(ctx: PageCtx, view: rules.RestaurantView, items: readonly T.MenuItem[], filter: T.DishSuits | undefined, a: Asking): Html {
  const link = (suits?: T.DishSuits) => href(ctx.prefix, `/restaurants/${encodeURIComponent(view.id)}${query({ ...lookingQuery(a), area: a.area, menuId: a.menuId, suits })}#menu`);
  const tabs = [`<li><a${attrs({ class: "tt-filter", href: link(), "aria-current": !filter ? "true" : undefined })}>Everything</a></li>`, ...T.DISH_SUITS.map((s) => `<li><a${attrs({ class: "tt-filter", href: link(s), "aria-current": filter === s ? "true" : undefined })}>${esc(SUITS[s].label)}</a></li>`)].join("");
  const sections = T.COURSES.map((course) => {
    const dishes = items.filter((i) => i.course === course);
    if (dishes.length === 0) return "";
    return `<div class="tt-course"><h3 class="tt-course__title">${esc(COURSE[course])}</h3><ul class="tt-dishes">${dishes
      .map((i) => `<li class="tt-dish"><div class="tt-dish__head"><span class="tt-dish__name">${esc(i.name)}</span>${i.suits.map((s) => `<abbr class="tt-diet" title="${esc(SUITS[s].label)}">${SUITS[s].mark}</abbr>`).join("")}<span class="tt-dish__dots" aria-hidden="true"></span><span class="tt-dish__price">${esc(usd(i.price))}</span></div><p class="tt-dish__text">${esc(i.description)}</p><p class="tt-dish__allergens">${esc(allergens(i))}</p></li>`)
      .join("")}</ul></div>`;
  }).join("");
  const empty = items.length === 0 ? `<p class="tt-muted">Nothing on the menu is marked ${esc(SUITS[filter as T.DishSuits].label.toLowerCase())}. Ask the restaurant when you book: kitchens can often adapt a dish.</p>` : "";
  return `<section class="tt-block" id="menu" aria-labelledby="menu-title"><div class="tt-block__head"><h2 id="menu-title">The menu</h2><p>À la carte, as served now. ${Object.values(SUITS).map((s) => `${s.mark} ${s.label.toLowerCase()}`).join(" · ")}.</p></div>
<nav aria-label="Show dishes that suit"><ul class="tt-filters">${tabs}</ul></nav>${empty}<div class="tt-menu">${sections}</div></section>`;
}

export function setMenusBlock(ctx: PageCtx, view: rules.RestaurantView, a: Asking): Html {
  if (view.setMenus.length === 0) return "";
  const cards = view.setMenus
    .map((m) => {
      const days = m.days.length === 7 ? "every day" : list(m.days.map((d) => WEEKDAY[d]));
      return `<article class="tt-setmenu"><p class="eyebrow">${m.kind === "tasting" ? "Tasting menu" : "Set menu"} · ${plural(m.courses, "course")}</p><h3 class="tt-setmenu__name">${esc(m.name)}</h3><p>${esc(m.description)}</p>
<dl class="tt-setmenu__facts"><div><dt>Price</dt><dd>${esc(usd(m.pricePerPerson))} a person</dd></div>${m.pairing ? `<div><dt>With ${esc(m.pairing.name)}</dt><dd>${esc(usd(m.pairing.pricePerPerson))} a person more</dd></div>` : ""}<div><dt>Served</dt><dd>${esc(cap(days))}, seated at ${esc(m.seatings.join(" and "))}</dd></div><div><dt>Where</dt><dd>${esc(AREA[m.area].label)}, ${m.minParty === m.maxParty ? plural(m.minParty, "guest") : `${m.minParty} to ${m.maxParty} guests`}, ${esc(span(m.minutes))}</dd></div><div><dt>Paying</dt><dd>In full when you book; refundable until ${m.refundableUntilHours} hours before</dd></div>${m.suits.length ? `<div><dt>Suits</dt><dd>${esc(list(m.suits.map((s) => SUITS[s].label.toLowerCase())))}</dd></div>` : ""}</dl>
<a class="btn btn--secondary btn--sm" href="${esc(restaurantHref(ctx, view.id, { ...a, menuId: m.id, time: undefined }, "#book"))}">Book this menu</a></article>`;
    })
    .join("");
  return `<section class="tt-block" id="set-menus" aria-labelledby="set-menus-title"><div class="tt-block__head"><h2 id="set-menus-title">Set and tasting menus</h2><p>Paid for in full when you book, with their own cancellation time. A service charge, where the house adds one, is included in what you pay.</p></div><div class="tt-setmenus">${cards}</div></section>`;
}

/** A small, stable number from a string: the same restaurant's drawing is the same every time. */
function hash(s: string): number {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return h;
}

/**
 * Where the restaurant is, drawn: a few streets of its neighbourhood, the water where it is on the water, and a pin.
 * An illustration for the address beside it, not a map to navigate by; no map is fetched from anywhere.
 */
export function streetDrawing(view: Pick<rules.RestaurantView, "id" | "name" | "neighbourhood" | "features">): Html {
  const h = hash(view.id);
  const at = (n: number, span: number, from: number) => from + ((h >>> n) % span);
  const water = view.features.includes("waterfront") ? `<path d="M0 ${at(1, 20, 150)} C 90 ${at(3, 30, 130)}, 200 ${at(5, 30, 175)}, 360 ${at(7, 20, 145)} L360 200 L0 200 Z" fill="#D5E2DF"/>` : "";
  const park = `<rect x="${at(9, 120, 20)}" y="${at(11, 40, 18)}" width="${at(13, 40, 60)}" height="${at(15, 20, 40)}" rx="6" fill="#DCE5CF"/>`;
  const big = [`M0 ${at(2, 40, 70)} L360 ${at(4, 50, 60)}`, `M${at(6, 80, 120)} 0 L${at(8, 80, 150)} 200`];
  const small = [`M0 ${at(10, 30, 20)} L360 ${at(12, 30, 30)}`, `M${at(14, 50, 20)} 0 L${at(16, 50, 40)} 200`, `M${at(18, 60, 260)} 0 L${at(20, 50, 280)} 200`, `M0 ${at(22, 20, 118)} L360 ${at(24, 30, 112)}`];
  const label = view.neighbourhood.length > 16 ? `${view.neighbourhood.slice(0, 15)}…` : view.neighbourhood;
  return `<svg class="tt-streets" viewBox="0 0 360 200" role="img" aria-label="${esc(`A drawing of ${view.name}'s corner of ${view.neighbourhood}`)}"><rect width="360" height="200" fill="#EFE5D8"/>${park}${water}
<g fill="none" stroke="#FFFDF9" stroke-linecap="round">${small.map((d) => `<path d="${d}" stroke-width="6"/>`).join("")}${big.map((d) => `<path d="${d}" stroke-width="12"/>`).join("")}</g>
<text x="14" y="190" style="font-family: var(--font-display); font-style: italic; font-size: 15px" fill="#8A7A70">${esc(label)}</text>
<g transform="translate(${at(26, 60, 150)} ${at(28, 30, 62)})"><path d="M0 34C-12 18-16 12-16 4a16 16 0 0 1 32 0c0 8-4 14-16 30Z" fill="#7B1E2E"/><circle cx="0" cy="4" r="6" fill="#FFF7EE"/></g></svg>`;
}

export function hoursBlock(view: rules.RestaurantView, today: string): Html {
  const span2 = (h: T.ServiceHours | null) => (h ? `${h.opens}–${h.lastSeating}` : "—");
  const rows = T.WEEKDAYS.map((w) => {
    const h = view.hours[w];
    const closed = view.closedDay === w || (!h?.lunch && !h?.dinner);
    return `<tr${attrs({ class: rules.weekdayOf(today) === w ? "is-today" : undefined })}><th scope="row">${esc(WEEKDAY[w])}</th>${closed ? `<td colspan="2" class="tt-hours__closed">Closed</td>` : `<td>${esc(span2(h?.lunch ?? null))}</td><td>${esc(span2(h?.dinner ?? null))}</td>`}</tr>`;
  }).join("");
  const closures = view.closures.filter((c) => c.date >= today);
  return `<section class="tt-block" id="hours" aria-labelledby="hours-title"><div class="tt-block__head"><h2 id="hours-title">Opening hours</h2><p>The first and the last seating of each sitting.</p></div>
<div class="tt-hours"><table class="tt-hours__table"><thead><tr><th scope="col"><span class="visually-hidden">Day</span></th><th scope="col">Lunch</th><th scope="col">Dinner</th></tr></thead><tbody>${rows}</tbody></table>
<div class="tt-hours__aside"><p class="tt-book__label">Closed besides</p>${closures.length ? `<ul class="tt-closures">${closures.map((c) => `<li><strong>${esc(day(c.date))}</strong><span>${esc(cap(c.reason))}</span></li>`).join("")}</ul>` : `<p class="tt-muted">No other closures in the coming weeks.</p>`}
<div class="tt-where">${streetDrawing(view)}<p class="tt-where__line">${icon("pin", "icon icon--sm")}<span>${esc(view.address)}</span></p><p class="tt-where__line">${icon("phone", "icon icon--sm")}<span>${esc(view.phone)}</span></p></div></div></div></section>`;
}

export function seatingBlock(view: rules.RestaurantView, row: T.Restaurant, today: string): Html {
  const items = view.areas
    .map((a) => {
      const kind = a.kind as T.AreaKind;
      const notes = [
        `Tables for up to ${a.largestTable}`,
        a.minParty ? `for parties of ${a.minParty} or more` : "",
        kind === "terrace" ? (a.covered ? (a.heated ? "covered and heated, open all year" : "covered, open all year") : a.opensOn && a.opensOn > today ? `open to the sky; the season opens ${day(a.opensOn)}` : "open to the sky") : "",
        row.policy.children.notSeatedIn.includes(kind) ? "no under-12s" : "",
        row.policy.deposits.some((d) => d.trigger === "area" && d.area === kind) ? "booked with a deposit" : "",
      ].filter(Boolean);
      return `<li class="tt-area"><span class="tt-area__icon">${icon(AREA[kind].icon)}</span><span><span class="tt-area__name">${esc(a.name)}</span><span class="tt-area__kind">${esc(AREA[kind].label)}</span><span class="tt-area__notes">${esc(cap(notes.join(", ")))}</span></span></li>`;
    })
    .join("");
  return `<section class="tt-block" id="seating" aria-labelledby="seating-title"><div class="tt-block__head"><h2 id="seating-title">Where you can sit</h2><p>Choose a part of the room when you book, or let us find the table.</p></div><ul class="tt-areas">${items}</ul></section>`;
}

/** The policy as a glance (from the values the rules enforce) and in the restaurant's own words (its house rules). */
export function policyBlock(view: rules.RestaurantView, row: T.Restaurant): Html {
  const p = row.policy;
  const deposits = p.deposits.length ? p.deposits.map((d) => (d.trigger === "party-size" ? `${usd(d.perPerson)} a person for ${d.minParty} or more` : d.trigger === "prime-time" ? `${usd(d.perPerson)} a person, ${list(d.days.map((x) => WEEKDAY[x]))} ${d.from}–${d.to}` : `${usd(d.perPerson)} a person at the ${AREA[d.area].label.toLowerCase()}`)).join("; ") : "None for a table";
  const glance = [
    { icon: "card", label: "Deposit", value: deposits },
    { icon: "calendar", label: "Free cancellation", value: `Until ${p.cancellation.freeUntilHours} hours before` },
    { icon: "refresh", label: "Changes after that", value: p.changes.insideWindow === "refused" ? "Not taken" : "Taken, nothing refunded" },
    { icon: "users", label: "Online bookings", value: `Up to ${p.maxOnlineParty} guests${p.privateDining ? `; private dining to ${p.privateDining.maxParty}` : ""}` },
    { icon: "child", label: "Children", value: [p.children.notSeatedIn.length ? `not at the ${list(p.children.notSeatedIn.map((k) => AREA[k].label.toLowerCase()))}` : "welcome everywhere", p.children.outBy ? `out by ${p.children.outBy}` : ""].filter(Boolean).join(", ") },
    { icon: "receipt", label: "Service charge", value: row.serviceCharge ? `${row.serviceCharge.percent}%${row.serviceCharge.minParty > 1 ? ` for ${row.serviceCharge.minParty} or more` : ""}` : "None added" },
    { icon: "glass", label: "Corkage", value: row.corkage.allowed ? `${usd(row.corkage.feePerBottle ?? 0)} a bottle` : "No bottles from outside" },
    { icon: "user", label: "Dress", value: DRESS[view.dressCode] },
  ];
  const rules_ = view.houseRules.map((h) => `<div class="tt-rule"><dt>${esc(h.title)}</dt><dd>${esc(h.text)}</dd></div>`).join("");
  return `<section class="tt-block" id="good-to-know" aria-labelledby="policy-title"><div class="tt-block__head"><h2 id="policy-title">Good to know before you book</h2><p>The house rules, in the restaurant's own words. They decide what a booking costs and what cancelling gives back.</p></div>
<ul class="tt-glance">${glance.map((g) => `<li>${icon(g.icon)}<span><span class="tt-glance__label">${esc(g.label)}</span><span class="tt-glance__value">${esc(g.value)}</span></span></li>`).join("")}</ul><dl class="tt-rules">${rules_}</dl></section>`;
}
