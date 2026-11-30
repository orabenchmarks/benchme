import { TICKETS_AGE_RULE_DEFS, TICKETS_TICKET_TYPE_DEFS } from "./party.js";
import { TICKETS_POLICY as P } from "./policy.js";
import { TICKETS_BAND_DEFS } from "./pricing.js";
import { TICKETS_AGE_RULES, TICKETS_TICKET_TYPES, type TicketsExtra, type TicketsHelpTopic } from "./types.js";

const $ = (amount: number) => `$${amount.toFixed(2)}`;
const signed = (amount: number) => (amount === 0 ? "the listed price" : `${$(Math.abs(amount))} ${amount < 0 ? "off" : "on top of"} the listed adult price`);

/** What can be added to an order on the way to paying. Parking's price is each venue's own (`venue.parking.price`). */
export const TICKETS_EXTRAS: readonly TicketsExtra[] = [
  { code: "combo-solo", name: "Solo combo", detail: "A regular popcorn and a regular drink, collected at the kiosk with the order's code.", price: 9.5, per: "each", refundable: true },
  { code: "combo-duo", name: "Duo combo", detail: "A large popcorn to share and two regular drinks.", price: 16, per: "each", refundable: true },
  { code: "combo-family", name: "Family combo", detail: "Two regular popcorns, four small drinks and a bag of sweets.", price: 24, per: "each", refundable: true },
  { code: "programme", name: "Souvenir programme", detail: "The production's printed programme, collected in the foyer.", price: 6, per: "each", refundable: true },
  { code: "parking", name: "Parking", detail: "A space at the venue's car park for the visit. Priced by venue; one per order.", price: 0, per: "order", refundable: true },
  {
    code: "protection",
    name: "Ticket protection",
    detail: "Cover from our insurance partner if illness, a transport failure or jury service keeps you away. It is charged on every ticket of the order. Claims are made to the insurer, not to Orrowen, and it does not make a ticket refundable here.",
    price: 1.95,
    per: "ticket",
    refundable: false,
  },
];

const topic = (slug: string, title: string, summary: string, lines: string[]): TicketsHelpTopic => ({ slug, title, summary, body: lines.join("\n") });

/**
 * The help pages, written from the policy's own numbers and the registries the rules read, so a page cannot state a
 * figure or a condition the site does not enforce. These are the pages a deciding rule is looked up on: no tool's
 * description repeats them.
 */
export const TICKETS_HELP: readonly TicketsHelpTopic[] = [
  topic("refunds-and-exchanges", "Refunds and exchanges", "What can be changed or refunded after buying, until when, and what it costs.", [
    "Standard tickets are not refundable. Flexible tickets and tickets for a showing we cancel or move are: see below.",
    "Exchanges",
    `- Any order can be exchanged up to ${P.exchangeCutoffHours} hours before its showing starts. After that it cannot be changed.`,
    "- Film tickets can move to any other film showing, or to other seats at the same showing. Tickets for a live event can move only to another date of the same event.",
    "- An exchange keeps the number of tickets. Extras stay with the order as they are.",
    `- The exchange fee is ${$(P.exchangeFeePerTicket)} for each ticket. ${P.membership.name} members have ${P.membership.freeExchangesPerMonth} free exchanges in each membership month.`,
    "- If the new tickets cost more, the difference is paid. If they cost less, the difference is not refunded.",
    "- No second booking fee is charged on an exchange.",
    "Refunds",
    `- Flexible tickets (films only) can be refunded up to ${P.flexRefundCutoffHours} hours before the showing starts. The ticket prices and any snacks, programmes or parking are returned. The booking fee, the flex supplement and ticket protection are not.`,
    "- If we cancel a showing, the whole order is refunded on request: tickets, fees and extras.",
    "- If we move a showing to another date, tickets stay valid for the new date, or the whole order is refunded on request before the new date.",
    "- Tickets for live events are otherwise not refundable.",
    "- Ticket protection is insurance from a partner: it does not make a ticket refundable by Orrowen.",
    "Refunds go back to the card the order was paid with.",
  ]),
  topic("prices-and-booking-fees", "Prices and booking fees", "How a ticket's price is made up, when it is cheaper, and what is added at checkout.", [
    "A ticket's price depends on the seat's tier, the format, the time of the showing and the ticket type.",
    ...TICKETS_BAND_DEFS.map((b) => `- ${b.label}: ${signed(b.delta)}. ${b.when}`),
    "The price list on each showing gives the adult price for each tier with the time of the showing already counted.",
    `- Booking fee: ${$(P.bookingFee.cinema.perTicket)} a ticket for films, never more than ${$(P.bookingFee.cinema.cap)} an order; ${$(P.bookingFee.live.perTicket)} a ticket for live events, never more than ${$(P.bookingFee.live.cap)} an order. ${P.membership.name} members pay no booking fee.`,
    `- Flexible tickets (films only) cost ${$(P.flexSupplement)} more on each ticket.`,
    "- Prices include tax. Extras are optional and are never added unless asked for.",
  ]),
  topic("ticket-types", "Ticket types and what to bring", "Who each ticket type is for and what is checked at the door.", [
    ...TICKETS_TICKET_TYPES.map((code) => TICKETS_TICKET_TYPE_DEFS[code]).map((t) => `- ${t.label} (${Math.round(t.factor * 100)}% of the adult price${t.bundleOf > 1 ? " for each seat" : ""}): ${t.whoFor}${t.atTheDoor ? ` At the door: ${t.atTheDoor}` : ""}`),
    "Not every type is sold for every event: a showing's price list shows the ones it has.",
  ]),
  topic("age-ratings", "Age ratings", "What each film rating and live age rule means for who can come.", [
    // In the list's own order: an object's keys would put "15" and "18" first.
    ...TICKETS_AGE_RULES.map((code) => TICKETS_AGE_RULE_DEFS[code]).map((r) => `- ${r.label}: ${r.statement}`),
    "Ratings apply to every showing of a film, at any time of day. Staff may ask for proof of age.",
  ]),
  topic("seating", "Choosing seats", "Holds, the order limit and the rules for picking seats.", [
    `- An order is at most ${P.maxTickets} tickets.`,
    `- Seats are held for ${P.holdMinutes} minutes while you pay. After that they go back on sale. Holding again at the same showing replaces your earlier hold there.`,
    "- You may not leave a single empty seat between taken seats in a row.",
    "- Recliners are sold in pairs: both seats of a pair or neither.",
    "- Best available puts the whole party side by side in one row, or tells you it cannot. It never splits a party.",
    "- Restricted-view seats are offered only when asked for by tier.",
  ]),
  topic("accessibility", "Accessibility", "Wheelchair spaces, companion seats and accessible screenings.", [
    "- Each wheelchair space has one companion seat beside it. A companion seat is sold only together with its wheelchair space.",
    `- Wheelchair spaces and companion seats are kept for wheelchair users and their companions until ${P.accessReleaseHours} hour before the start. After that any that are left go on general sale.`,
    "- Tell us how many wheelchair users are in the party when choosing seats.",
    "- Captioned screenings show the dialogue and sounds as text on screen.",
    "- Audio-described screenings have a spoken description through headsets collected in the foyer.",
    "- Relaxed screenings keep the lights low rather than off, the sound softer, and the doors open.",
    "Each venue's page says how its auditoria are reached and whether it has a lift and a hearing loop.",
  ]),
  topic("reel-club", P.membership.name, "What membership costs and what members get.", [
    `${P.membership.name} is ${$(P.membership.monthly)} a month.`,
    "- No booking fees, on films or live events.",
    `- ${P.membership.freeExchangesPerMonth} free exchanges in each membership month. A membership month runs from the day of the month you joined on.`,
    "- A member price on some screenings, shown beside the usual one.",
    "Member benefits apply to orders made while signed in to the member's account.",
  ]),
  topic("extras", "Snacks, parking and ticket protection", "What can be added to an order and what each one is.", [
    ...TICKETS_EXTRAS.map((e) => `- ${e.name}${e.code === "parking" ? "" : ` (${$(e.price)}${e.per === "ticket" ? " a ticket" : ""})`}: ${e.detail}`),
    "Extras are offered once on the way to paying and are never added for you.",
  ]),
  topic("doors-and-times", "Doors and start times", "When to arrive.", [
    "- Films: the time shown is when the programme starts, with about 20 minutes of trailers before the film. The screen opens 15 minutes before.",
    "- Live events: the time shown is when the performance starts. Each showing lists when the doors open.",
    "- Latecomers to a live event are let in at a suitable break, which may be the interval.",
  ]),
  topic("cancelled-and-moved-events", "Cancelled and moved events", "What happens to an order when a showing does not go ahead as planned.", [
    "- A cancelled showing stays listed, marked as cancelled. Orders for it are refunded in full on request from the order's page.",
    "- A showing moved to another date is listed on its new date, marked as moved, with the date it was first announced for. Tickets stay valid; a full refund can be asked for until the new date.",
    "- We email the buyer when either happens.",
  ]),
];
