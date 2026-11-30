# Thistlecombe Tables: builder's notes

Where things are and why, for whoever builds the pages (phase B) and writes
the journeys (phase C). The contract is docs/scenarios/cuj-v2-build.md; this is
what this site decided within it.

## Map

| What | Where |
| --- | --- |
| Row types | `packages/scenarios/src/sites2/tables/types.ts` (`TablesTypes.*`) |
| Rules, pure, one per file | `packages/scenarios/src/sites2/tables/rules/` behind `rules.ts` (`tablesRules.*`) |
| Generator | `sites2/tables/generate.ts` and `generate/` (restaurants, tune, plants, occupancy, roles, booker, history, menus) |
| Situations (finders) | `sites2/tables/situations.ts` and `situations/` (`tablesSituations.*`) |
| A hand-made restaurant for rule tests | `sites2/tables/testing.ts` |
| App | `apps/tables/src`: `build-app.ts` (composition), `db/` (store, reads, writes, ledger, seed), `api/` (inputs, REST), `mcp/` (tools, shapes), `ui/` (placeholder pages) |
| Test harness | `apps/tables/src/testing.ts` (`startSite()`: real Postgres, a seeded workspace, every door) |

`@benchme/scenarios` exports every site's names side by side, so this site's are
under namespaces: `tablesRules`, `tablesSituations`, `TablesTypes`, plus
`tablesSite`, `tablesRows`, `TablesRows`, `TABLES_ROLE_COUNTS`.

## Decisions the contract left open

- **A hold is the quote.** `hold_table` makes a kit quote of kind `table`
  (id `hold_…`, five minutes of wall time) whose payload is the whole offer, and a
  row in `tables.holds` that keeps the table from everyone else. `book_table`
  consumes the quote inside the write, so a refused booking (a declined card, a
  fault) leaves the hold good. The kit's `QUOTE_*` refusals are answered as
  `HOLD_NOT_FOUND`, `HOLD_EXPIRED`, `HOLD_USED`.
- **One held table per account.** A new hold lets the account's earlier one go
  (`HOLD_REPLACED` if it is then booked). Without it, someone who holds a last
  table to see its price and asks again is refused by their own hold.
- **A change takes a hold too.** `hold_table` with `reservationId` seats the
  change at the reservation's own tables as well, and its answer carries
  `change: { due, paid, toPay, toRefund, kept }`; `change_reservation` takes that
  hold (and a payment when `toPay > 0`). Occasion and note change without one.
- **Money.** One charge when booked (`dueNow`: a deposit, or a set menu's
  prepayment). A change charges the difference as a second charge or refunds it
  against the charges, latest first. Cancelling refunds everything outside the
  window and nothing inside. The highest deposit rule applies, once.
- **Set menus are prepaid, not deposited.** Their own window
  (`refundableUntilHours`, 72 for tasting menus, 48 for set lunches) replaces the
  restaurant's for cancelling and for changing. The pairing is priced only when
  `pairing: true`; the service charge is on menu and pairing.
- **Children** are a count on the request (`children`, under 12), not a list of
  people. Rules: not seated at a bar or a counter; where the restaurant sets
  `outBy`, the table must end by then (`time + minutes <= outBy`).
- **Terraces.** An open-air terrace takes bookings from its season's first day
  (`opensOn`); a covered one all year. "Weather-dependent, moved indoors only if
  a table is free" is stated in the house rules and is a change like any other:
  nothing moves a booking by itself.
- **Private dining** is a row (`private_dining_requests`, status `requested`),
  never a reservation. Nothing answers a request.
- **The waitlist** is per restaurant, date and seating time. It is joined only
  for a slot with no table for the party in any area it may sit in; nothing
  promotes anyone (no table comes free by itself), so `position` changes only
  when someone ahead leaves.
- **Policy is prose in the public view.** `get_restaurant` and
  `GET /restaurants/:id` answer `tablesRules.restaurantView`: hours, closures,
  dietary provision, features, areas and set menus as fields; deposits,
  cancellation, changes, the party limit, children, table times, the service
  charge and corkage only as `houseRules` text, written from the values
  (`rules/content.ts`). The structured `policy` is in the rows and in the
  database (`restaurants.doc`), for pages to render however they like.
- **Scenario time.** `bookedAt` and `cancelledAt` of rows made in a workspace
  are the world's now (`2027-03-01T09:00:00Z`); only a hold's `expiresAt` is wall
  time. Times are local to the place and the world keeps one zone.
- **Faults and the verifier.** `CallersFaults` gives the verifier's reads no
  fault, or its own look at a day would spend `find_tables-fails-once`.
- **The household** is not kept on this site (`get_account` has none): a
  restaurant site does not know who a guest lives with.

## For phase B (pages)

- Page kinds are fixed in `mcp/context.ts` (`PAGE_KINDS`): `home`, `results`,
  `restaurant`, `review`, `payment`, `reservation`, `account`. A page renders
  `webmcpBridge(req, tools, kind)`; `registry.forPage(kind)` is what it registers.
  The catalog test holds the mapping.
- `ui/routes.ts` is the placeholder: replace it whole. It returns the `page`
  function `build-app.ts` hands to `registerPaymentRoutes`; keep that shape.
  `SITE` and `SESSION_COOKIE` (`tb_session`) are exported from it and used by
  `build-app.ts` and the harness.
- Pages call the same `TablesRepo` (`doors.ledgered(...)`) as the other doors:
  `searchRestaurants`, `getRestaurant`, `listMenu`, `findTables`, `holdTable`,
  `getHold` (the review step: what is about to be booked), `bookTable`,
  `listReservations`, … A page that needs the structured policy reads the row
  through a new unrecorded read on the store, not by widening the public view.
- The flow with a summary rail: restaurant → `holdTable` (the hold is the
  summary: table, time it is yours, deposit or prepayment lines, free-cancellation
  time, `expiresAt` for a countdown) → review → payment (only when `dueNow > 0`)
  → confirmation. The upsell is the set menu's `pairing`, never preselected.
- A page test should join `journey.test.ts`: the `Door` table there takes a
  third entry (forms and cookies), and the outcome must equal the other two.
- Lists: `paginate` and 12 a page everywhere; Velmora (14) and Tessalind (13)
  run to a second page of results, every menu to a second page, every weekend
  day with lunch to a second page of seating times.

## The pages as built (phase B)

The site on the UI kit: `src/skin.ts` (cream, oxblood and brass; Playfair
Display over Manrope; a header of its own with a search box and a row of the
six cities), `public/css/tables.css` (classes `tt-`), `public/js/tables.js` (a
held table's countdown), and `src/ui/` (one file a page in `ui/pages/`, the
routes in `routes-browse.ts`, `routes-book.ts`, `routes-account.ts`).

| Path | Page | Kind |
| --- | --- | --- |
| `/` | home: search, the next table of a diner signed in, the cities, cuisines, the collections, a piece from the guide | `home` |
| `/restaurants?…` (`where=` from the search bar redirects to `city=`/`neighbourhood=`) | results: cards with free times, the rail (party's children, neighbourhood, cuisine, price, diets, seating, features, rating), sort, pages | `results` |
| `/collections/{open-tonight,tasting-menus,groups,terraces}` | a collection of the guide | `results` |
| `/restaurants/:id?date=&time=&partySize=&children=&area=&menuId=&suits=` | a restaurant and its booking box; posts `…/hold`, `…/waitlist`, `…/private-dining` | `restaurant` |
| `/hold/:holdId` → `/hold/:holdId/pay` → `POST /hold/:holdId/book` | the held table, then the payment when it takes money | `review`, `payment` |
| `/reservations/:id/confirmed`, `/reservations/:id`, `…/change` (posts `…/change/hold`), `…/cancel`, `POST …/details` | confirmation, a reservation, its change and cancel | `reservation` |
| `/reservations/:id/change/review?hold=` (posts `/reservations/:id/change`) | the new table beside the old, and the money | `review` |
| `/reservations`, `/reservations/waitlist` (posts `/waitlist/:id/leave`), `/account`, `/account/payment-methods` | the account | `account` |
| `/help`, `/help/:topic`, any other path (404) | help in plain words, from the rules' values | `help` (site-wide tools only) |
| `/login`, `/signup`, `/verify` | the kit's, in the skin | `auth` (site-wide tools only) |

- The rows behind the pages' own views (the structured policy stated in plain
  words, the areas, the set menus of a city) come from `restaurantRows` and
  `restaurantRow`, unrecorded; a page that shows one restaurant records its
  read with `getRestaurant` as the other doors do.
- Photographs: `public/img` (CC0, `manifest.json`; `captions.json` gives each
  its alt text; the six cities are stays'). `ui/photos.ts` gives a restaurant
  its cuisine's plates turned by its place among that cuisine, then its rooms;
  a `PhotoPicker` per page takes each picture once.
- `tools/screens.mjs` walks the flow in a browser (`--no-js` for scripts off)
  and writes `docs/screens/`. `src/pages.test.ts` holds each page to its
  kind's tools; `src/journey.test.ts` runs the errand through all four doors.
- For the proof's pass 7, the page that registers each tool: `/` (search,
  find), `/restaurants/:id` (get_restaurant, list_menu, find_tables,
  hold_table, join_waitlist, request_private_dining), `/hold/:holdId`
  (get_hold, book_table), `/reservations/:id` (get_reservation, hold_table
  for a change, change_reservation, cancel_reservation), `/reservations/waitlist`
  (list_waitlist_entries, cancel_waitlist_entry, list_private_dining_requests).

## For phase C (journeys)

- Start from `apps/tables/docs/situations.md` and the finders; never hard-code
  an id. `tablesSituations.personasInRole(rows, role)` gives who may be asked.
- One journey per persona per site, and **one journey per table**: the proof
  runs every journey in one workspace, so two journeys must not book the same
  slot at the same restaurant where tables are short (a last table, a
  combine-only evening, a terrace-only evening). The finders give several of
  each; give each journey its own.
- Faults happen once per workspace: one journey per fault key, and no other
  journey at that restaurant (the finders already leave fault restaurants out of
  everything but `lastTables` and `faultSituations`).
- Keys read `GET /api/v1/reservations?email=` and friends; field names are in
  situations.md ("What a validator reads") and held by `mcp/shapes.ts`.
- New reservation ids are `TC-700001`, `TC-700002`, … in the order made in the
  workspace, so a key cannot name one in advance when journeys share a
  workspace: check by owner, restaurant, date and time.
- A saved method's id is `personaMethodId(persona.id, "card-1")`.
- `nothing extra`: holds are `write`/`hold` entries and are not counted; a
  `join_waitlist` or `request_private_dining` nobody asked for is.

## The journeys as built (phase C)

- `tools/intent-corpus/cuj2/sites/tables.mjs` lists the 25 templates in the
  order of the areas; they live in `sites/tables/` by what they end in:
  `answers.mjs` (look-up, find-fit, price), `bookings.mjs` (choose, transact,
  account), `changes.mjs` (change, undo), `asking.mjs` (ask-first, say-no),
  `conversations.mjs` (recover, converse), and `kit.mjs` (the ctx, the calls,
  the checks).
- A journey that picks its own restaurant asks `ctx.venue(key, candidates)`,
  which never hands one restaurant to two journeys. Never handed out: fault
  restaurants and the other restaurants of a sold-out fault's kind in its city
  (the recovery goes there), restaurants with a waiting line, and restaurants
  with a persona's booking within two days of the journey's date (a candidate
  without `on` gets none with a persona booking at all: the say-no journeys).
  Restaurants with a drinks pairing go last, for the two menu journeys.
- Claims: `tables:restaurant:<id>` for a venue, `tables:reservation:<id>` and
  `tables:waitlist:<id>` for a persona's own booking or line. A plan journey
  that books at a restaurant should claim it the same way.
- Prove on a scratch copy of the specs (never commit `compose/specs/cuj2-*`):
  `node tools/intent-corpus.mjs --out <dir>`, then `node tools/dev-site.mjs
  tables --port 18180 --specs <dir>` and `node tools/intent-integrity.mjs
  --base http://127.0.0.1:18180 --scenario cuj-v2 --operator-key <key> --only
  tables`. The verifier reads the specs when it starts: restart the stack after
  regenerating.
- No `pageFor` yet: pass 7 passes the site over until the pages exist. Once
  they do, `pageFor(call, { args })` returns the path of a page that
  registers the call's tool (which kinds of page do, each tool's `pages`
  metadata says).

## Not done, or thin

- No reviews: a restaurant's page shows its rating and how many rated it, and no review texts.
- Nothing ever offers a waitlisted party a table.
- A restaurant's time zone is the world's one zone.
