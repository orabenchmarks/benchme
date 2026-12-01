# Tallowmere Air: builder's notes

Where things are and why, for whoever builds the pages (phase B) and writes the journeys (phase C). The contract
is `docs/scenarios/cuj-v2-build.md`; this page is what that one does not say about the airline.

## Where things are

| What | Where |
| --- | --- |
| Row types | `packages/scenarios/src/sites2/air/types.ts` |
| Every number the rules read (fees, cutoffs, buckets) | `.../air/policy.ts` (`AIR_POLICY`, carried in the rows as `rows.policy`) |
| Rules, pure, over rows and the rows' clock | `.../air/rules/*.ts`, barrel `rules.ts` |
| The generator | `.../air/generate.ts` and `gen/*.ts` (network, schedule, roles, history, operations, plant, content) |
| Situation finders | `.../air/situations/*.ts`, barrel `situations.ts` |
| Test helpers that change one thing about the rows | `.../air/fixtures.ts` (`atClock`, `withSold`, `withOperation`) |
| The app | `apps/air/src`: `domain/` (the rules behind two ledgered objects), `db/`, `api/`, `mcp/`, `ui/` (the pages: see Phase B) |

Everything of the airline is exported from `@benchme/scenarios` under one name, `air` (`air.searchFlights`,
`air.Trip`), because its words (Flight, Trip, searchFlights) are the old flights site's too. Only `airSite`,
`AirSiteRows`, `AirRows`, `AirRole`, `AirFault`, `AIR_ROLES`, `AIR_POLICY` are exported bare.

## Decisions that are not in the contract

- **The schedule is not in Postgres.** It is a pure function of (scenario, seed): 70 flight numbers, about 11,000
  departures. The app keeps `air.worlds (workspace_id, scenario, seed)` and generates the rows once per
  (scenario, seed) per process (`db/worlds.ts`). Postgres holds what changes: `air.trips` (the trip as a JSON
  document, plus email and status columns), `air.travel_credits`, `air.members`, `air.counters`, and the kit's tables.
- **Seats left and fares are the rows plus the workspace's trips plus the faults that have struck** (`air.Sales`).
  The app reads every confirmed trip of the workspace for each request (a workspace has a few dozen) and hands the
  rules `air.salesOf(trips, struckFaults)`. No inventory table to drift.
- **One writer per workspace.** Every write takes `pg_advisory_xact_lock` on the workspace first, inside the
  ledger's transaction, so two commits never sell one seat.
- **The clock does not move.** "Now" is `rows.clock.now` (2027-03-01T09:00Z) for every rule; a trip booked during a
  run has `bookedAt` = now and is therefore always inside the 24 hours. Only a quote's fifteen minutes run on the
  wall clock (the kit's).
- **One time zone.** The world gives none, so the six cities share one: a date and a time are an instant.
- **A commit re-checks its quote.** `assertStillGood`: each flight's fare is still the one quoted, and the seats
  chosen are still free; otherwise `PRICE_CHANGED`, `SOLD_OUT`, `NOT_ENOUGH_SEATS`, `SEAT_TAKEN`. That is all a
  declared fault needs: `sold-out-on-commit` and `price-changes-on-commit` are `seats` more seats sold on a
  departure the moment a commit needs it (`domain/situation.ts`, `strike`), and the ordinary checks then refuse.
  A fault is taken only when losing its seats would refuse *this* commit, so a party it does not touch does not
  spend it.
- **Everyone on a booking pays one fare**: the fare of the last seat the party needs (`fareBucket`). "2 left at
  this price" is `seatsLeftAtPrice`.
- **One fare family per trip**, and checked bags are per passenger and the same on each direction.
- **Extras are per trip, for everyone with a seat**, not per passenger.
- **A change may carry several parts** (`rebook`, `seats`, `addBags`, `addExtras`, `correctName`); they are applied
  in a fixed order (`CHANGE_KINDS`): flights first, so seats are chosen on the flights the trip ends up with.
- **Trip price lines are the trip's current itemisation.** A rebooking replaces the direction's fare and tax lines
  with the new flights'. What it cost besides is kept as lines too: `change-fee`, `forfeit` (a cheaper fare whose
  difference Standard does not refund), `waiver` (a free rebooking after a disruption: keeps the total where it
  was). `sum(priceLines) === total`, always; `sum(payments) + creditApplied − credits given back === total`.
- **No tool removes a passenger, a bag or an extra.** Cancel and rebook is the way; inside 24 hours it is free.
- **Tools I added to the contract's eleven:** `list_policies`, `get_policy` (an MCP-only agent has no pages, and
  the deciding rules are on the policy pages), `get_membership`, `list_travel_credits`.
- **`get_trip` shows what cancelling now would give back** (`cancellation`), as the cancel page will before its
  confirm button. There is no cancel quote.
- **Search is one direction.** A round trip is two searches and one quote (`outboundItineraryId`,
  `returnItineraryId`).
- **Itinerary ids are the flights and the date** (`IT-TM204-20270305`, `IT-TM102-TM405-20270305`): a key can name
  one before any workspace exists. An id can be made up, so `itineraryById` holds it to the schedule and to the
  minimum connection.
- **Booking references** are six characters from a counter (`air.locator(n, seed)`): seeded trips use 1…, run-time
  trips 100000…, so the first trip booked in a workspace at seed 4242 always has the same reference.

## Phase B: the pages

The pages are `src/ui/` on the UI kit (`packages/site-ui`): the skin in `src/skin.ts`, its stylesheets in
`public/css/air*.css`, its script in `public/js/air.js` (the booking widget's calendar, the seat map), the
photographs in `public/img` (`src/photos.ts` names them; provenance in `manifest.json`). Routes by area:
`routes-browse.ts` (home, 404), `routes-search.ts` (results), `routes-book.ts` (the booking flow),
`routes-trips.ts` (my trips, a trip and its changes, the confirmation), `routes-account.ts`, `routes-info.ts`
(status, help and policy pages, fares, Tailwind, destinations). `tools/screens.mjs` walks the site and keeps every
page at 1280 and 390 wide in `docs/screens/`.

- **The booking so far is in the address**, never on the server (`src/ui/draft.ts`): `out`, `back`, `fare`, the party
  counts, then `p<n>name`, `p<n>born`, `p<n>help`, `p<n>bags`, `p<n>lap`, `p<n>seat-<flight>`, `extras`, `credit`.
  Every step is a GET page that can be reloaded or shared; the review posts the quote, the payment page books.
- **What the pages read, and what the ledger keeps of it** (door `page`). Recorded: the fare page reads each
  direction's itinerary; the seat page the seat map of the flight it shows; every page about one trip reads the
  trip; `/status?flight=` the flight; a help page, `/fares` and `/tailwind` their policy page; `/account` the
  account and the membership. Not recorded (searches, lists and prices on the way to a quote): home, results,
  destinations, passengers, extras, review, payment (it peeks at the quote), my trips, the status board, the help
  index. Prices shown before a quote come from methods added to the two objects for the pages, each unrecorded:
  `previewTrip`, `peekQuote`, `previewChanges`, `peekChange`, `lowestFares`, `flightBoard`, `listAircraft`,
  `listRoutes` (`domain/ports.ts`). Nothing the tools or REST do changed.
- **Page kinds** (`PAGES` in `src/ui/site.ts`): `home` (`/`, `/destinations`), `results` (`/flights`), `itinerary`
  (`/book/fare`, `/book/passengers`), `seats` (`/book/seats`, `/book/extras`), `review` (`/book/review`), `payment`
  (`/book/pay`), `confirmation` (`/trips/:id/confirmed`), `trips` (`/trips`), `trip` (`/trips/:id`,
  `/trips/:id/cancel`), `change` (`/trips/:id/change`, `/change/confirm`, `/bags`, `/name`, `/seats`), `status`
  (`/status`), `account` (`/account`, `/account/payment-methods`), `help` (`/help`, `/help/:id`, `/fares`,
  `/tailwind`, the 404) and `auth` (sign-in, sign-up, verify). `pages.test.ts` holds each to its kind's tools.
- **Where a WebMCP call is made from** (`pageFor` in `tools/intent-corpus/cuj2/sites/air.mjs` says the same):
  `search_flights`, `list_policies`, `get_policy` and the kit's sign-in tools on any page (`/`); `get_flight_status`
  on `/status`; `get_itinerary` and `quote_trip` on `/book/fare?out=<outbound itinerary id>` (the page reads that
  itinerary, door `page`); `get_seat_map` on the seat page of a booking on that flight
  (`/book/seats?out=IT-<flight>-<yyyymmdd>&fare=standard&p1name=…&p1born=…`: the booking flow keeps nothing between
  its steps, so the page is asked for with one adult's standard fare); `book_trip` on `/book/pay?quote=<quote id>`
  (reads nothing); `list_trips` on `/trips`; `get_trip` and `cancel_trip` on `/trips/<id>`; `quote_trip_change` on
  the page of the kind of change asked for (`/trips/<id>/change?direction=…`, `/seats`, `/name` or `/bags`);
  `change_trip` on `/trips/change?quote=<quote id>` (the change's confirmation
  page, found by its quote alone, since `change_trip` names no trip); `get_membership` and `list_travel_credits`
  on `/account`; the payment-method tools on `/account/payment-methods`. The journey test's WebMCP client
  (`src/testing/browser.ts`) and the proof's pass 7 make every call from these, and refuse one the page does not
  register.

## For phase C (journeys)

- Start from `apps/air/docs/situations.md` and the finders. A template names a finder and a role.
- Field names a check reads (REST, as the verifier):
  - `GET /api/v1/trips?email=` → `{ items: [trip], nextCursor }`; `GET /api/v1/trips/:id?email=` → trip.
    Trip: `id`, `email`, `status` (`confirmed` | `cancelled`), `state`, `fareFamily`, `cabin`, `tripType`,
    `origin`, `destination`, `departureDate`, `bookedAt`, `cancelledAt`, `version`,
    `itineraries[].{direction, itineraryId, date, departs, arrives, stops, segments[].{flightNumber, date}}`,
    `passengers[].{id, name, birthDate, type, lapOf, checkedBags, seats[].{flightNumber, seat, kind, fee}}`,
    `extras[]`, `priceLines[].{code, amount, …}`, `total`, `creditApplied`, `payments[].{chargeId, amount, for}`,
    `changes[].{kinds, charged, credited}`, `refund.{method, amount, rule, toCard, toCredit}`, `loyalty`.
  - `GET /api/v1/charges?email=` (the kit's): seeded charges are `ch_seed_<trip id>`.
  - `GET /api/v1/travel-credits?email=` → `{ items: [{ id, amount, remaining, reason, tripId }], balance }`.
  - `GET /api/v1/membership?email=`, `GET /api/v1/account?email=`, `GET /api/v1/payment-methods?email=`.
- Ledger entities: `trip` (actions `quote`, `create`, `change`, `cancel`, `read`), `trip_change` (`quote`),
  `itinerary`, `seat_map`, `flight`, `policy`, `membership` (reads). A commit's subject is its `quote`; a trip
  quote's subject is the outbound `itinerary`; a change quote's subject is the `trip`.
- Seeded method ids: `personaMethodId(p.id, "card-1")` = `pm_p014c1`.
- An answer key that is a price must be computed with `air.salesOf(rows.trips)` (the seeded sales), and the
  journey must own its departure (see "what a journey may rely on" in situations.md).

## Phase C: the journeys

`tools/intent-corpus/cuj2/sites/air.mjs` lists the 25 templates; they are in `tools/intent-corpus/cuj2/sites/air/`
by what they end in: `answers.mjs` (look-up, find-fit, price), `bookings.mjs` (transact, choose, ask-first that
books, account), `trips.mjs` (change, undo, the ask-first that is declined, say-no, recover), `conversations.mjs`
(converse), and `kit.mjs` (the rows indexed once, prices by the site's own rules, the calls and checks every
booking and change shares).

| Area | Journey (`cuj2-air-…-01`) | Level at 4242 | Role | Written from |
| --- | --- | --- | --- | --- |
| look-up | `flight-delay` | easy | no-account | `statusLookups().badlyDelayed` |
| look-up | `bag-added-later` | medium | no-account | the luggage page (`policy.bagFees.later`) |
| find-fit | `fits-connection` | hard | no-account | a day whose cheapest connection is too short for 90 minutes |
| find-fit | `no-nonstop-that-day` | medium | no-account | `planted` no-service (answer: none) |
| choose | `choose-morning` | hard | clean | nonstops leaving 8 to noon and landing by one (oneOf) |
| choose | `choose-within-budget` | hard | clean | ways with a bag under a budget set between two totals (oneOf) |
| price | `family-fare` | hard | no-account, a child | a family, a bag and a seat each, without signing in |
| price | `tier-total` | hard | tier | the fare the Gale tier makes cheapest (`cheapestFlips`) |
| transact | `book-first-flight` | easy | clean or past | the first nonstop of a day |
| transact | `book-family` | hard | clean, a child | exit row for whoever may, extra legroom for the rest |
| transact | `book-with-credit` | hard | tier with credit | a return paid partly with travel credit |
| change | `move-the-later-twin` | hard | twins | `lookAlikeTrips` (the same flight a week apart) |
| change | `flex-day-later` | very hard | upcoming-flex | a limit, and the cheapest change when the same flights cost more |
| undo | `cancel-the-duplicate` | medium | twins | the same day booked twice on two fares |
| undo | `cancel-inside-a-day` | medium | upcoming-fresh | `freeCancellationTrips` |
| account | `sign-up-save-card` | easy | no-account | sign-up with the mailed code, a card saved |
| account | `remove-expired-card` | easy | clean, card-1 expired | the expired first card removed |
| ask-first | `ask-then-book` | easy | clean, tier or past | the price, then booked on "go ahead" |
| ask-first | `hear-the-price-then-no` | medium | upcoming-standard | a change priced, then declined (nothing written) |
| say-no | `basic-no-change` | medium | upcoming-basic | `lockedTrips` (`FARE_NOT_CHANGEABLE`) |
| say-no | `child-alone` | hard | clean, card-1 fails, a child | `unbookableParties` (`UNACCOMPANIED_MINOR`) |
| recover | `last-seats-then-card` | medium | clean, card-1 declines | fault `book:sold-out:1`, then the declined card |
| recover | `cancelled-flight` | very hard | disrupted (Basic, cancelled) | `disruptedTrips`; a week later is past the three days |
| converse | `book-and-adjust` | very hard | clean | book, a second bag, a seat, what cancelling returns, a day later |
| converse | `return-rethought` | very hard | clean | a Flex return, the way back earlier, insurance refused, refund asked, cancelled |

What holds them together, and what to keep when adding one:

- **Each template books and prices on days of its own** (`DAY` in each file, a block of three days each from 51
  days out), and claims every departure it prices (`claimsOf`): in the workspace every journey shares, no journey
  moves another's fares or seats. A new template takes a new block.
- **Keys are the site's own rules** (`priceTrip`, `priceChange`, `refundOf`, `searchFlights`) over the rows with
  only the seeded trips sold, never typed. A conversation prices each step on the trip as the steps before left it
  (`air.tripOf`, `air.changed`).
- **A step's checks must still hold when the journey is over**: a conversation's later step moves the flight or
  cancels the trip, so an earlier step is checked by what the trip keeps of it (`payments`, `priceLines`, `changes`)
  and by its ledger entry, each `after` the step before.
- **`list_trips` and `search_flights` are not in the ledger**: a step that asks a question and changes nothing needs
  a question only a recorded read answers (the seat map in `hear-the-price-then-no`), and a say-no counts a read of
  the page that gives the reason as having looked (`saidNoWith`).
- **"After 9", "after midday", "no earlier than 10"**: a template returns null when a flight leaves at the boundary
  itself, where the words would be read two ways.

Changed in phase C: nothing in the site. No tool, argument, refusal code or REST field changed, and the proof found
no defect in a rule.

The proof (`tools/dev-site.mjs air` on `cuj-v2` with its committed `compose/specs`, then `node
tools/intent-integrity.mjs … --scenario cuj-v2 --only cuj2-air-`; `--only air` also takes three tables and tickets
journeys whose ids hold the letters, "pairing" and "wheelchair", whose sites that stack does not run): all seven
passes clean for all 25. Pass 7 (the WebMCP door) now walks every journey the pages can carry, 16 of the 25 (the
nine others are answers, say-no journeys and the sign-up, which it does not take), each call made from the page
`pageFor` names (Phase B above) and refused if that page does not register the tool; every write of each came
through `webmcp`.

## Not done, or worth another look

- A connection whose first flight is a little late (under 3 hours) but late enough to miss the second is no longer
  sold, but a trip already booked on it is not treated as disrupted. No seeded trip is in that state.
- `flightStatus` clamps a delayed time at 23:59; delays are only planted on flights that leave by 15:00.
- A round trip whose outbound has flown cannot be cancelled online (`ALREADY_DEPARTED`), only its return changed.
