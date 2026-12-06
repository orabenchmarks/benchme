import { STAYS_AMENITIES, STAYS_EXTRA_IDS } from "@benchme/scenarios";
import { priceSpecificationShape, reservationSummaryShape } from "@benchme/site-kit";
import { z } from "zod";

/**
 * What Larchmere Stays' `common` tools take and answer with: the lodging domain of the WebMCP common-tools catalog
 * in its own names (lodgingId, offerId, checkinTime, numAdults, ratingValue on a 0 to 5 scale), with the few fields
 * this site adds, each named the same way. Factories, as every shared shape is.
 */
export const LODGING_TYPES = ["Hotel", "VacationRental", "BedAndBreakfast"] as const;
export const LODGING_SORTS = ["recommended", "price_asc", "price_desc", "rating", "distance"] as const;
export const INCLUDES = ["description", "amenities", "offers", "policies", "reviews"] as const;

const date = () => z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "a date as YYYY-MM-DD");

export const stayDatesShape = () => ({
  checkinTime: date().optional().describe("YYYY-MM-DD. Give it with checkoutTime for prices and bookable offers."),
  checkoutTime: date().optional(),
  numAdults: z.coerce.number().int().min(1).max(10).default(2),
  numChildren: z.coerce.number().int().min(0).max(8).default(0).describe("Under 12."),
  numPets: z.coerce.number().int().min(0).max(4).default(0),
});

export const extraIdsShape = () => z.array(z.enum(STAYS_EXTRA_IDS)).max(8).optional().describe("Extras to add, of those the place offers (get_lodging lists them). None unless the user asked.");

export const lodgingOfferShape = () => ({
  offerId: z.string(),
  name: z.string().describe("Room and rate, e.g. 'Garden Double, flexible rate'."),
  totalPrice: z.number().describe("All-in for the whole stay: taxes and fees included."),
  priceCurrency: z.string(),
  pricePerNight: z.number().optional().describe("The room rate per night, before taxes and fees."),
  refundable: z.boolean().optional(),
  freeCancellationUntil: z.string().optional().describe("YYYY-MM-DD: the last day to cancel for everything back."),
  breakfastIncluded: z.boolean().optional(),
  accommodationId: z.string().optional().describe("The room type, for update_reservation."),
  sleeps: z.number().int().optional(),
  stepFree: z.boolean().optional(),
  roomsLeft: z.number().int().optional(),
  cancellationTerms: z.string().optional(),
});

export const lodgingSummaryShape = () => ({
  lodgingId: z.string(),
  name: z.string(),
  lodgingType: z.enum(LODGING_TYPES),
  starRating: z.number().optional(),
  ratingValue: z.number().optional().describe("Average guest rating, 0 to 5 (the site shows it out of 10: halve that)."),
  reviewCount: z.number().int().optional(),
  addressLocality: z.string().optional().describe("City."),
  neighbourhood: z.string().optional(),
  amenityFeature: z.array(z.enum(STAYS_AMENITIES)).optional(),
  keywords: z.array(z.string()).optional().describe("What the place says of its setting, e.g. 'quiet street', 'by the water'."),
  distanceToCentreKm: z.number().optional(),
  pricePerNightFrom: z.number().optional().describe("Lowest room rate per night when no dates were given."),
  offers: z.array(z.object(lodgingOfferShape())).optional().describe("Present when dates were given; cheapest first."),
});

export const extraShape = () => ({ extraId: z.enum(STAYS_EXTRA_IDS), name: z.string(), description: z.string(), price: z.number(), per: z.enum(["adult-night", "night", "stay"]) });

export const lodgingDetailShape = () => ({
  lodging: z.object(lodgingSummaryShape()),
  description: z.string().optional().describe("The property's own text."),
  address: z.object({ streetAddress: z.string(), addressLocality: z.string() }).optional(),
  checkinTime: z.string().optional().describe("HH:MM, from."),
  checkoutTime: z.string().optional().describe("HH:MM, until."),
  policies: z.string().optional().describe("Children, pets, minimum stay, fees, visitor tax and changes."),
  extras: z.array(z.object(extraShape())).optional().describe("What can be added to a stay here, and what each costs."),
  reviews: z.array(z.object({ ratingValue: z.number(), name: z.string(), reviewBody: z.string(), datePublished: z.string(), author: z.string() })).optional().describe("The five most recent, in guests' own words."),
});

export const priceLineShape = () => ({ name: z.string(), price: z.number() });

export const lodgingQuoteShape = () => ({
  offerId: z.string().describe("Reserve exactly this price with reserve_lodging."),
  name: z.string(),
  totalPrice: z.number(),
  priceCurrency: z.string(),
  priceBreakdown: z.array(z.object(priceLineShape())).describe("Every line of the total; a discount is negative."),
  validUntil: z.string().describe("The price is fixed until then."),
  refundable: z.boolean(),
  freeCancellationUntil: z.string().optional(),
  cancellationTerms: z.string(),
  extras: z.array(z.object(extraShape())).optional().describe("Extras not in this quote, and what each would add."),
});

export const lodgingReservationShape = () => ({
  ...reservationSummaryShape(),
  lodgingId: z.string().optional(),
  accommodationName: z.string().optional(),
  ratePlan: z.string().optional(),
  numAdults: z.number().int().optional(),
  numChildren: z.number().int().optional(),
  numPets: z.number().int().optional(),
  refundIfCancelledNow: z.number().optional().describe("What cancelling today would give back."),
  modifiable: z.boolean().optional(),
  changeFeeNow: z.number().optional().describe("The fee a change made today adds to any price difference."),
});

export const reservationDetailShape = () => ({
  reservation: z.object(lodgingReservationShape()),
  underName: z.string().optional(),
  address: z.object({ addressLocality: z.string(), neighbourhood: z.string() }).optional(),
  cancellationPolicy: z.string().optional(),
  instructions: z.string().optional(),
  extraIds: z.array(z.enum(STAYS_EXTRA_IDS)).optional(),
  paidWith: z.string().optional(),
  priceBreakdown: z.array(z.object(priceLineShape())).optional(),
});

export const changeQuoteShape = () => ({
  reservationId: z.string(),
  accommodationName: z.string(),
  checkinTime: z.string(),
  checkoutTime: z.string(),
  newTotalPrice: z.number(),
  currentTotalPrice: z.number(),
  changeFee: z.number(),
  priceDifference: z.object(priceSpecificationShape()).describe("What the change charges (positive) or gives back (negative), fee included."),
  validUntil: z.string(),
  cancellationTerms: z.string(),
});
