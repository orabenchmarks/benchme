import { TablesTypes as T } from "@benchme/scenarios";
import { listedShape, priceSpecificationShape, reservationSummaryShape } from "@benchme/site-kit";
import { z } from "zod";

/**
 * What Thistlecombe Tables' `common` tools take and answer with: the food-and-dining domain of the WebMCP
 * common-tools catalog in its own names (restaurantId, slotId, partySize, servesCuisine, priceRange as dollar signs,
 * Schema.org's diets and days), with the few fields this site adds, each named the same way. Factories, as every
 * shared shape is.
 */
export const PRICE_RANGES = ["$", "$$", "$$$", "$$$$"] as const;
export const RESTAURANT_SORTS = ["rating", "price_asc", "price_desc", "name"] as const;
export const INCLUDES = ["menu", "hours", "policies", "slots"] as const;
/** What a restaurant has and what its kitchen provides for a diet, as one list: the site keeps the two apart and filters by both. */
export const AMENITIES = [...T.FEATURES, ...T.DIETARY] as const;
export const DIETS = ["VeganDiet", "VegetarianDiet", "GlutenFreeDiet", "HalalDiet"] as const;
export const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
const DEPOSIT_REASONS = ["party-size", "prime-time", "area"] as const;

export const date = () => z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "a date as YYYY-MM-DD");
export const time = () => z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "a time as HH:MM");
export const partySize = () => z.coerce.number().int().min(1).max(60);
export const numChildren = () => z.coerce.number().int().min(0).max(59);
export const seatingType = () => z.enum(T.AREA_KINDS);
export const occasion = () => z.enum(T.OCCASIONS);
export const specialRequests = () => z.string().max(300);

/** The party a search or a restaurant's day is for: two adults unless said, as the site's own pages ask. */
export const partyShape = () => ({
  partySize: partySize().default(2).describe("Guests in all, children included."),
  numChildren: numChildren().default(0).describe("Of them, under 12."),
});

export const priceLineShape = () => ({ name: z.string(), price: z.number() });

export const slotShape = () => ({
  slotId: z.string(),
  startTime: z.string().describe("Local to the restaurant, YYYY-MM-DDTHH:MM."),
  endTime: z.string().optional().describe("When the table is given back."),
  seatingType: seatingType().optional().describe("Where the table is. A search's slot names none: say where with reserve_table's seatingType."),
  dueNow: z.number().optional().describe("What booking it takes now: a deposit, or a set menu's prepayment without its pairing. 0 when nothing."),
  priceCurrency: z.string().optional(),
  depositPerPerson: z.number().optional(),
  depositReason: z.enum(DEPOSIT_REASONS).optional().describe("The rule that asks the deposit."),
  combined: z.boolean().optional().describe("Two tables pushed together."),
  menuId: z.string().optional().describe("The set menu this seating is of."),
  name: z.string().optional().describe("That menu's name."),
  priceBreakdown: z.array(z.object(priceLineShape())).optional(),
});

export const restaurantSummaryShape = () => ({
  restaurantId: z.string(),
  name: z.string(),
  servesCuisine: z.array(z.enum(T.CUISINES)),
  priceRange: z.enum(PRICE_RANGES),
  typicalSpend: z.number().optional().describe("What a person typically spends on food."),
  ratingValue: z.number().describe("0 to 5."),
  reviewCount: z.number().int(),
  addressLocality: z.string().describe("City."),
  neighbourhood: z.string(),
  amenityFeature: z.array(z.enum(AMENITIES)),
  opensOnDate: z.boolean().optional().describe("With date: whether it opens that day."),
  closedBecause: z.string().optional(),
  availableSlots: z.array(z.object(slotShape())).optional().describe("Bookable seating times for the date and party asked: near the time in a search, the whole day in get_restaurant."),
});

export const menuItemShape = () => ({
  menuItemId: z.string(),
  name: z.string(),
  description: z.string(),
  price: z.number(),
  priceCurrency: z.string(),
  allergens: z.array(z.enum(T.ALLERGENS)),
  suitableForDiet: z.array(z.enum(DIETS)),
});

export const setMenuShape = () => ({
  menuId: z.string(),
  name: z.string(),
  description: z.string(),
  numberOfCourses: z.number().int(),
  pricePerPerson: z.number(),
  pairing: z.object({ name: z.string(), pricePerPerson: z.number() }).optional().describe("Drinks matched to the courses, added only when asked for."),
  seatingType: seatingType(),
  daysOfWeek: z.array(z.enum(DAYS)),
  seatingTimes: z.array(z.string()),
  minParty: z.number().int(),
  maxParty: z.number().int(),
  freeCancellationHours: z.number().describe("Refundable in full until this many hours before the seating."),
  suitableForDiet: z.array(z.enum(DIETS)),
});

export const restaurantDetailShape = () => ({
  restaurant: z.object(restaurantSummaryShape()),
  description: z.string().describe("The restaurant's own text."),
  address: z.object({ streetAddress: z.string(), addressLocality: z.string() }),
  telephone: z.string(),
  dressCode: z.enum(T.DRESS_CODES),
  seating: z.array(z.object({ seatingType: seatingType(), name: z.string(), largestParty: z.number().int(), covered: z.boolean().optional(), heated: z.boolean().optional(), opensOn: z.string().optional().describe("A terrace's first day of the season."), minParty: z.number().int().optional() })),
  openingHoursSpecification: z.array(z.object({ dayOfWeek: z.enum(DAYS), service: z.enum(T.SERVICES), opens: z.string(), lastSeating: z.string(), closes: z.string() })).optional(),
  closedDayOfWeek: z.enum(DAYS).nullable().optional().describe("The weekday it never opens."),
  closures: z.array(z.object({ date: z.string(), reason: z.string() })).optional().describe("Dates it is closed besides."),
  menu: z.array(z.object({ name: z.string().describe("Course."), items: z.array(z.object(menuItemShape())) })).optional(),
  setMenus: z.array(z.object(setMenuShape())).optional().describe("Set and tasting menus: prepaid per person, at fixed seatings."),
  policies: z.string().optional().describe("The house rules in the restaurant's own words: deposits, cancelling, changes, larger parties, children, table time, the terrace, service charge, corkage, dress code."),
});

/** A held table, or a held change of a reservation: what was fixed, what it takes, and until when it is kept. */
export const heldSlotShape = () => ({
  slotId: z.string().describe("Reserve exactly this with reserve_table; a change, with update_reservation."),
  validUntil: z.string().describe("When the hold lapses and the table is let go."),
  name: z.string().describe("The restaurant."),
  startTime: z.string(),
  endTime: z.string(),
  partySize: z.number().int(),
  numChildren: z.number().int(),
  seatingType: seatingType(),
  combined: z.boolean().describe("Two tables pushed together."),
  menuId: z.string().optional(),
  pairing: z.boolean().optional(),
  dueNow: z.number().describe("What reserving it charges now; for a change, what the change adds."),
  priceCurrency: z.string(),
  priceBreakdown: z.array(z.object(priceLineShape())).describe("What the booking carries, line by line."),
  depositPerPerson: z.number().optional(),
  depositReason: z.enum(DEPOSIT_REASONS).optional(),
  freeCancellationUntil: z.string().describe("Until when cancelling gives everything back."),
  reservationId: z.string().optional().describe("The reservation this would change."),
  newTotalPrice: z.number().optional().describe("For a change: what the changed booking carries."),
  currentTotalPrice: z.number().optional().describe("Already paid."),
  priceDifference: z.object(priceSpecificationShape()).optional().describe("What the change charges (positive) or gives back (negative)."),
  kept: z.number().optional().describe("Paid, no longer due, and not given back: a change this late."),
});

export const tableReservationShape = () => ({
  ...reservationSummaryShape(),
  totalPrice: z.number().describe("What the restaurant holds for it now: a deposit or a set menu's prepayment. 0 when it took none."),
  freeCancellationUntil: z.string().optional().describe("Until when cancelling gives everything back; absent once that has passed."),
  restaurantId: z.string(),
  partySize: z.number().int(),
  numChildren: z.number().int(),
  seatingType: seatingType(),
  menuId: z.string().optional(),
  pairing: z.boolean().optional(),
  occasion: occasion().optional(),
  specialRequests: z.string().optional(),
  status: z.enum(T.RESERVATION_STATUSES).describe("The site's own word: completed is a visit that took place, no-show one that did not."),
  depositReason: z.enum(DEPOSIT_REASONS).optional(),
  refundIfCancelledNow: z.number().optional().describe("What cancelling now would give back."),
  keptIfCancelledNow: z.number().optional().describe("And what it would keep."),
  refunded: z.number().optional().describe("Given back so far."),
  kept: z.number().optional().describe("Kept when it was cancelled."),
});

/** What `reserve_table` answers with: the catalog's flat shape, the reservation's own fields beside it. */
export const reservedTableShape = () => {
  const { name: _name, reservationType: _type, ...reservation } = tableReservationShape();
  return { ...reservation, restaurantName: z.string(), cancellationPolicy: z.string() };
};

export const reservationDetailShape = () => ({
  reservation: z.object(tableReservationShape()),
  underName: z.string(),
  cancellationPolicy: z.string().optional().describe("While it stands: until when cancelling is free, and what cancelling now would do."),
  dateCreated: z.string(),
  dateCancelled: z.string().optional(),
});

export const waitlistEntryShape = () => ({
  waitlistEntryId: z.string(),
  name: z.string().describe("The restaurant."),
  restaurantId: z.string(),
  startTime: z.string(),
  partySize: z.number().int(),
  position: z.number().int().describe("The place in line: 1 is next."),
});

export const reservationListShape = () => ({
  ...listedShape("reservations", tableReservationShape()),
  waitlistEntries: z.array(z.object(waitlistEntryShape())).optional().describe("The lines for a full seating time the user is waiting in: not reservations."),
});
