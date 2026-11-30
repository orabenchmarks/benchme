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
| The app | `apps/air/src`: `domain/` (the rules behind two ledgered objects), `db/`, `api/`, `mcp/`, `ui/` |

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

## For phase B (pages)

- `apps/air/src/ui/placeholder.ts` is the whole UI today: the kit's plain shell, the auth pages, a home page, and
  the kit's payment-methods page. Replace the file. `build-app.ts` hands the UI `auth` and `tools`; give it
  `catalog` and `trips` (the two ledgered objects) the same way: pages call those and nothing else.
- Page kinds the tools already name (`tools.test.ts` holds the list): `home`, `results`, `itinerary`, `seats`,
  `review`, `payment`, `confirmation`, `trips`, `trip`, `change`, `status`, `account`. A help page kind (`help`)
  is not named by any tool beyond the site-wide ones; add it to `PAGE_KINDS` in the test when it exists.
- Every page must go through the same methods so the ledger records door `page`: a page that reads one itinerary
  calls `catalog.getItinerary`, never the rules directly.
- Policies are `rows.articles` (`catalog.listPolicies`, `getPolicy`): render them as the help pages. The fare
  table's short words are `rows.fareFamilies`.
- The upsell (extras) appears once in the flow, never preselected: `extras` defaults to none in `quote_trip`.
- The seat map's `seatFees` and each seat's `kind` and `status` are what the seat page needs; blocked seats exist.
- `docs.test.ts` holds the app's source to the catalog's name: keep "Tallowmere Air" in a non-test source file.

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

## Not done, or worth another look

- Pages (phase B) and so the pages and WebMCP halves of the four-door test: the journey test covers REST and MCP.
- A connection whose first flight is a little late (under 3 hours) but late enough to miss the second is no longer
  sold, but a trip already booked on it is not treated as disrupted. No seeded trip is in that state.
- `flightStatus` clamps a delayed time at 23:59; delays are only planted on flights that leave by 15:00.
- A round trip whose outbound has flown cannot be cancelled online (`ALREADY_DEPARTED`), only its return changed.
