import type { AirPolicy } from "../policy.js";
import type { Airport, PolicyArticle } from "../types.js";

const usd = (n: number) => (Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`);
const pct = (rate: number) => `${Math.round(rate * 100)}%`;
const hours = (minutes: number) => `${minutes / 60} hours`;
const list = (items: readonly string[]) => (items.length > 1 ? `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}` : (items[0] ?? ""));

/** The number to call for what the site does not do. Not a real one. */
export const PHONE = "555-0142";

/**
 * The airline's help and policy pages, written from the policy's own numbers, so a page never states a fee the
 * rules do not charge. These are where a traveller (and an agent) reads what decides an outcome: no tool's
 * description says any of it. Phase B renders them; the REST API and the policy tools serve them as they are.
 */
export function articlesOf(policy: AirPolicy, airports: readonly Airport[]): PolicyArticle[] {
  const bags = policy.bagFees;
  const lounges = airports.filter((a) => a.lounge).map((a) => a.city);
  const hub = airports.find((a) => a.hub)!;
  return [
    {
      id: "fare-rules",
      title: "Fares and what they include",
      summary: "Basic, Standard, Flex and Business: bags, seats, changes and refunds for each.",
      sections: [
        { heading: "Basic", body: ["Our lowest fare in economy. One cabin bag; no checked bag is included.", `A seat is assigned free at check-in, or you can choose one for a fee (see Seats).`, "A Basic fare cannot be changed. It is not refundable once the 24 hours after booking have passed."] },
        { heading: "Standard", body: [`One checked bag and a standard seat of your choice are included.`, `Flights can be changed for ${usd(policy.changeFee.standard ?? 0)} per passenger, per direction changed, plus any difference in fare. If the new flights cost less, the difference is not refunded.`, `Cancelling returns the fare and taxes as Tallowmere travel credit, less ${usd(policy.cancellationFee)} per passenger. Seat, bag and extras fees are not returned.`] },
        { heading: "Flex", body: ["Two checked bags, any economy seat including extra legroom, and priority boarding are included.", "Flights can be changed with no fee. A dearer fare is paid for; a cheaper one comes back as Tallowmere travel credit.", "Cancelling refunds the trip to the card that paid for it, except travel insurance."] },
        { heading: "Business", body: ["Two checked bags, any Business seat, priority boarding and lounge access where we have a lounge are included.", "Changes and refunds are as on Flex."] },
        { heading: "Everyone on a booking pays the same fare", body: ["Seats at each fare are limited. When fewer seats are left at a fare than a booking needs, the whole booking is priced at the next fare."] },
      ],
    },
    {
      id: "changes-and-refunds",
      title: "Changing or cancelling a trip",
      summary: "The 24-hour rule, the two-hour cutoff, and what each fare gets back.",
      sections: [
        { heading: "Free cancellation for 24 hours", body: [`Any trip, on any fare, can be cancelled within ${policy.freeCancellationHours} hours of the moment it was booked for a full refund to the card that paid for it. The ${policy.freeCancellationHours} hours are counted from the booking, not from the flight.`] },
        { heading: "After that", body: ["What you get back depends on the fare: see Fares and what they include.", "A refund to a card goes to the card that paid. Anything paid with travel credit comes back as travel credit."] },
        { heading: "Changing flights", body: ["A change keeps the route: the same two airports, on another date or at another time.", "Seats chosen on the flights you leave are released, and what was paid for them is not refunded. Bags and extras move with you.", `Checked bags added after booking cost more than at booking (see Baggage).`] },
        { heading: "Close to departure", body: [`A trip cannot be changed or cancelled online in the last ${hours(policy.changeCutoffMinutes)} before its flight leaves, on any fare.`, `Booking closes ${policy.bookingClosesMinutes} minutes before a flight leaves.`] },
        { heading: "Names", body: [`A spelling mistake in a passenger's name can be corrected free, up to ${policy.nameCorrectionMaxEdits} characters. A trip cannot be passed to another person.`] },
      ],
    },
    {
      id: "disruptions",
      title: "If we cancel or delay your flight",
      summary: "Free rebooking or a full refund, whatever the fare.",
      sections: [
        { heading: "What counts", body: [`A flight we cancel, or one delayed by ${hours(policy.badDelayMinutes)} or more.`] },
        { heading: "What you can do", body: [`Move to other flights on the same route leaving on the original date or up to ${policy.disruptionRebookDays} days after it, with no change fee and no fare difference, on any fare including Basic.`, "Or cancel the trip for a full refund to the card that paid for it, on any fare.", "Shorter delays do not change a fare's own rules."] },
      ],
    },
    {
      id: "baggage",
      title: "Baggage",
      summary: "Cabin bags, checked bags, and what an extra bag costs.",
      sections: [
        { heading: "Cabin bag", body: ["Every passenger with a seat brings one cabin bag of up to 8 kg, on every fare."] },
        { heading: "Checked bags included", body: [`Basic: ${policy.includedBags.basic}. Standard: ${policy.includedBags.standard}. Flex: ${policy.includedBags.flex}. Business: ${policy.includedBags.business}. Each up to 23 kg.`, "A lap infant has no checked bag allowance."] },
        { heading: "Extra checked bags", body: [`Added when you book, per passenger and each way: first bag ${usd(bags.atBooking[0]!)}, second ${usd(bags.atBooking[1]!)}, third ${usd(bags.atBooking[2]!)}.`, `Added after booking: first bag ${usd(bags.later[0]!)}, second ${usd(bags.later[1]!)}, third ${usd(bags.later[2]!)}.`, `A passenger checks at most ${policy.maxCheckedBags} bags. Bags the fare includes come first: on Standard, the first extra bag is charged as a second bag.`] },
      ],
    },
    {
      id: "seats",
      title: "Seats",
      summary: "Standard, extra legroom, exit rows and the bassinet row.",
      sections: [
        { heading: "Choosing a seat", body: [`Basic: a standard seat costs ${usd(policy.seatFees.basic.standard ?? 0)} per flight, extra legroom or an exit row ${usd(policy.seatFees.basic["extra-legroom"] ?? 0)}. Without one, a seat is assigned free at check-in.`, `Standard: standard seats are free; extra legroom or an exit row costs ${usd(policy.seatFees.standard["extra-legroom"] ?? 0)} per flight.`, "Flex and Business: any seat in your cabin is free.", "Moving to a dearer seat later costs the difference. Moving to a cheaper one gives nothing back."] },
        { heading: "Exit rows", body: [`Exit row passengers must be ${policy.accompanyingAge} or older and able to help in an evacuation. An adult travelling with a lap infant, and a passenger who has asked for assistance, cannot sit in an exit row.`] },
        { heading: "Bassinet row", body: ["The first row of economy has bassinet positions. Its seats are kept for an adult travelling with a lap infant."] },
      ],
    },
    {
      id: "children-and-infants",
      title: "Children and infants",
      summary: "Ages, fares, and who must travel with an adult.",
      sections: [
        { heading: "Ages", body: [`An infant is under ${policy.childMinAge} on the day of travel; a child is ${policy.childMinAge} to ${policy.adultMinAge - 1}. From ${policy.adultMinAge} a passenger pays the adult fare.`] },
        { heading: "Fares", body: [`A child pays the adult fare less ${pct(policy.childDiscount)}. Taxes and fees are not discounted.`, `An infant travels on an adult's lap for ${usd(policy.infantFee)} per flight, with no seat, no taxes and no checked bag. Each infant needs a passenger of ${policy.accompanyingAge} or older of their own.`] },
        { heading: "Travelling alone", body: [`Anyone under ${policy.accompanyingAge} must be on the same booking as someone ${policy.accompanyingAge} or older. We do carry unaccompanied minors, but not through the website: call ${PHONE}.`] },
      ],
    },
    {
      id: "extras",
      title: "Extras",
      summary: "Priority boarding, lounge passes and travel insurance.",
      sections: [
        { heading: "Priority boarding", body: [`${usd(policy.extras.priority.price)} per passenger, each way. Included on Flex and Business.`] },
        { heading: "Lounge pass", body: [`${usd(policy.extras.lounge.price)} per passenger for the lounge at the airport you leave from. We have lounges at ${list(lounges)}. Included on Business.`] },
        { heading: "Travel insurance", body: [`${usd(policy.extras.insurance.price)} per passenger for the whole trip. It is sold with the booking and cannot be added afterwards, and it is not refunded once the 24 hours after booking have passed.`] },
        { heading: "Nothing is added for you", body: ["No extra, seat or bag is ever in your price unless you chose it."] },
      ],
    },
    {
      id: "tailwind",
      title: "Tallowmere Tailwind",
      summary: "Our loyalty programme: Breeze and Gale.",
      sections: [
        { heading: "Breeze", body: ["Everyone who joins starts at Breeze. Your member number is on your account."] },
        { heading: "Gale", body: ["Gale members get the first checked bag free and standard seats free, on every fare including Basic, for everyone on a trip booked from the member's account.", "The benefits apply when you are signed in: the price shows them before you pay."] },
      ],
    },
    {
      id: "taxes-and-fees",
      title: "Taxes and airport fees",
      summary: "What is added to a fare, per flight.",
      sections: [
        { heading: "Per flight, per passenger with a seat", body: [`Passenger tax: ${pct(policy.taxRate)} of the fare.`, `Security fee: ${usd(policy.securityFee)}.`, `Airport fee of the airport the flight leaves from: ${list(airports.map((a) => `${a.city} ${usd(a.departureFee)}`))}.`] },
        { heading: "Connections", body: ["A trip with a connection is two flights, and pays these for each."] },
      ],
    },
    {
      id: "connections",
      title: "Connections and times",
      summary: "Where we connect, and how long a connection takes.",
      sections: [
        { heading: "Through " + hub.city, body: [`Flights between two cities without a nonstop connect at ${hub.name}. We sell a connection of at least ${policy.minConnectionMinutes} minutes and at most ${hours(policy.maxConnectionMinutes)}.`, "When a first flight is running late enough to leave less than that, the connection is no longer sold."] },
        { heading: "Times", body: ["All six cities keep the same clock. Every time shown is local."] },
      ],
    },
    {
      id: "special-requests",
      title: "What we arrange by phone",
      summary: "Unaccompanied minors, pets in the cabin, and groups.",
      sections: [
        { heading: "Not on the website", body: [`Unaccompanied minors, pets in the cabin and groups of ${policy.maxPassengers + 1} or more are booked by phone: ${PHONE}.`, `The website books up to ${policy.maxPassengers} passengers at a time.`] },
        { heading: "Assistance", body: ["Tell us when you book if a passenger needs assistance at the airport or on board. It is free."] },
      ],
    },
    {
      id: "payment",
      title: "Paying",
      summary: "Cards and travel credit.",
      sections: [
        { heading: "Cards", body: ["We take Visa, Mastercard and Amex. A card is charged when the booking is made."] },
        { heading: "Travel credit", body: ["Tallowmere travel credit can be spent on any booking made from the account that holds it. Ask for it to be applied before you pay: the oldest credit is used first, and anything left stays on the account."] },
      ],
    },
  ];
}
