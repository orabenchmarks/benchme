/**
 * The page kinds of the site. The tools name these (./tools.ts, `pages`), and a page's WebMCP bridge registers
 * exactly the tools of its kind. Two steps of the booking flow have no kind of their own and take the one whose
 * tools fit them: the passengers step is still about the itinerary, and the extras step sits with the seats.
 */
export const PAGES = {
  home: "home",
  results: "results",
  itinerary: "itinerary",
  passengers: "itinerary",
  seats: "seats",
  extras: "seats",
  review: "review",
  payment: "payment",
  confirmation: "confirmation",
  trips: "trips",
  trip: "trip",
  change: "change",
  status: "status",
  account: "account",
  help: "help",
  auth: "auth",
} as const;
