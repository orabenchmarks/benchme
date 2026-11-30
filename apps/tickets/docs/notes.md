# Orrowen: builder's notes

Notes from phase A (the domain layer) for whoever continues with phase B (the pages) and phase C (the journeys).
What integration needs is in [../WIRING.md](../WIRING.md); the situations and the roles are in
[situations.md](situations.md).

## Where things are

| | |
| --- | --- |
| Rows and their types | `packages/scenarios/src/sites2/tickets/types.ts`, `generate*.ts`, `catalog-*.ts`, `content.ts` |
| Rules (pure, scenario clock handed in) | `rules.ts` re-exports `policy.ts`, `layout.ts`, `seating.ts`, `party.ts`, `pricing.ts`, `hold.ts`, `after-sale.ts`, `index-rows.ts` |
| Situations | `situations.ts` (finders), `apps/tickets/tools/situations-doc.mjs` (the page) |
| Stores (SQL only) | `apps/tickets/src/db/catalog-store.ts`, `sales-store.ts`, `seed.ts` |
| Services (ask the rules, keep what they allow) | `src/services/catalog.ts`, `box-office-service.ts`, `showing-states.ts`, `fault-desk.ts`, `mail.ts`; what the doors answer with: `views.ts`, `box-office.ts` |
| Doors | `src/api/routes.ts` (REST), `src/mcp/*.ts` (tools), `src/ui/` (the pages: `routes.ts` mounts them, `routes-*.ts` by part, `pages/` render, `art/` the posters) |
| Composition root | `src/build-app.ts` |

Everything exported from the scenarios package is prefixed `tickets` / `Tickets` / `TICKETS_`: the package's index
re-exports every site with `export *`, and an unprefixed name would collide silently.

## Decisions the contract left open

- **A hold is the quote, and it is this site's own table, not the kit's `Quotes`.** A hold is inventory as well as
  a price: its seats are taken from everyone else while it is live, and a new hold by the same account at the same
  showing replaces the earlier one (that is how a selection is changed before paying, and how extras are added:
  hold again with them). So there is no `NNN_quotes.sql` here. The codes are `HOLD_NOT_FOUND`, `HOLD_EXPIRED`,
  `HOLD_USED`, `HOLD_RELEASED`. In the ledger a hold is `write` / `hold` (the contract's own words), about the
  showtime.
- **Extras belong to the hold.** `buy_tickets` takes a hold and a payment and nothing else, so the total a person
  agrees to is the total charged. Nothing is added unless `extras` names it.
- **An exchange is a hold that names the order** (`exchangeOrderId`), then `exchange_tickets`. The hold states the
  credit, the difference, the fee and what is due; `payment` is optional and required only when something is due
  (`PAYMENT_REQUIRED`). An exchange keeps the number of tickets, the fare and the extras.
- **Refunds are of whole orders.** A partial refund ("one of us cannot come") is not built; an order's party size
  only changes by buying another order. The journeys in situations.md are written around that.
- **Membership is read-only.** `get_membership` reads it; joining the Reel Club is not built (no `add_membership`).
  Members are the seeded `member` and `member-spent` personas.
- **Two clocks.** Every deadline of the policy is read against the scenario's clock (`CUJ2_NOW`, 09:00 on 1 March
  2027). Only a hold's eight minutes run on the wall clock, which `buildTickets` takes as `wall` so a test moves it.
  New orders are stamped `placedAt: CUJ2_NOW`, and an exchange made in a run is dated 2027-03-01, which is what a
  member's free exchanges are counted by.
- **Six tools beyond the contract's ten:** `list_venues`, `get_venue` (a venue's access is look-up material),
  `list_help_topics`, `get_help_topic` (the policy pages, for an agent that has only tools), `get_hold`,
  `get_membership`.
- **Faults.** Whether a fault has happened is the kit's `faults_taken`; what it changed is derived from that on
  every read (`FaultDesk.effects`: a band, a sold-out night), except the seats a fault sold, which are rows of
  `tickets.fault_sales` written on the site's own pool. The table has no key to `showings` on purpose: the purchase
  holds the showing's row locked while the fault is written on another connection.

## Phase B: the pages

The site's pages are on the UI kit (`packages/site-ui`), in `src/ui/` with the skin in `src/skin.ts` and the site's
own stylesheet and script in `public/` (`css/tickets.css`, `css/posters.css`, `js/tickets.js`). Every page reaches
the site through the ledgered `Catalog` and `BoxOffice` and nothing else, and names its kind, so its WebMCP bridge
registers exactly that kind's tools (`PAGE_KINDS`, `src/pages.test.ts`).

| Kind | Pages |
| --- | --- |
| `home` | `/` |
| `listing` | `/whats-on` (filters: city, a day or today, tomorrow, this weekend, the next 7 days, what, genre, format, accessible showings, venue; sort; twelve a page) |
| `event` | `/events/:id` (a film's showtimes by city, day and venue; a live event's nights with each area's price) |
| `venue` | `/venues`, `/venues/:id` |
| `seats` | `/showtimes/:id/seats` (GET and the form's POST; `?exchange=<order>` for an exchange) |
| `review` | `/holds/:id` |
| `payment` | `/holds/:id/pay` (GET and POST: a purchase, or the exchange a hold was made for) |
| `order` | `/orders/:id`, `/orders/:id/confirmed`, `/orders/:id/exchange`, `/orders/:id/refund` (GET and POST) |
| `account` | `/account/orders`, `/account/membership`, `/account`, `/account/payment-methods` (the kit's) |
| `help` | `/help`, `/help/:slug` (the rows' topics, and `terms` and `privacy`), `/reel-club`, the 404 |
| `auth` | `/login`, `/signup`, `/verify` (the kit's, in the skin): the site-wide tools only |

- **Two reads were added to `Catalog` for the pages, both unrecorded (lists): `eventsByIds` (the posters' taglines
  and credits) and `priceLists` (a showing's tiers and prices without its rows, for a live event's nights and a
  hold's review). `searchEvents` also takes a `venueId`, which no door's published input has: only the listing
  passes it.** No existing answer changed.
- **The seats page is a form with scripts off**: a checkbox per free seat (`name="seat"`, posted in the map's order),
  a count per ticket type, a tier for best available (standing places are best available in the standing tier), the
  wheelchair users, the fare and the extras. `ui/routes-flow.ts` turns it into the hold the tools take; seats picked
  with no tickets counted are adult tickets. A refusal re-renders the page with the rule's words under a plain title
  (`ui/refusal-words.ts`) and the choice kept. A visitor who is not signed in is sent to sign in and comes back to
  the seats page with the choice in its address.
- **Posters are drawn** (`ui/art/`): `posterArtSvg` is the art, deterministic from the event's id, kind, genre and
  title, served at `/art/poster|backdrop/<id>.svg` without reading anything; `poster()` is the lettering over it in
  HTML. 26 layouts, 27 palettes, 12 type treatments, 62 motifs.
- **Venue photographs**: nine CC0 pictures of auditoriums and stages from Wikimedia Commons (`tools/images.json`,
  provenance in `public/img/manifest.json`), given to venues by their kind of room (`venuePhoto` in `ui/parts.ts`).
- **The display faces** (Anton, Oswald, Big Shoulders Display) are the app's own, in `public/fonts` with their
  licences; the kit's tokens name Inter, and `tickets.css` sets the display face over it.
- `tools/screens.mjs` walks the purchase in a real browser and writes `docs/screens/` (`--no-js` for the walk
  with scripts off); `tools/intent-corpus/cuj2/sites/tickets.mjs` has `pageFor` for the proof's WebMCP pass.

## Phase C: the journeys

The 25 journeys are `tools/intent-corpus/cuj2/sites/tickets.mjs` (the module, listed in `sites/index.mjs`) and its
templates in `tools/intent-corpus/cuj2/sites/tickets/`: `answers.mjs` (look-up, find-fit, price), `buying.mjs`
(transact, ask-first, recover), `choosing.mjs` (choose), `orders.mjs` (change, undo, say-no, the ask-first about an
exchange), `account.mjs`, `conversations.mjs`, and `kit.mjs` (the rows indexed, the calls, the checks).

- Every key is the rules' over a fresh workspace's rows: `ctx.hold(showingId, request, { personaId, exchangeOrderId })`
  is exactly what `hold_seats` computes; `T.ticketsRefundDecision` is what `refund_order` gives back.
- A new order is found by `where: { placedAt: CUJ2_NOW }`: every order made in a run is placed at the scenario's
  clock, no seeded order is. A seeded order is read by its own path (`/api/v1/orders/<id>`).
- In a conversation every row check reads the end state (the rows are read once, after the last step), so an early
  step checks what stays true (the fare, its first payment, the exchanges on the order) and places itself by the
  ledger entry of its own write. A row check with `entity` stands on the entity's last write unless `at: "first"`:
  give it to a step only when that write is the step's own.
- Each journey claims the showings it reads or writes (`claimShowings`), and no journey but the recovery written
  for it goes near a showing with a declared fault (`ctx.quiet`).
- Fourteen journeys carry the wrong path a careless run takes as `forbidden`: the two say-no ones (three adult
  tickets for a party with a child; a new order when the change is refused) and twelve others (a party split in
  standard, the wrong night, a new order instead of an exchange, two adult and two child tickets instead of the
  family bundle, another card, a card in date removed). Pass 3 of the proof shows each one fails, both for that path
  and for a run that does nothing.
- Proven with `tools/intent-integrity.mjs --scenario cuj-v2 --only tickets` against a local stack: all 25 pass,
  the 14 fail for their wrong paths and for doing nothing (28 runs), 6 `oneOf` alternatives each reached, the
  guards bite, the expected calls alone do each state step. Pass 7 (through the pages' WebMCP bridge) passes the site over until the module has a
  `pageFor` (the path of the page each call is made from): the page builder adds it with the pages.
- The keys are written into a scratch directory (`node tools/intent-corpus.mjs --out <dir>`) and the verifier is
  pointed at it (`tools/dev-site.mjs … --specs <dir>`): `compose/specs/cuj2-*` is regenerated once, at integration.
- Roles used: no-account 6 of 16, clean 10 of 12, member 2 of 3, past 1 of 2, upcoming-film 2 of 3, and one each of
  upcoming-flexible, upcoming-inside-2h, twins and cancelled-event. Spares for the plans across sites: every role
  keeps at least one (clean 2, member-spent, rescheduled-event and upcoming-live untouched).

## Things that cost time

- `Object.keys` of a record with keys like `"15"` and `"18"` puts those first: iterate `TICKETS_AGE_RULES`, not the
  registry's keys.
- The app's tests run against the **built** scenarios and site-kit packages: `npx tsc -b packages/scenarios` after
  changing a rule, or the app tests the old one.
- A film's programme is not its showings: a programmed film could get no slot in a week. `showEveryFilm` and
  `bookings` in `generate-films.ts` are what guarantee all forty are on, in two cities or more.
- Seeding takes about four seconds a workspace in tests (the kit hashes 32 passwords): a test that seeds a second
  workspace needs a longer timeout than the default.
