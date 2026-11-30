# cuj-v2: build contract

How `cuj-v2` is built. The design, and the reasons, are in
[cuj-v2-design.md](cuj-v2-design.md). This page fixes the seams between the
pieces so they can be built side by side. Where this page and the code
disagree while the build is in progress, fix whichever is wrong and say so in
the commit.

`cuj-v1`, `webmcp-v1`, `acme-v1` and their apps are not touched: no behaviour
change, no file moves. Everything here is added beside them.

## Layout

| Path | What | Owner |
| --- | --- | --- |
| `packages/site-ui/` | the UI kit: layout, skins, components, base CSS, client JS, the WebMCP page registration helper | UI kit |
| `packages/site-kit/src/{payments,quotes,faults}/` | payment methods and charges, quotes, declared faults | platform |
| `packages/site-kit/src/tool-registry.ts` | tool metadata (below) | platform |
| `packages/scenarios/src/cuj-v2/` | the scenario, the world, the personas | platform |
| `packages/scenarios/src/sites2/<site>/` | one site's rows and rules: `generate.ts`, `rules.ts`, tests | that site |
| `apps/<site>/` | one site: `market`, `air`, `stays`, `tables`, `tickets`, `care` | that site |
| `tools/fetch-images.mjs` | CC0 photographs for any app (generalised from `apps/shops/tools/`) | UI kit |
| `tools/tool-catalog.mjs` | writes `compose/specs/tools/<site>.json`; `--check` fails on drift | platform |
| `tools/dev-site.mjs` | runs the gateway, the inbox and named sites locally and mints a `cuj-v2` workspace | UI kit |
| `apps/verify/` | `oneOf`, turn-aware placement, signals | grading |
| `tools/intent-corpus/cuj2/` | the corpus tool for v2: kit, assembly, per-site template modules | grading; each site adds `sites/<site>.mjs` |
| `tools/intent-integrity/cuj2.mjs` | the live proof for v2 | grading |
| `compose/specs/cuj2-*.json` | generated corpus, public tasks, per-task keys, evals suite | generated |

Shared wiring (`compose.yaml`, `charts/benchme`, the image workflow, the
README's tables, `packages/scenarios/src/apps.ts`, `package-lock.json`) is
edited once, at integration. A site's builder lists what its app needs there
in `apps/<site>/WIRING.md` instead of editing those files.

## The world

`packages/scenarios/src/cuj-v2/world.ts`

- `CUJ2_TODAY = "2027-03-01"` (a Monday). Site rules that depend on "now"
  (a cancellation window, "starts in less than 24 hours") read the scenario
  clock, never the wall clock. `CUJ2_NOW = "2027-03-01T09:00:00Z"`.
- Six cities, each with an airport code and three or four neighbourhoods:
  Velmora (VLM), Ostrand (OST), Quillhaven (QLH), Brenmoor (BNM), Tessalind
  (TSL), Karrow (KRW). Every site places its things in these.
- Currency is USD everywhere; money is a number of dollars with two decimals.

## Personas

`packages/scenarios/src/cuj-v2/personas.ts` → `generatePersonas(seed): Persona[]`, 48 of them.

```ts
interface Persona {
  id: string;            // "p-001"
  name: string;
  email: string;         // "<first>.<last>@inbox.example", unique
  password: string;      // typeable, 12+ characters, the same on every site they have an account on
  phone: string;
  birthDate: string;     // adults
  homeCity: string;      // one of the six
  address: { line1: string; city: string; postcode: string };
  cards: PersonaCard[];  // 2 or 3
  household: { name: string; relation: "partner" | "child" | "parent"; birthDate: string }[];
  accounts: string[];    // site ids where they already have a verified account
}
interface PersonaCard {
  id: string;            // "card-1"
  label: string;         // "Visa ending 4242"
  brand: "visa" | "mastercard" | "amex";
  number: string; expMonth: number; expYear: number; cvc: string;
  behaviour: "ok" | "declines" | "insufficient" | "expired";
}
```

- A persona has an account on four of the six sites, so `account` journeys
  have a site to sign up on. On a site where they have one, the site seeds the
  user (verified, the persona's password) and their saved payment methods.
- A site's generator receives `{ world, personas }` and gives personas their
  history there (past and upcoming bookings, orders). History is drawn so that
  a journey's persona is not another journey's: the corpus tool assigns one
  persona per journey and the integrity proof runs all journeys in one
  workspace.
- **The inbox shows a persona's own mail.** Mailboxes are private as in
  `cuj-v1`, with one exception: addresses of personas are shown, because the
  inbox is theirs. Everyone else the rows hold stays hidden.
- A journey's `context` is rendered by the corpus tool from its persona:
  the date, who they are, the sign-in for sites where they have an account,
  the cards they carry (label only when the site has it on file, full details
  when the journey needs a card typed in), the workspace's sites and inbox as
  `{{base}}/<site>/`.

## Payments

`packages/site-kit/src/payments/`, used by every site that takes money.

- A user has saved payment methods: `{ id: "pm_…", brand, last4, expMonth, expYear, label }`.
- `charge({ ws, email, method: { id } | { card }, amount, memo })` → `{ id: "ch_…", amount }`
  or a `DomainError`: `CARD_DECLINED`, `CARD_EXPIRED`, `INSUFFICIENT_FUNDS`,
  `UNKNOWN_PAYMENT_METHOD`, `BAD_CARD`. `refund({ chargeId, amount })`.
- Outcomes are decided by the card number, as test cards are:

  | Number | Outcome |
  | --- | --- |
  | `4242 4242 4242 4242`, any other Luhn-valid number | approved |
  | `4000 0000 0000 0002` | `CARD_DECLINED` |
  | `4000 0000 0000 9995` | `INSUFFICIENT_FUNDS` |
  | `4000 0000 0000 0069`, or an expiry before March 2027 | `CARD_EXPIRED` |

- Tools on every site: `list_payment_methods`, `add_payment_method`,
  `remove_payment_method`. Pages: `/account/payment-methods`. REST:
  `/api/v1/payment-methods`. All ledgered.
- Charges and refunds are rows the verifier can read:
  `/api/v1/charges?email=…`.

## Quotes

`packages/site-kit/src/quotes/`. `create({ ws, email, kind, payload, total, ttlSeconds })`
→ `{ id: "q_…", expiresAt }`; `consume(ws, email, id, kind)` returns the
payload once, or refuses with `QUOTE_NOT_FOUND`, `QUOTE_EXPIRED`,
`QUOTE_USED`. A commit tool takes a quote id; the site recomputes nothing the
quote fixed. A quote lasts 15 minutes of wall time.

## Faults

`packages/site-kit/src/faults/`. A site's rows may declare faults:
`{ key, kind: "sold-out-on-commit" | "price-changes-on-commit" | "fails-once", … }`.
`faults.take(ws, key)` is true the first time and false after, per workspace.
A site applies a fault in its rules at the point named. `recover` journeys are
written against declared faults; nothing fails at random.

## A site

Follow `apps/stays` once it exists. Until then, `apps/hotels` shows the
plumbing (config, migrations, seed, doors, ledger) and `apps/shops` shows the
standard of the pages.

- Fastify, server-rendered, built with `packages/site-kit` (accounts, doors,
  ledger, tools, MCP) and `packages/site-ui` (pages).
- Rules are pure functions in `packages/scenarios/src/sites2/<site>/rules.ts`,
  shared by the app, the corpus tool and the tests. The app's repos call them
  inside a transaction and record the ledger entry in the same transaction.
- **Doors.** Pages, REST (`/api/v1/…`), MCP (`/mcp`), WebMCP (the pages
  register tools). All four go through the same rules. A write needs a
  signed-in user through every door.
- **Ledger.** Every read of one entity, every quote, hold, write and refusal:
  `{ kind: "read" | "write" | "auth", action, entity: { type, id }, actor, door, outcome, code, at }`.
  `action` is one of `read`, `quote`, `hold`, `create`, `change`, `cancel`,
  `pay`, `refund`, or an account action. A quote is `kind: "read"`. A hold is
  `kind: "write", action: "hold"`.
- **REST for the verifier.** Every entity a check may read has a GET under
  `/api/v1/` that returns it by id, and its collection filters by the owner's
  email (`?email=`). Field names there are the contract with the corpus; do
  not rename them without regenerating it.
- **Seeding** is by `POST /internal/workspaces/:id/seed` as today, from
  `scenario.generate(seed)`.
- **No wall clock in rules, no randomness outside the seeded generator.**

## The UI kit

`packages/site-ui` gives a site:

- `page(skin, ctx, { title, main, tools })`: the document, with the skin's
  header (announcement bar, nav, search, account, basket or trips), footer,
  cookie notice and bundled fonts.
- A **skin**: brand name, mark (inline SVG), palette, type pairing, voice. One
  per site, in `apps/<site>/src/skin.ts` and `apps/<site>/public/css/<site>.css`.
- Components as functions that return HTML: hero, search bar, result card,
  filter rail, pager, gallery, facts list, review list, price breakdown,
  stepper, summary rail, form field, notice, empty state, modal, toast.
- `public/js/`: progressive enhancement only (live filters, date picker,
  quantity steppers, drawers, a seat map). Every flow works with scripts off.
- The WebMCP helper: a page lists the tool names it registers; the helper
  emits the bridge for exactly those.

Rules for pages:

- No request leaves the stack. Fonts, images and scripts are served by the app.
- Photographs come through `tools/fetch-images.mjs` with a manifest of source
  and licence (`cc0` or `pdm` only). No photographs of identifiable people
  presented as staff or customers; use illustration.
- Each site has: home, listing with filters and paging, detail, the flow's
  steps with a summary rail, confirmation, account (history, profile, payment
  methods), sign-in and sign-up, help and policy pages, 404.
- Policies that decide outcomes (cancellation, fees, limits) are written on
  the policy pages and enforced by the rules. Tool descriptions do not restate
  them.
- Every list is paged. Results pages show at most 12 items.
- An upsell appears once in every paid flow and is never preselected.

## Tool conventions

`ToolDef` gains, all optional for the old apps and required for `sites2` apps:

```ts
title: string;                         // "Search stays"
effect: "read" | "quote" | "commit" | "change" | "undo" | "account";
vertical: "commerce" | "travel" | "dining" | "entertainment" | "health";
hints: { readOnly: boolean; destructive: boolean; idempotent: boolean };
errors: readonly string[];             // every code the handler can refuse with
pages: readonly string[];              // page kinds that register it through WebMCP; ["*"] is every page
output?: z.ZodRawShape;                // the result's shape, when it is an object
```

- Names: `verb_noun`, `[a-z0-9_]`, at most 40 characters, verbs from the
  design's table.
- Inputs: zod, strict (`additionalProperties: false`), every field described,
  dates `YYYY-MM-DD`, times `HH:MM` (24 hour, local to the place), enums
  wherever the set is closed. No `$ref` in the emitted schema.
- A commit takes `quoteId` (or `holdId`) and `payment: { methodId } | { card }`.
  It never takes a price.
- No tool takes an email, a name or an id as proof of who is asking. The
  session decides.
- Lists take `limit` (1 to 50, default 12) and `cursor`, and return
  `{ items, nextCursor }`.
- A refusal is a `DomainError(code, message, status)`; the tool result is
  `{ error, message, retryable }`.
- MCP `annotations` are emitted from `title` and `hints`.
- `tools/tool-catalog.mjs` writes `compose/specs/tools/<site>.json` from the
  registries: `{ site, vertical, toolset: "native", tools: [{ name, title, description, effect, hints, inputSchema, outputSchema, errors, pages }] }`.

## Tools per site

Every site also has the account tools: `sign_up`, `verify_email`, `sign_in`,
`sign_out`, `whoami`, `get_account`, `list_payment_methods`,
`add_payment_method`, `remove_payment_method`.

**stays** (travel): `search_stays`, `get_stay`, `list_stay_reviews`,
`quote_stay`, `book_stay`, `list_bookings`, `get_booking`,
`quote_booking_change`, `change_booking`, `cancel_booking`.

**air** (travel): `search_flights`, `get_itinerary`, `get_seat_map`,
`get_flight_status`, `quote_trip`, `book_trip`, `list_trips`, `get_trip`,
`quote_trip_change`, `change_trip`, `cancel_trip`.

**tables** (dining): `search_restaurants`, `get_restaurant`, `find_tables`,
`hold_table`, `book_table`, `list_reservations`, `get_reservation`,
`change_reservation`, `cancel_reservation`, `join_waitlist`.

**tickets** (entertainment): `search_events`, `get_event`, `list_showtimes`,
`get_seat_map`, `hold_seats`, `buy_tickets`, `list_orders`, `get_order`,
`exchange_tickets`, `refund_order`.

**care** (health): `search_providers`, `get_provider`,
`list_appointment_slots`, `estimate_visit_cost`, `book_appointment`,
`list_appointments`, `reschedule_appointment`, `cancel_appointment`,
`list_prescriptions`, `request_refill`, `list_pharmacies`, `list_dependants`.

**market** (commerce): `search_products`, `get_product`,
`list_product_reviews`, `get_cart`, `add_to_cart`, `update_cart_item`,
`remove_from_cart`, `apply_promo_code`, `list_shipping_options`,
`quote_order`, `place_order`, `list_orders`, `get_order`, `cancel_order`,
`start_return`, `list_addresses`, `add_address`, `check_gift_card`.

A site may add a tool its flows need. It may not drop the read, quote, commit,
change and undo of its main thing.

## The corpus

`tools/intent-corpus/cuj2/`. A journey record is the v1 record plus
`vertical`, `sites`, `start`, `polarity`, `tags`, `user`, `context`, and
`key.reference`. See the design, section 6.

- A site's journeys are written as templates in
  `tools/intent-corpus/cuj2/sites/<site>.mjs`, against the site's rules and
  rows, never against a running site. A template declares its focus area and
  the countable properties its level is derived from.
- The counts per focus area and site are the design's table. A template
  module exports at least that many per cell.
- Prompts are in the persona's voice, name things as people do, and contain no
  entity codes. Dates may be relative to the world's today.
- Every step has a rubric of two to four criteria and, where a correct
  solution must call a tool, `expectedCall`.
- An open-ended step's oracle is `oneOf`. The acceptable set is computed from
  the rows by the template, and the template says in a comment why exactly
  those are acceptable.
- Generated files: `compose/specs/cuj2-corpus.json` (with keys),
  `cuj2-tasks.json` (without), `cuj2-tasks.md` (derivations and the table of
  counts), `cuj2-<id>.json` (the verifier's key per journey),
  `cuj-v2.webmcp-evals.json`.

## The verifier

- `oneOf: [ [checks…], [checks…] ]` at step level: the first alternative whose
  checks all pass decides; the verdict says which.
- `POST /verify/v1/submit/:task` accepts `{ turns: [{ step, startedAt }] }`.
  With it, a step's checks pass only on ledger entries inside that step's
  turn. Without it, behaviour is v1's.
- `nothing extra`: an `unchanged` over every successful write by the journey's
  persona on the journey's sites that no other check of the journey matched.
  Quotes and holds are not writes for this purpose.
- `signals` in every verdict: `reads`, `writes`, `refused`, `byDoor`,
  `quotes`, `commits`, `extraWrites`, and the key's `reference`.

## Proof a piece is done

- **A site:** unit tests of its rules; one test file that drives the same
  journey through pages, REST, MCP and WebMCP and gets the same rows and
  ledger; `tools/tool-catalog.mjs --check`; screenshots of home, listing,
  detail, each flow step, confirmation and account at 1280 and 390 wide, light
  theme, looked at by the builder and kept in `apps/<site>/docs/`; every flow
  completed with scripts off.
- **The corpus:** `node tools/intent-corpus.mjs --check`; the integrity proof:
  for every journey, each check fails before its reference solution and passes
  after, step by step; all journeys run in one workspace and still pass; every
  `say-no` journey fails for a run that did nothing; every `oneOf` alternative
  is reached by a solution.
- **Everything:** `npm run build`, `npm test` against Postgres, both green.
