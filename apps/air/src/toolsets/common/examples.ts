import { offerIdOf, quotedOfferIdOf } from "./offer-id.js";

/**
 * A call of each `common` tool and its answer, for a reader and for a stand-in that answers without the site: one
 * traveller's morning flight from Ostrand to Velmora on the Standard fare, searched, priced with a bag and a seat,
 * booked, moved to a later flight and cancelled. The profile holds every one of them to its tool's schemas.
 */
const SEGMENT = { flightNumber: "TM102", departureAirport: "OST", arrivalAirport: "VLM", departureTime: "2027-03-22T06:30", arrivalTime: "2027-03-22T07:25" };
const ITINERARY = { duration: "PT55M", stops: 0, segments: [SEGMENT] };
const STANDARD = { cabinClass: "economy", fareName: "Standard", refundable: false, changeable: true, checkedBagsIncluded: 1 };

export const EXAMPLE_OFFER = offerIdOf({ itineraryId: "IT-TM102-20270322", fareFamily: "standard", adults: 1, children: 0, infants: 0 });
export const EXAMPLE_LATER_OFFER = offerIdOf({ itineraryId: "IT-TM104-20270322", fareFamily: "standard", adults: 1, children: 0, infants: 0 });

export const EXAMPLE_OFFERS = [
  { flightOfferId: offerIdOf({ itineraryId: "IT-TM102-20270322", fareFamily: "basic", adults: 1, children: 0, infants: 0 }), totalPrice: 142.4, priceCurrency: "USD", cabinClass: "economy", fareName: "Basic", refundable: false, changeable: false, checkedBagsIncluded: 0, seatsLeft: 29, itineraries: [ITINERARY] },
  { flightOfferId: EXAMPLE_OFFER, totalPrice: 176.96, priceCurrency: "USD", ...STANDARD, seatsLeft: 29, itineraries: [ITINERARY] },
];

const PASSENGER = { passengerName: "Goran Grigoryan", passengerType: "adult", numCheckedBags: 1, seats: [{ flightNumber: "TM102", seatNumber: "15A", seatingType: "standard" }] };

export const EXAMPLE_QUOTE = {
  flightOfferId: quotedOfferIdOf("q_7f3k2"),
  name: "Ostrand (OST) → Velmora (VLM), TM102, Standard",
  totalPrice: 176.96,
  priceCurrency: "USD",
  priceBreakdown: [
    { name: "Adult fare, TM102 OST–VLM", price: 147 },
    { name: "Passenger tax (8%), TM102 OST–VLM", price: 11.76 },
    { name: "Ostrand airport fee", price: 12.6 },
    { name: "Security fee, TM102 OST–VLM", price: 5.6 },
    { name: "Seat 15A, TM102 (Goran Grigoryan)", price: 0 },
    { name: "Checked bags × 1 (1 included), OST–VLM (Goran Grigoryan)", price: 0 },
  ],
  amountDue: 176.96,
  validUntil: "2027-03-01T09:15:00.000Z",
  ...STANDARD,
  fareConditions: "Changes: For a fee, plus any fare difference. Refunds: Travel credit, less a fee.",
  passengers: [PASSENGER],
  itineraries: [ITINERARY],
  extraIds: [],
};

export const EXAMPLE_RESERVATION = {
  reservationId: "K7XQ2P",
  reservationType: "FlightReservation",
  reservationStatus: "ReservationConfirmed",
  name: "Ostrand (OST) → Velmora (VLM), TM102",
  startTime: "2027-03-22T06:30",
  endTime: "2027-03-22T07:25",
  totalPrice: 176.96,
  priceCurrency: "USD",
  cancellable: true,
  freeCancellationUntil: "2027-03-02T09:00:00Z",
  fareName: "Standard",
  tripType: "one-way",
  numPassengers: 1,
  changeable: true,
  refundIfCancelledNow: 176.96,
  refundMethod: "card",
};

export const EXAMPLE_DETAIL = {
  reservation: EXAMPLE_RESERVATION,
  underName: "Goran Grigoryan",
  passengers: [PASSENGER],
  itineraries: [{ direction: "outbound", ...ITINERARY }],
  cancellationPolicy: "Cancelling now gives $176.96 back to the card that paid (within-24h). The Standard fare's refunds: Travel credit, less a fee.",
  priceBreakdown: EXAMPLE_QUOTE.priceBreakdown,
};

const LATER = { startTime: "2027-03-22T08:10", endTime: "2027-03-22T09:05" };

export const EXAMPLE_CHANGE_QUOTE = {
  reservationId: "K7XQ2P",
  changes: ["rebook"],
  priceBreakdown: [
    { name: "Change fee, OST–VLM", price: 50 },
    { name: "Fare difference", price: 7.56 },
  ],
  changeFee: 50,
  priceDifference: { price: 57.56, priceCurrency: "USD" },
  newTotalPrice: 234.52,
  ...LATER,
  validUntil: "2027-03-01T09:15:00.000Z",
};

export const EXAMPLE_CHANGED = {
  reservation: { ...EXAMPLE_RESERVATION, name: "Ostrand (OST) → Velmora (VLM), TM104", ...LATER, totalPrice: 234.52, refundIfCancelledNow: 234.52 },
  priceDifference: { price: 57.56, priceCurrency: "USD" },
  changeFee: 50,
};

export const EXAMPLE_CANCELLED = {
  reservationId: "K7XQ2P",
  reservationStatus: "ReservationCancelled",
  refund: { price: 176.96, priceCurrency: "USD" },
  penalty: { price: 0, priceCurrency: "USD" },
  refundMethod: "card",
  refundToCard: 176.96,
  refundToTravelCredit: 0,
};

export const EXAMPLE_STATUS = {
  flightNumber: "TM408",
  flightStatus: "delayed",
  departureAirport: "TSL",
  departureTime: "2027-03-01T11:40",
  estimatedDepartureTime: "2027-03-01T12:15",
  arrivalAirport: "VLM",
  arrivalTime: "2027-03-01T13:05",
  estimatedArrivalTime: "2027-03-01T13:40",
  delayMinutes: 35,
  delayReason: "Air traffic restrictions",
};
