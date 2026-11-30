import { air } from "@benchme/scenarios";
import { attrs, button, esc, href, icon, picture as img, sectionHead, type Html, type PageCtx } from "@benchme/site-ui";
import type { Membership } from "../../domain/ports.js";
import { CITY_LINE, HERO, WING_BLUE, cityPhoto } from "../../photos.js";
import { day, flightsHref, picture, price, type Places } from "../parts.js";
import { bookingWidget } from "./widget.js";

export interface CityFare {
  airport: air.Airport;
  /** The lowest one-way total for one adult in the weeks ahead, and the day it is on; null when nothing can be booked. */
  from: number | null;
  date: string | null;
}

export interface HomeData {
  places: Places;
  /** Where the destinations are priced from. */
  origin: air.Airport;
  fares: CityFare[];
  membership: Membership | null;
  subscribed: boolean;
}

const PROMISES: readonly { icon: string; title: string; text: string }[] = [
  { icon: "refresh", title: "24 hours to change your mind", text: "any fare, full refund" },
  { icon: "receipt", title: "Every fee before you pay", text: "taxes and airport fees itemised" },
  { icon: "clock", title: "Connections from 45 minutes", text: "one hub, one terminal, one clock" },
  { icon: "child", title: "Children fly for 25% less", text: "ages 2 to 11, on every fare" },
];

/** The fare families as the home page sells them: the fare table's own words, and one line on who each is for. */
const FOR: Readonly<Record<air.FareFamilyId, string>> = {
  basic: "A seat and a cabin bag. Nothing you did not ask for.",
  standard: "A suitcase, a seat you choose, and room to change.",
  flex: "Change free, cancel for your money back.",
  business: "The front rows, the lounge, and no fees at all.",
};

/** One fare family as a card: what it includes, in the same order on every card so they read across. */
export function fareCard(f: air.FareFamilyInfo, o: { featured?: boolean; foot?: Html } = {}): Html {
  const row = (name: string, text: string, yes: boolean) => `<li class="${yes ? "is-yes" : "is-no"}">${icon(yes ? "check" : "minus", "icon icon--sm")}<span><strong>${esc(name)}</strong>${esc(text)}</span></li>`;
  return `<article class="tm-fare${o.featured ? " tm-fare--featured" : ""}" data-fare="${esc(f.id)}"><header class="tm-fare__head"><h3 class="tm-fare__name">${esc(f.name)}</h3>${o.featured ? `<span class="tm-fare__flag">Most chosen</span>` : ""}<p class="tm-fare__for">${esc(FOR[f.id])}</p></header>
<ul class="tm-fare__list">${row("Cabin bag", "One, up to 8 kg", true)}${row("Checked bags", f.checkedBags === 0 ? "From $38 each way" : `${f.checkedBags} included, 23 kg each`, f.checkedBags > 0)}${row("Seats", f.seats, f.id !== "basic")}${row("Changes", f.changes, f.id !== "basic")}${row("Refunds", f.refunds, f.id === "flex" || f.id === "business")}</ul>${o.foot ?? ""}</article>`;
}

function destination(ctx: PageCtx, d: HomeData, c: CityFare): Html {
  const link = c.date ? flightsHref(ctx, { from: d.origin.code, to: c.airport.code, depart: c.date, adults: 1, children: 0, infants: 0, cabin: "economy" }) : href(ctx.prefix, "/destinations");
  return `<a class="tm-dest" href="${esc(link)}"><span class="tm-dest__media">${img(picture(ctx, cityPhoto(c.airport.city)))}</span>
<span class="tm-dest__body"><span class="tm-dest__code">${esc(d.origin.code)} ${icon("arrow-right", "icon icon--xs")} ${esc(c.airport.code)}</span><span class="tm-dest__city">${esc(c.airport.city)}</span><span class="tm-dest__line">${esc(CITY_LINE[c.airport.city] ?? "")}</span>
<span class="tm-dest__foot">${c.from !== null && c.date ? `<span class="tm-dest__from">one way from ${price(c.from)}</span><span class="tm-dest__when">${esc(day(c.date))}</span>` : `<span class="tm-dest__from">No flights in the next four weeks</span>`}</span></span></a>`;
}

export function homePage(ctx: PageCtx, d: HomeData): Html {
  const hero = `<section class="tm-hero" data-section="hero"><div class="tm-hero__media">${img(picture(ctx, HERO), { eager: true, sizes: "(min-width: 1000px) 60vw, 100vw" })}</div>
<div class="container tm-hero__inner"><div class="tm-hero__copy"><p class="eyebrow">Six cities · eight routes · 70 flights a day</p>
<h1 class="tm-hero__title">The short way<br>between <em>six cities.</em></h1>
<p class="tm-hero__text">Every route several times a day, every fee shown before you pay, and 24 hours to change your mind on any fare.</p></div>
<div class="tm-hero__search">${bookingWidget(ctx, d.places, { from: d.origin.code })}</div></div></section>`;

  const promises = `<section class="tm-promises" aria-label="Why fly with us"><div class="container"><ul>${PROMISES.map((p) => `<li>${icon(p.icon)}<span><strong>${esc(p.title)}</strong>${esc(p.text)}</span></li>`).join("")}</ul></div></section>`;

  const origins = d.places.airports.map((a) => `<li><a${attrs({ class: "tm-chip", href: href(ctx.prefix, `/?origin=${a.code}#destinations`), "aria-current": a.code === d.origin.code ? "true" : undefined })}>${esc(a.city)}</a></li>`).join("");
  const destinations = `<section class="section" id="destinations" data-section="destinations"><div class="container">${sectionHead({ eyebrow: "Destinations", title: `Where to from ${d.origin.city}`, intro: "The lowest one-way fare for one adult in the next four weeks, taxes and fees included.", link: { label: "All destinations", href: href(ctx.prefix, "/destinations") } })}
<nav class="tm-origins" aria-label="Flying from"><span>Flying from</span><ul>${origins}</ul></nav>
<div class="tm-dests">${d.fares.map((c) => destination(ctx, d, c)).join("")}</div></div></section>`;

  const families = `<section class="section section--alt" id="fares" data-section="fares"><div class="container">${sectionHead({ eyebrow: "Fares", title: "Pay for what you will use", intro: "Three fares in economy and one in Business, on every flight. The difference is bags, seats, and what happens when plans change.", link: { label: "Fares compared in full", href: href(ctx.prefix, "/fares") } })}
<div class="tm-fares">${air.FARE_FAMILY_INFO.map((f) => fareCard(f, { featured: f.id === "standard" })).join("")}</div>
<p class="tm-fares__note">${icon("info", "icon icon--sm")}<span>Whatever the fare, a trip can be cancelled for a full refund in the 24 hours after it is booked. <a class="link" href="${esc(href(ctx.prefix, "/help/changes-and-refunds"))}">Changes and refunds</a></span></p></div></section>`;

  const dates = [-1, 0, 1, 2].map((n) => air.addDays(ctx.today, n));
  const status = `<section class="tm-status-band" id="status" data-section="status"><div class="container tm-status-band__inner"><div class="tm-status-band__copy"><p class="eyebrow">Flight status</p><h2>Is it on time?</h2><p>Departure and arrival times for any Tallowmere flight, yesterday to the day after tomorrow.</p></div>
<form class="tm-status-form" method="get" action="${esc(href(ctx.prefix, "/status"))}"><label class="tm-status-form__field"><span>Flight number</span><input type="text" name="flight" placeholder="TM204" autocomplete="off" autocapitalize="characters" pattern="[A-Za-z]{2} ?[0-9]{3}" required></label>
<label class="tm-status-form__field"><span>Date</span><select name="date">${dates.map((iso, i) => `<option${attrs({ value: iso, selected: i === 1 })}>${esc(i === 1 ? `Today, ${day(iso)}` : day(iso))}</option>`).join("")}</select></label>
<button class="btn btn--lg tm-btn-sun" type="submit"><span>Check status</span></button>
<p class="tm-status-form__alt">No flight number? <a href="${esc(href(ctx.prefix, "/status"))}">Look it up by route</a></p></form></div></section>`;

  const m = d.membership;
  const tailwind = `<section class="tm-tailwind" id="tailwind" data-section="tailwind"><div class="container tm-tailwind__inner"><div class="tm-tailwind__media">${img(picture(ctx, WING_BLUE))}</div>
<div class="tm-tailwind__copy"><p class="eyebrow">Tallowmere Tailwind</p><h2 class="tm-tailwind__title">${m ? `You fly as ${esc(m.tierName)}.` : "Fly more. Carry more."}</h2>
<p>${m ? `Member ${esc(m.memberNumber)}, since ${m.since}. ${m.benefits.length ? `${esc(m.benefits.join(" and "))} on every fare, for everyone you book.` : "Your number is on every booking you make while signed in."}` : "Join free and start at Breeze. Reach Gale, and the first checked bag and standard seats are free on every fare, Basic included, for everyone on your booking."}</p>
<ul class="tm-tiers"><li><span class="tm-tier tm-tier--breeze">Breeze</span><span>Where everyone starts. Your trips and cards in one place.</span></li><li><span class="tm-tier tm-tier--gale">Gale</span><span>First checked bag free. Standard seats free.</span></li></ul>
<div class="tm-tailwind__actions">${m || ctx.user ? button({ label: "Your membership", href: href(ctx.prefix, "/account") }) : button({ label: "Join free", href: href(ctx.prefix, "/signup") })}${button({ label: "How Tailwind works", href: href(ctx.prefix, "/tailwind"), variant: "secondary" })}</div></div></div></section>`;

  const thanks = d.subscribed ? `<div class="container"><p class="notice notice--ok tm-subscribed" role="status" id="subscribed">${icon("check")}<span class="notice__body">You are on the list. The first fare alert arrives on Monday.</span></p></div>` : "";

  return `${hero}${promises}${destinations}${families}${status}${tailwind}${thanks}`;
}
