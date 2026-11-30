import type { StaysReview } from "@benchme/scenarios";
import { badge, breadcrumb, button, counter, date, dateRange, esc, facts, gallery, href, icon, money, notice, pager, picture as img, plural, query, reviewList, reviewSummary, score, stars, type Html, type PageCtx, type PageSlice } from "@benchme/site-ui";
import { galleryOf, roomPhoto, type Place } from "../../photos.js";
import { bookableDates } from "../../service/stays.js";
import type { RateView, RoomView, StayView } from "../../service/views.js";
import { AMENITY, KIND_LABEL, PER, keyFacts, lookingLine, lookingQuery, picture, searchHref, stayHref, type Looking } from "../parts.js";

export interface StayData {
  stay: StayView;
  place: Place;
  looking: Looking;
  reviews: PageSlice<StaysReview>;
  allReviews: readonly StaysReview[];
  member: boolean;
  /** Why the dates asked could not be priced, in the site's words. */
  problem?: string | undefined;
}

const BANDS: readonly { label: string; test: (r: number) => boolean }[] = [
  { label: "Exceptional 9+", test: (r) => r >= 9 },
  { label: "Very good 8", test: (r) => r === 8 },
  { label: "Good 7", test: (r) => r === 7 },
  { label: "Fair 5–6", test: (r) => r >= 5 && r <= 6 },
  { label: "Poor 1–4", test: (r) => r <= 4 },
];

function rateRow(ctx: PageCtx, d: StayData, room: RoomView, rate: RateView): Html {
  const { stay, looking } = d;
  const dated = rate.total !== null;
  const perks = [rate.breakfastIncluded ? "Breakfast included" : "", rate.freeCancellationUntil ? `Free cancellation until ${date(rate.freeCancellationUntil)}` : ""].filter(Boolean);
  // What the perk already says is not said twice: the terms line is then what follows the deadline.
  const said = dated ? rate.terms.replace(/\d{4}-\d{2}-\d{2}/g, (iso) => date(iso)) : rate.terms;
  const terms = rate.freeCancellationUntil ? said.split(". ").slice(1).join(". ") : said;
  const bookable = dated && room.fits && (room.left ?? 0) > 0;
  const reserve = bookable
    ? button({ label: "Reserve", size: "sm", href: href(ctx.prefix, `/book${query({ stayId: stay.id, roomId: room.roomId, ratePlan: rate.ratePlan, ...lookingQuery(looking) })}`) })
    : dated
      ? `<span class="ls-rate__off">${room.fits ? "Sold out for these dates" : "Too small for your party"}</span>`
      : button({ label: "Choose dates", size: "sm", variant: "secondary", href: "#dates" });
  const price = dated
    ? `<p class="ls-rate__amount"><strong>${esc(money(rate.nightly))}</strong> a night</p><p class="ls-rate__total">${esc(money(rate.total as number, { cents: true }))} in all, taxes and fees in</p>`
    : `<p class="ls-rate__amount">from <strong>${esc(money(rate.nightly))}</strong> a night</p>`;
  return `<li class="ls-rate" data-rate-plan="${esc(rate.ratePlan)}"><div class="ls-rate__what"><p class="ls-rate__name">${esc(rate.name)}${rate.ratePlan === "non-refundable" ? ` ${badge("Lowest price", "highlight")}` : ""}</p>
${perks.length ? `<ul class="ls-rate__perks">${perks.map((p) => `<li>${icon("check", "icon icon--xs")}<span>${esc(p)}</span></li>`).join("")}</ul>` : ""}<p class="ls-rate__terms">${esc(terms)}</p></div>
<div class="ls-rate__price">${price}${reserve}</div></li>`;
}

function roomCard(ctx: PageCtx, d: StayData, room: RoomView, index: number): Html {
  const bits = [`Sleeps ${room.sleeps}`, room.beds, `${room.sizeSqm} m²`, room.view ? `Looks onto ${room.view}` : "", room.stepFree ? "Step-free, roll-in shower" : ""].filter(Boolean);
  const left = room.left !== null && room.fits ? (room.left === 0 ? badge("Sold out", "error") : room.left === 1 ? badge("1 room left", "warn") : "") : "";
  return `<article class="ls-room" id="room-${esc(room.roomId)}" data-room="${esc(room.roomId)}"><div class="ls-room__top"><div class="ls-room__media">${img(picture(ctx, roomPhoto(d.stay, index, room.name)))}</div>
<div class="ls-room__body"><header class="ls-room__head"><h3 class="ls-room__name">${esc(room.name)}</h3>${left}</header><ul class="ls-room__facts">${bits.map((b) => `<li>${esc(b)}</li>`).join("")}</ul>${room.fits ? "" : `<p class="ls-room__note">${esc(room.fitNote ?? "")}</p>`}</div></div>
<ul class="ls-rates">${room.rates.map((r) => rateRow(ctx, d, room, r)).join("")}</ul></article>`;
}

function datesCard(ctx: PageCtx, d: StayData): Html {
  const { stay, looking } = d;
  const { min, max } = bookableDates(ctx.today);
  const cheapest = stay.rooms.flatMap((r) => (r.fits && (r.left ?? 1) > 0 ? r.rates : [])).sort((a, b) => (a.total ?? a.nightly) - (b.total ?? b.nightly))[0];
  const lead = cheapest
    ? cheapest.total !== null
      ? `<p class="ls-book__price"><strong>${esc(money(cheapest.nightly))}</strong> a night</p><p class="ls-book__note">${esc(money(cheapest.total, { cents: true }))} in all for ${plural(stay.ask?.nights ?? 0, "night")}</p>`
      : `<p class="ls-book__price">from <strong>${esc(money(cheapest.nightly))}</strong> a night</p><p class="ls-book__note">Add dates for the price of your stay</p>`
    : `<p class="ls-book__note">Nothing is free for those dates and that party.</p>`;
  return `<aside class="ls-book" id="dates" aria-label="Dates and guests">${lead}
<form class="ls-book__form" method="get" action="${esc(stayHref(ctx, stay.id))}"><div class="ls-book__dates" data-ui="date-range" data-label="Dates">
<label><span class="search-bar__label">Check-in</span><input type="date" name="checkIn" value="${esc(looking.checkIn ?? "")}" min="${min}" max="${max}" data-role="from"></label>
<label><span class="search-bar__label">Check-out</span><input type="date" name="checkOut" value="${esc(looking.checkOut ?? "")}" min="${min}" max="${max}" data-role="to"></label></div>
${counter({ label: "Adults", name: "adults", value: looking.adults, min: 1, max: 10 })}${counter({ label: "Children", hint: "under 12", name: "children", value: looking.children, min: 0, max: 8 })}${stay.pets.allowed ? counter({ label: "Pets", name: "pets", value: looking.pets, min: 0, max: stay.pets.max }) : ""}
${button({ label: stay.ask ? "Update prices" : "Check availability", block: true })}</form>
<ul class="ls-book__promises"><li>${icon("check", "icon icon--xs")}<span>No booking fees</span></li><li>${icon("check", "icon icon--xs")}<span>Taxes and fees shown before you pay</span></li>${
    stay.memberDiscountPct > 0 ? `<li>${icon("check", "icon icon--xs")}<span>${d.member ? `Your member rate: ${stay.memberDiscountPct}% off` : `Members save ${stay.memberDiscountPct}% here`}</span></li>` : ""
  }</ul></aside>`;
}

function policies(stay: StayView): Html {
  const rows: [string, string][] = [
    ["Check-in and check-out", `Check-in from ${stay.checkInFrom}. Check-out by ${stay.checkOutUntil}.`],
    ["Shortest stay", stay.minNights > 1 ? `${stay.minNights} nights.` : "One night."],
    ["Children", stay.children.welcome ? "Welcome. A child is anyone under 12; children stay free in the room's existing beds." : "Adults only: this house does not take guests under 12."],
    ["Pets", stay.pets.allowed ? `Welcome, up to ${stay.pets.max} a room, for ${money(stay.pets.feePerStay)} a stay.` : "Not allowed."],
    ["City tax", stay.cityTaxPerAdultPerNight > 0 ? `${money(stay.cityTaxPerAdultPerNight, { cents: true })} per adult per night, in every price shown with dates.` : `${stay.city} charges no city tax.`],
    ...stay.fees.map((f): [string, string] => [f.label, `${money(f.amount)} ${f.per === "night" ? "a night" : "a stay"}, in every price shown with dates.`]),
    ["Changing a booking", `Free until the booking's free-change date. After it, ${money(stay.lateChangeFee)}. Saver rates cannot be changed.`],
    ["Accessibility", stay.stepFreeEntrance ? `Step-free entrance.${stay.rooms.some((r) => r.stepFree) ? ` Step-free room: ${stay.rooms.filter((r) => r.stepFree).map((r) => r.name).join(", ")}.` : " No step-free room."}` : "The entrance has steps, and no room is step-free."],
  ];
  return `<dl class="definitions">${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>`;
}

export function stayPage(ctx: PageCtx, d: StayData): Html {
  const { stay, looking } = d;
  const photos = galleryOf(stay, d.place, stay.rooms.map((r) => r.name)).map((p) => picture(ctx, p));
  const crumbs = breadcrumb([{ label: "Stays", href: searchHref(ctx, {}) }, { label: stay.city, href: searchHref(ctx, { city: stay.city, ...lookingQuery(looking) }) }, { label: stay.name }]);
  const head = `<header class="ls-stay__head"><div><p class="eyebrow">${esc(KIND_LABEL[stay.kind])} · ${esc(stay.neighbourhood)}, ${esc(stay.city)}</p><h1 class="ls-stay__name">${esc(stay.name)}${stay.stars ? ` ${stars(stay.stars, `${stay.stars}-star`)}` : ""}</h1><p class="ls-stay__address">${icon("pin", "icon icon--sm")}<span>${esc(stay.address)}</span></p></div>
<a class="ls-stay__score" href="#reviews">${score({ value: stay.reviewScore, word: stay.reviewWord, count: stay.reviewCount, size: "lg" })}</a></header>`;
  const eventNote = stay.event ? notice({ tone: "info", title: `${stay.event.name} is on, ${dateRange(stay.event.from, stay.event.to)}`, body: `<p>${esc(stay.city)} is busy on those nights, and rooms cost more.</p>` }) : "";
  const problem = d.problem ? notice({ tone: "warn", title: "We could not price those dates", body: `<p>${esc(d.problem)}</p>` }) : "";
  const about = `<section class="ls-block"><h2>About ${esc(stay.name)}</h2>${stay.description.map((p) => `<p>${esc(p)}</p>`).join("")}<ul class="ls-highlights">${stay.highlights.map((h) => `<li>${esc(h)}</li>`).join("")}</ul></section>`;
  const rooms = `<section class="ls-block" id="rooms"><div class="ls-block__head"><h2>Rooms and rates</h2><p>${esc(stay.ask ? lookingLine(looking, stay.ask.nights) : "Add dates to see prices for your stay and what is free.")}</p></div>${eventNote}${problem}<div class="ls-rooms">${stay.rooms.map((r, i) => roomCard(ctx, d, r, i)).join("")}</div></section>`;
  const amenities = `<section class="ls-block"><h2>What it has</h2>${facts(stay.amenities.map((a) => ({ icon: AMENITY[a].icon, label: AMENITY[a].label })), "grid")}${
    stay.extras.length ? `<h3 class="ls-block__sub">Extras you can add</h3><ul class="ls-extras">${stay.extras.map((e) => `<li><span><strong>${esc(e.label)}</strong> ${esc(e.detail)}</span><span>${esc(money(e.price))} ${esc(PER[e.per] ?? "")}</span></li>`).join("")}</ul>` : ""
  }</section>`;
  const bands = BANDS.map((b) => ({ label: b.label, count: d.allReviews.filter((r) => b.test(r.rating)).length }));
  const reviews = `<section class="ls-block" id="reviews"><h2>What guests say</h2><div class="ls-reviews">${reviewSummary({ score: stay.reviewScore, word: stay.reviewWord, count: stay.reviewCount, bands })}<div>${reviewList({
    reviews: d.reviews.items.map((r) => ({ author: r.author, about: `Travelled as ${r.trip === "solo" ? "a solo guest" : r.trip === "business" ? "a business guest" : `a ${r.trip}`}`, date: date(r.date), rating: r.rating, title: r.title, body: r.body })),
    pager: pager({ page: d.reviews.page, pages: d.reviews.pages, hrefFor: (n) => `${stayHref(ctx, stay.id, looking)}${Object.keys(lookingQuery(looking)).length ? "&" : "?"}reviews=${n}#reviews`, label: "Pages of reviews" }),
  })}</div></div></section>`;
  const know = `<section class="ls-block" id="policies"><h2>Good to know</h2>${policies(stay)}<p class="ls-block__more"><a class="link" href="${esc(href(ctx.prefix, "/help/cancellation"))}">How cancellation works</a> · <a class="link" href="${esc(href(ctx.prefix, "/help/taxes-and-fees"))}">Taxes and fees</a></p></section>`;
  return `<div class="container">${crumbs}${head}${gallery({ images: photos, label: `Photographs of ${stay.name}` })}
<div class="ls-stay__strip">${facts(keyFacts(stay), "strip")}</div>
<div class="ls-stay__grid"><div class="ls-stay__main">${about}${rooms}${amenities}${reviews}${know}</div>${datesCard(ctx, d)}</div></div>`;
}
