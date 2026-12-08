import { TablesTypes as T, tablesRules as rules, usd } from "@benchme/scenarios";
import { PRICE_CURRENCY, given, priceOf } from "@benchme/site-kit";
import type { HoldView } from "../../db/tables-repo.js";
import type { AMENITIES, DAYS, DIETS, PRICE_RANGES, RESTAURANT_SORTS } from "./shapes.js";
import { heldSlotIdOf, slotIdOf, type Slot } from "./slot-id.js";

/**
 * Thistlecombe Tables' own answers in the catalog's shapes. Nothing here decides anything: a seating time that is
 * free, a deposit, what cancelling gives back are the site's (`TablesRepo`, over @benchme/scenarios' rules), read
 * once and renamed.
 */
type PriceRange = (typeof PRICE_RANGES)[number];
type Diet = (typeof DIETS)[number];
type Day = (typeof DAYS)[number];
/** The party and the day a read was asked about, for the ids of the slots it answers with. */
export type Asked = Pick<Slot, "date" | "partySize" | "children">;

export const SORT_OF: Record<(typeof RESTAURANT_SORTS)[number], rules.RestaurantSort> = { rating: "rating", price_asc: "price-low", price_desc: "price-high", name: "name" };

/** The site's price bands, 1 to 4, as the dollar signs its pages print. */
export const priceRangeOf = (band: number): PriceRange => "$".repeat(band) as PriceRange;
export const priceBandOf = (range: PriceRange): number => range.length;

const among = <X extends string>(set: readonly X[], asked: readonly string[] | undefined): X[] => set.filter((x) => (asked ?? []).includes(x));
/** A list of what a restaurant must have, as the two lists the site filters by: its features, and what its kitchen provides. */
export const amenitiesOf = (asked: readonly (typeof AMENITIES)[number][] | undefined): { features: T.Feature[]; dietary: T.Dietary[] } => ({ features: among(T.FEATURES, asked), dietary: among(T.DIETARY, asked) });

const DIET_OF: Record<T.DishSuits, Diet> = { vegan: "VeganDiet", vegetarian: "VegetarianDiet", coeliac: "GlutenFreeDiet", halal: "HalalDiet" };
const dietsOf = (suits: readonly T.DishSuits[]): Diet[] => suits.map((s) => DIET_OF[s]);
const dayOf = (weekday: T.Weekday): Day => `${weekday[0]?.toUpperCase()}${weekday.slice(1)}` as Day;
const when = (date: string, clock: string): string => `${date}T${clock}`;
/** When a table is given back: the site says "24:30" for half past midnight of the same evening, which is the next day's 00:30. */
const endOf = (date: string, until: string): string => (rules.minutesOf(until) >= 1440 ? when(rules.addDays(date, 1), rules.clockOf(rules.minutesOf(until) - 1440)) : when(date, until));

const depositOf = (deposit: rules.Deposit | null) => (deposit ? { depositPerPerson: deposit.perPerson, depositReason: deposit.reason } : {});
/** What a table takes when it is booked, line by line: a deposit, or a set menu's prepayment. A line of nothing is left out. */
export function breakdownOf(o: { deposit: rules.Deposit | null; prepaid: rules.Prepaid | null }): { name: string; price: number }[] {
  if (o.prepaid) return [{ name: "Menu", price: o.prepaid.menu }, { name: "Pairing", price: o.prepaid.pairing }, { name: "Service charge", price: o.prepaid.serviceCharge }].filter((line) => line.price !== 0);
  return o.deposit ? [{ name: "Deposit", price: o.deposit.total }] : [];
}

/** One restaurant of a search, with the seating times near the time asked when the search had a date, a time and a party. */
export function summaryOf(card: rules.RestaurantCard, asked: Asked | null) {
  return {
    restaurantId: card.id,
    name: card.name,
    servesCuisine: [card.cuisine],
    priceRange: priceRangeOf(card.priceBand),
    typicalSpend: card.typicalSpend,
    ratingValue: card.rating,
    reviewCount: card.reviews,
    addressLocality: card.city,
    neighbourhood: card.neighbourhood,
    amenityFeature: [...card.features, ...card.dietary],
    ...given({ opensOnDate: card.open }),
    ...(asked && card.times ? { availableSlots: card.times.map((time) => ({ slotId: slotIdOf({ restaurantId: card.id, ...asked, time, area: null, menuId: null }), startTime: when(asked.date, time) })) } : {}),
  };
}

/**
 * A restaurant's day as bookable slots: each seating time in each area that has a table for the party, with what
 * booking it takes, then each seating of a set menu the party could book, with what it would prepay.
 */
export function slotsOf(day: rules.DaySlots) {
  const asked: Asked = { date: day.date, partySize: day.partySize, children: day.children };
  const tables = day.slots.flatMap((slot) =>
    slot.areas.map((o) => ({
      slotId: slotIdOf({ restaurantId: day.restaurantId, ...asked, time: slot.time, area: o.area, menuId: null }),
      startTime: when(day.date, slot.time),
      endTime: endOf(day.date, o.until),
      seatingType: o.area,
      dueNow: o.dueNow,
      priceCurrency: PRICE_CURRENCY,
      ...depositOf(o.deposit),
      ...(o.combined ? { combined: true } : {}),
    })),
  );
  const menus = day.setMenus.flatMap((menu) =>
    menu.seatings
      .filter((seating) => seating.available)
      .map((seating) => ({
        slotId: slotIdOf({ restaurantId: day.restaurantId, ...asked, time: seating.time, area: menu.area, menuId: menu.menuId }),
        startTime: when(day.date, seating.time),
        seatingType: menu.area,
        dueNow: menu.prepaid.total,
        priceCurrency: PRICE_CURRENCY,
        menuId: menu.menuId,
        name: menu.name,
        priceBreakdown: breakdownOf({ deposit: null, prepaid: menu.prepaid }),
      })),
  );
  return [...tables, ...menus];
}

const COURSES: Record<T.Course, string> = { starter: "Starters", main: "Mains", side: "Sides", dessert: "Desserts" };

/** The à la carte menu by course, in menu order. */
export function menuOf(items: readonly T.MenuItem[]) {
  const courses = [...new Set(items.map((item) => item.course))];
  return courses.map((course) => ({
    name: COURSES[course],
    items: items.filter((item) => item.course === course).map((item) => ({ menuItemId: item.id, name: item.name, description: item.description, price: item.price, priceCurrency: PRICE_CURRENCY, allergens: item.allergens, suitableForDiet: dietsOf(item.suits) })),
  }));
}

/** One restaurant as its page shows it, by the sections asked for; with its day when a date was given. */
export function detailOf(view: rules.RestaurantView, o: { want: ReadonlySet<string>; day: rules.DaySlots | null; menu: readonly T.MenuItem[] | null }) {
  return {
    restaurant: { ...summaryOf(view, null), ...(o.day ? { opensOnDate: o.day.open, ...given({ closedBecause: o.day.closed }), availableSlots: slotsOf(o.day) } : {}) },
    description: view.description,
    address: { streetAddress: view.address, addressLocality: view.city },
    telephone: view.phone,
    dressCode: view.dressCode,
    seating: view.areas.map(({ kind, largestTable, ...area }) => ({ seatingType: kind as T.AreaKind, largestParty: largestTable, ...area })),
    ...(o.want.has("hours")
      ? {
          openingHoursSpecification: T.WEEKDAYS.flatMap((weekday) => T.SERVICES.flatMap((service) => (view.hours[weekday][service] ? [{ dayOfWeek: dayOf(weekday), service, ...(view.hours[weekday][service] as T.ServiceHours) }] : []))),
          closedDayOfWeek: view.closedDay ? dayOf(view.closedDay) : null,
          closures: view.closures,
        }
      : {}),
    ...(o.menu
      ? {
          menu: menuOf(o.menu),
          setMenus: view.setMenus.map((m) => ({ menuId: m.id, name: m.name, description: m.description, numberOfCourses: m.courses, pricePerPerson: m.pricePerPerson, ...given({ pairing: m.pairing }), seatingType: m.area, daysOfWeek: m.days.map(dayOf), seatingTimes: m.seatings, minParty: m.minParty, maxParty: m.maxParty, freeCancellationHours: m.refundableUntilHours, suitableForDiet: dietsOf(m.suits) })),
        }
      : {}),
    ...(o.want.has("policies") ? { policies: view.houseRules.map((rule) => `${rule.title}: ${rule.text}`).join(" ") } : {}),
  };
}

/** A held table as a slot that reserves exactly what was fixed; for a change, with what the change takes, gives back or keeps. */
export function heldSlotOf(hold: HoldView) {
  return {
    slotId: heldSlotIdOf(hold.holdId),
    validUntil: hold.expiresAt,
    name: hold.restaurantName,
    startTime: when(hold.date, hold.time),
    endTime: endOf(hold.date, hold.until),
    partySize: hold.partySize,
    numChildren: hold.children,
    seatingType: hold.area,
    combined: hold.combined,
    ...(hold.menuId ? { menuId: hold.menuId, pairing: hold.pairing } : {}),
    dueNow: hold.dueNow,
    priceCurrency: PRICE_CURRENCY,
    priceBreakdown: breakdownOf(hold),
    ...depositOf(hold.deposit),
    freeCancellationUntil: hold.cancellation.freeUntil,
    ...(hold.reservationId && hold.change ? { reservationId: hold.reservationId, newTotalPrice: hold.change.due, currentTotalPrice: hold.change.paid, priceDifference: differenceOf(hold), kept: hold.change.kept } : {}),
  };
}

/** What a held change charges (positive) or gives back (negative); nothing for a hold that is no change. */
export const differenceOf = (hold: Pick<HoldView, "change"> | null) => priceOf(usd((hold?.change?.toPay ?? 0) - (hold?.change?.toRefund ?? 0)));

const money = (amount: number): string => `$${amount.toFixed(2)}`;
/** What cancelling a standing reservation would do, in a sentence made of the site's own figures. */
const cancellationWords = (c: rules.CancellationOutcome): string => `Cancelling ${c.insideWindow ? "was" : "is"} free until ${c.freeUntil}. Cancelled now, ${money(c.refund)} comes back and ${money(c.kept)} is kept.`;

/** A reservation as the catalog lists one: confirmed until it is cancelled (a visit that took place, or did not, is still the confirmed one it was, and `status` says which). */
export function reservationOf(r: rules.ReservationView) {
  return {
    reservationId: r.id,
    reservationType: "FoodEstablishmentReservation" as const,
    reservationStatus: r.status === "cancelled" ? ("ReservationCancelled" as const) : ("ReservationConfirmed" as const),
    name: r.restaurantName,
    startTime: when(r.date, r.time),
    endTime: endOf(r.date, r.until),
    totalPrice: r.paid,
    priceCurrency: PRICE_CURRENCY,
    cancellable: r.cancellation !== null,
    ...(r.cancellation ? { ...(r.cancellation.insideWindow ? {} : { freeCancellationUntil: r.cancellation.freeUntil }), refundIfCancelledNow: r.cancellation.refund, keptIfCancelledNow: r.cancellation.kept } : {}),
    restaurantId: r.restaurantId,
    partySize: r.partySize,
    numChildren: r.children,
    seatingType: r.area,
    ...(r.menuId ? { menuId: r.menuId, pairing: r.pairing } : {}),
    ...given({ occasion: r.occasion, depositReason: r.depositReason }),
    ...(r.note ? { specialRequests: r.note } : {}),
    status: r.status,
    ...(r.refunded > 0 ? { refunded: r.refunded } : {}),
    ...(r.status === "cancelled" ? { kept: r.kept } : {}),
  };
}

/** What `reserve_table` answers with: the catalog's flat shape. */
export function reservedOf(r: rules.ReservationView) {
  const { name, reservationType: _type, ...reservation } = reservationOf(r);
  return { ...reservation, restaurantName: name, cancellationPolicy: r.cancellation ? cancellationWords(r.cancellation) : "" };
}

export function reservationDetailOf(r: rules.ReservationView) {
  return {
    reservation: reservationOf(r),
    underName: r.guestName,
    ...(r.cancellation ? { cancellationPolicy: cancellationWords(r.cancellation) } : {}),
    dateCreated: r.bookedAt,
    ...given({ dateCancelled: r.cancelledAt }),
  };
}

/** A place in a line the account is still waiting in. */
export const waitlistEntryOf = (e: rules.WaitlistView) => ({ waitlistEntryId: e.id, name: e.restaurantName, restaurantId: e.restaurantId, startTime: when(e.date, e.time), partySize: e.partySize, position: e.position as number });
