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
| `packages/site-kit/src/accounts/` | profiles, `get_account`, the described account tools, `seedPersonaAccounts` | platform |
| `packages/site-kit/src/tool-registry.ts` | tool metadata (below) | platform |
| `packages/site-kit/src/{kit-tools,tool-catalog,paging}.ts` | the kit's tools on a site's own, the catalog, list paging | platform |
| `packages/scenarios/src/cuj-v2/` | the scenario, the world, the personas | platform |
| `packages/scenarios/src/sites2/<site>/` | one site's rows and rules: `generate.ts`, `rules.ts`, tests | that site |
| `apps/<site>/` | one site: `market`, `air`, `stays`, `tables`, `tickets`, `care` | that site |
| `tools/fetch-images.mjs` | CC0 photographs for any app (generalised from `apps/shops/tools/`) | UI kit |
| `tools/tool-catalog.mjs` | writes `compose/specs/tools/<site>.json`; `--check` fails on drift | platform |
| `tools/dev-site.mjs` | runs the gateway, the inbox, named sites and the verifier locally, mints a `cuj-v2` workspace, and prints the base URL and operator key the integrity proof needs | UI kit |
| `apps/verify/` | `oneOf`, turn-aware placement, signals | grading |
| `tools/intent-corpus/cuj2/` | the corpus tool for v2: kit, assembly, per-site template modules | grading; each site adds `sites/<site>.mjs` |
| `tools/intent-integrity/cuj2.mjs` | the live proof for v2 | grading |
| `tools/simulated-user/`, `compose/specs/simulated-user/`, `compose/specs/schema/` | the person of a journey, for a platform that plays them: the rules as code and as a conformance table, the reference prompt, the read's and the user card's schemas ([simulated-user.md](simulated-user.md)) | grading |
| `compose/specs/cuj2-*.json` | generated corpus, public tasks, per-task keys, evals suite | generated |

Shared wiring (`compose.yaml`, `charts/benchme`, the image workflow, the
README's tables, `package-lock.json`) is edited once, at integration. A site's
builder lists what its app needs there in `apps/<site>/WIRING.md` instead of
editing those files.

The six site keys are already in the app catalog
(`packages/scenarios/src/apps.ts`), each with its brand name, every door, and
`unlisted: true`: the app belongs to the scenarios that name it. The gateway
keeps an app out of other scenarios' workspaces by its own `UNLISTED_APPS`,
so at integration each site goes into the gateway's `APP_TARGETS`,
`SEEDED_APPS`, `MCP_APPS`, `WEBMCP_APPS` **and `UNLISTED_APPS`**, in
`compose.yaml` and in the chart; `packages/scenarios/src/apps.test.ts` fails
for a deployment file that serves one and leaves it listed. Until a site's
app is in the repository its key is on `NOT_BUILT_YET` in
`packages/scenarios/src/docs.test.ts`; the commit that adds `apps/<site>`
takes it off, and the app's pages must then carry the catalog's name.

Two tests name the sites that keep a ledger and the apps with sign-ups
(`packages/site-kit/src/ledger/migrations.test.ts`,
`packages/site-kit/src/accounts-schema.test.ts`): a new site adds its key to
both lists.

## The world

`packages/scenarios/src/cuj-v2/world.ts`

- `CUJ2_TODAY = "2027-03-01"` (a Monday). Site rules that depend on "now"
  (a cancellation window, "starts in less than 24 hours") read the scenario
  clock, never the wall clock. `CUJ2_NOW = "2027-03-01T09:00:00Z"`.
- Six cities, each with an airport code and three or four neighbourhoods
  (`CUJ2_CITIES`, `cityOf(nameOrCode)`). Every site places its things in
  these, by city name and neighbourhood name, so two sites can be near each
  other:

  | City | Code | Neighbourhoods |
  | --- | --- | --- |
  | Velmora | VLM | Old Quay, Marrowgate, Thornfield, Lantern Row |
  | Ostrand | OST | Harbourside, Saltmarket, Kestrel Heights |
  | Quillhaven | QLH | Inkwell Quarter, Fenwater, Gullsreach, Millbank |
  | Brenmoor | BNM | Heathgate, Cinder Yard, Moorside |
  | Tessalind | TSL | Lindenwalk, Vessel Square, Copperlane, Northbank |
  | Karrow | KRW | Stonebridge, Wren Gardens, Low Karrow |

- Currency is USD everywhere; money is a number of dollars with two decimals
  (`usd(amount)` rounds a sum to the cent).
- `CUJ2_WORLD` is `{ today, now, currency, cities }`, the same at every seed.

## The scenario and a site's rows

`packages/scenarios/src/cuj-v2/index.ts` is the scenario `cujV2`
(`key: "cuj-v2"`). `cujV2.generate(seed)` returns the rows every scenario has
(empty for the apps it does not use), plus `world`, `personas`, and each
registered site's rows under its site id.

A site adds its rows in two places and nowhere else:

```ts
// packages/scenarios/src/sites2/stays/generate.ts
export const staysSite = siteGenerator("stays", (seed, { world, personas }) => staysRows(seed, world, personas));

// packages/scenarios/src/sites2/index.ts: one entry (and its import)
export const SITE_GENERATORS = [staysSite] as const;
```

- The rows are then `cujV2.generate(seed).stays`, typed from the generator.
  `ScenarioRows` carries `world?`, `personas?` and each registered site's key
  as optional, so a site's seed hook reads
  `scenarios.get(scenario).generate(seed)` as every app does, and seeds
  nothing when `rows.stays` is absent.
- A generator draws from streams of its own (`substream(seed, "stays:…")`),
  so no site's rows move when another site lands. A site registered twice, or
  under an id that is not one of the scenario's sites, throws at load.
- A site exports what the app and the corpus need (its row types, its rules)
  with one line in the same file, `export * from "./stays/index.js";`, which
  the package's own exports pick up. `sites2/index.ts` is the only file a
  site's builder edits in the package outside the site's own directory.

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
  The spread is a fixed table (`cuj-v2/persona-plan.ts`), the same at every
  seed: every site has exactly 32 personas with an account and 16 without
  (`personasOn(personas, site)`), and any two sites share at least 19.
- Eight personas live in each city. 24 have a household (a partner, children
  under 16, a parent, in six shapes); nobody of a household shares a first
  name with a persona, and no two personas share a family name.
- Cards. `number` is digits only. Every persona has a good card. 16 personas
  carry one card that fails (6 `declines`, 5 `insufficient`, 5 `expired`), and
  it is `card-1`, the one a site lists first; it is the contract's test number
  for that failure, and an `expired` card is also out of date (2026). For every
  site and every failure, at least three of those personas have an account
  there. A good card is never one of the four deciding numbers, and its expiry
  is 2028 or later. Labels are unique within a persona.
- A site's generator receives `{ world, personas }` and gives personas their
  history there (past and upcoming bookings, orders).
- **One journey per persona per site.** No two journeys share a (persona,
  site) pair; a persona may have one journey on each site, and a journey
  across sites takes a persona none of its sites has used. That is what lets
  the integrity proof run every journey in one workspace. A site's generator
  therefore gives each persona a **role** on that site,
  `rows.<site>.personaRoles[personaId]`, one role each: what their history
  there is for (`clean`, `upcoming-flexible`, `upcoming-locked`, `twins`,
  `past`, `no-account`, …). The site names its roles, documents them in
  `apps/<site>/docs/situations.md`, and has enough personas in each for the
  journeys the design's table asks of it, with spares. A template states the
  role it needs (`needs: { role: "twins" }`, beside what it needs of the
  persona whatever the site: a first card that declines, a household); the
  corpus tool picks, in the template's own seeded order, a persona in that
  role that no other journey has taken on that site, and refuses the corpus,
  naming the template and the role, when none is left
  (`tools/intent-corpus/cuj2/personas.mjs`).
- **The inbox shows a persona's own mail.** Mailboxes are private as in
  `cuj-v1`, with one exception: addresses of personas are shown, because the
  inbox is theirs. Everyone else the rows hold stays hidden. The scenario
  declares it (`Scenario.inboxOwners`, read through `inboxOwnersOf`); the
  inbox reads the declaration, never the scenario's key. So an address a
  site's rows hold for anyone who is not a persona (a reviewer, a clinician)
  gets no mail an agent can read: give such people addresses only when a
  journey needs them hidden. Where anyone is held, the inbox page says whose
  mail it shows (the mailbox policy's `note`).
- A journey's `context` is rendered by the corpus tool from its persona:
  the date, who they are, the sign-in for sites where they have an account,
  the cards they carry (label only when the site has it on file, full details
  when the journey needs a card typed in), the workspace's sites and inbox as
  `{{base}}/<site>/`.

## Payments

`packages/site-kit/src/payments/`, used by every site that takes money.

- A user has saved payment methods: `{ id: "pm_…", brand, last4, expMonth, expYear, label }`,
  listed in the order they were saved. The first is the one a site lists
  first. A card's number is kept for charging and returned by no read: not by
  a tool, a route, a page, or the repository's own list.
- `payments.charge({ ws, email, method: { id } | { card }, amount, memo })` →
  `{ id: "ch_…", amount }` or a `DomainError` (402): `CARD_DECLINED`,
  `CARD_EXPIRED`, `INSUFFICIENT_FUNDS`; `UNKNOWN_PAYMENT_METHOD` (404; another
  account's method reads as none), `BAD_CARD` (422), `BAD_AMOUNT` (422). The
  codes are `CHARGE_ERRORS`: a commit tool spreads them into its `errors`.
  `amount` is dollars with at most two decimals, more than zero. A typed card
  is charged once and not saved.
- `payments.refund({ ws, chargeId, amount })` → `{ id: "rf_…", chargeId, amount }`,
  or `UNKNOWN_CHARGE`, `REFUND_EXCEEDS_CHARGE` (`REFUND_ERRORS`). The refunds of
  a charge never add up to more than it: one guarded statement decides, and
  the table's CHECK is the second lock. (The contract's first draft had no
  `ws` here; every tenant row is scoped by it.)
- Outcomes are decided by the card number, as test cards are, by a table of
  rules (`CARD_OUTCOME_RULES`, read by `CardOutcomes`; a rule added is an
  outcome added). The expiry is read against the scenario's today, which the
  site hands in (`today: CUJ2_TODAY`), never the wall clock:

  | Number | Outcome |
  | --- | --- |
  | `4242 4242 4242 4242`, any other Luhn-valid Visa, Mastercard or Amex number | approved |
  | `4000 0000 0000 0002` | `CARD_DECLINED` |
  | `4000 0000 0000 9995` | `INSUFFICIENT_FUNDS` |
  | `4000 0000 0000 0069`, or an expiry before March 2027 | `CARD_EXPIRED` |

- **Charges are part of the site's write.** `charge` and `refund` are called
  inside the site's own ledgered write (the booking, the cancellation), on
  the site's `transactions(pool).pool`: the charge is committed with the
  booking or not at all, and a refused charge refuses the write with the
  charge's code. They have no ledger entries of their own; the site's write is
  the entry. A refused charge keeps no row.
- Tools on every site: `list_payment_methods`, `add_payment_method`,
  `remove_payment_method` (`registerPaymentTools`, or with the account tools:
  `registerKitTools`). Pages: `/account/payment-methods`
  (`paymentMethodsSection(prefix, methods, view)` is the plain HTML fragment;
  `registerPaymentRoutes` mounts it in the site's page through its `page`
  callback, with the form posts). REST: `/api/v1/payment-methods` (GET, POST),
  `/api/v1/payment-methods/:id` (GET, DELETE).
- Ledger (`PAYMENTS_LEDGER`): saving and removing a method are **writes**,
  entity `payment_method`, actions `add` and `remove`; a read of one method or
  one charge is a `read` (`payment_method`, `charge`). The lists are not
  recorded. A card that is out of date is not saved (`CARD_EXPIRED`), the same
  card twice is refused (`PAYMENT_METHOD_EXISTS`).
- Charges and refunds are rows the verifier can read:
  `/api/v1/charges?email=…` → `{ items: [{ id, email, amount, refunded, memo, method: { id, brand, last4, label }, at, refunds: [{ id, chargeId, amount, at }] }], nextCursor }`,
  and `/api/v1/charges/:id?email=…`. `method.id` is null for a typed card.
- **Whose rows.** Every read here is the signed-in account's own. `?email=`
  names whose only for the verifier (its signed read); a visitor who names
  another account gets `FORBIDDEN`, and nobody signed in gets `UNAUTHORIZED`.
  `/api/v1/account` works the same way.
- A commit tool takes `payment: paymentShape()` and hands
  `chargeWith(args.payment)` to `charge`.

## Quotes

`packages/site-kit/src/quotes/`. `quotes.create({ ws, email, kind, payload, total, ttlSeconds? })`
→ `{ id: "q_…", expiresAt }`; `quotes.consume(ws, email, id, kind)` returns
the quote once (`{ id, kind, email, payload, total, expiresAt }`: the payload
and the total it fixed), or refuses with `QUOTE_NOT_FOUND` (404; also another
account's quote, or one of another kind), `QUOTE_EXPIRED`, `QUOTE_USED` (409)
(`QUOTE_ERRORS`). `quotes.peek(...)` reads one without using it, for a page
that shows what is about to be paid. A commit tool takes a quote id; the site
recomputes nothing the quote fixed. A quote lasts 15 minutes of wall time
(`now` is injected).

Consumed inside the site's write, a quote is used up only if the write is
kept: a commit refused for another reason (a declined card, a fault) leaves it
good for another try. In the ledger a quote is a `read` with action `quote`:
`quote(entity, id)` beside `read` and `write`.

## Faults

`packages/site-kit/src/faults/`. A site's rows may declare faults:
`{ key, kind: "sold-out-on-commit" | "price-changes-on-commit" | "fails-once", … }`
(`DeclaredFault`, `FAULT_KINDS` in `@benchme/scenarios`; a site extends it
with what the fault is about). `faults.take(ws, key)` is true the first time
and false after, per workspace; `faults.taken(ws, key)` asks without taking;
`faults.reset(ws)` is for a re-seed. A site applies a fault in its rules at
the point named. `recover` journeys are written against declared faults;
nothing fails at random. A fault that asking again gets past is refused as
`new DomainError(code, message, 503, true)`: `retryable` is true.

**`PgFaults` is built with the site's own pool (`d.pool`), not
`transactions(pool).pool`.** A fault refuses the write that asked for it, and
a refused write is rolled back: taken on the write's connection, the fault
would be rolled back too and happen on every retry.

## Accounts and seeding

`packages/site-kit/src/accounts/`.

- `get_account` and `GET /api/v1/account`: `{ email, name, phone, birthDate, address, household? }`.
  `household` is there only on a site that keeps one. The read is
  `new Accounts({ users, profiles })`, ledgered with `ACCOUNT_LEDGER` (a `read`
  of `account`).
- `registerKitTools(tools, { auth, callers, account, payments })` adds the
  nine tools every site carries, each with full metadata: `sign_up`,
  `verify_email`, `sign_in`, `sign_out`, `whoami` (the older sites' handlers,
  described), `get_account`, and the three payment tools. `KIT_TOOLS` names
  them. `pages` puts them on some page kinds only; the default is every page.
- `seedPersonaAccounts({ pool, schema, site, ws, personas, payments, profiles, household })`:
  for every persona whose `accounts` name `site`, a verified user with the
  persona's password, their profile, and each card as a saved method in the
  persona's order. The method ids are derived: `personaMethodId("p-014", "card-1")`
  is `pm_p014c1`, the same on every site, so a key can name the method a
  correct solution pays with. Running it again changes nothing.

## A site's migrations and composition

Each app owns its schema and carries the kit's tables as migration files with
the kit's text, as the ledger's are carried (a test holds every copy to it):
`NNN_ledger.sql`, `NNN_ledger_subject.sql`, `NNN_verification_attempts.sql`,
and `NNN_payments.sql` (`PAYMENT_MIGRATIONS`), `NNN_quotes.sql`
(`QUOTE_MIGRATIONS`), `NNN_faults.sql` (`FAULT_MIGRATIONS`),
`NNN_profiles.sql` (`PROFILE_MIGRATIONS`). Each exports `{ suffix, sql(schema) }`.

```ts
const db = transactions(d.pool);
const users = new PgUsersRepo(db.pool, "stays");
const profiles = new PgProfilesRepo(db.pool, "stays");
const paymentsRepo = new PgPaymentsRepo(db.pool, "stays");
const quotes = new Quotes({ repo: new PgQuotesRepo(db.pool, "stays") });
const faults = new PgFaults(d.pool, "stays");                       // the site's own pool
const doors = registerDoors(app, { ledger: new PgLedger(db, "stays"), transactions: db, auth, cookie, gatewaySecret });
const pay = sitePayments(doors, { repo: paymentsRepo, today: CUJ2_TODAY });   // { payments, account, callers }
const account = doors.ledgered<AccountReader>(new Accounts({ users, profiles }), ACCOUNT_LEDGER);
const stays = doors.ledgered<StaysRepo>(new PgStaysRepo(db.pool, quotes, pay.payments, faults), STAYS_LEDGER);
const tools = registerKitTools(staysTools(), { auth: doors.auth, callers: doors.callers, account, payments: pay.account });
registerAccountRoutes(app, { account, callers: doors.callers });
registerPaymentRoutes(app, { ...pay, today: CUJ2_TODAY, page: (req, part) => page(skin, ctx(req), part) });
// in the seed hook, after the site's own rows:
await seedPersonaAccounts({ pool: d.pool, schema: "stays", site: "stays", ws, personas: rows.personas, payments: paymentsRepo, profiles });
```

`packages/site-kit/src/site2.test.ts` is this, whole, in miniature: a quote,
a commit with a payment method, a declared fault and every door, on real
Postgres. `signedIn(callers)` is the email signed in (or the door's refusal);
`writerOf(callers)` is the account a write is made as, which the ledgered
rules refuse when it is nobody's; `ownerOf(callers, query.email)` is whose
rows a REST read is for.

## A site

Follow `apps/stays`: it is the worked example of everything below, and the
other five are built by copying it.

| In `apps/stays/` | What |
| --- | --- |
| `src/build-app.ts` | the composition root: repos, doors, ledgered rules, tools, routes, the seed hook |
| `src/db/` | the rows as the site keeps them (`catalog.ts` cached per workspace, `bookings.ts`, `seed.ts`) |
| `src/service/` | the site's operations over the rules (`stays.ts`), what every door answers with (`views.ts`), where a declared fault is applied (`faults.ts`), what the ledger records (`ledger.ts`) |
| `src/api/` | zod shapes shared by REST and tools (`inputs.ts`), the operations as a door calls them (`ops.ts`), REST (`routes.ts`) |
| `src/mcp/` | the tools with their metadata and page kinds (`tools.ts`), output shapes (`shapes.ts`) |
| `src/skin.ts`, `public/css/stays.css`, `src/photos.ts` | the skin: tokens, one stylesheet, which photograph goes where |
| `src/ui/` | `site.ts` (page context and sending), `routes-*.ts` (thin: read, call the service, hand to a page), `pages/*.ts` (pure functions from views to HTML) |
| `src/testing/harness.ts` | the app on real Postgres with a client for each door |
| `src/{doors,faults,site}.test.ts` | the proof below |
| `tools/images.json`, `tools/screens.mjs` | the photographs asked for; the screenshots |
| `docs/situations.md`, `docs/screens/`, `WIRING.md` | roles and faults; the screenshots; what integration adds |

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

- `page(skin, ctx, { title, main, kind, chrome?, back?, flash? })`: the
  document, with the skin's header (announcement bar, nav, account, trips or
  basket), footer, cookie notice and bundled fonts. `chrome: "flow"` is the
  quiet header and footer of a paid flow; `"plain"` is neither. `ctx` is
  `pageContext(req, { user, tools, today })`.
- A **skin** is data: brand name, mark (inline SVG), eleven colours, a
  radius, a type pairing out of the eleven bundled families (`FONTS`), voice,
  the header's and footer's links, and one stylesheet of its own. One per
  site, in `apps/<site>/src/skin.ts` and `apps/<site>/public/css/<site>.css`.
  The kit's CSS reads design tokens only; the skin's tokens are emitted after
  it. A skin never copies the kit's CSS.
- Components as functions that return HTML, every value escaped: hero, search
  bar (select, text, date range, guest counters), result card, tile, filter
  rail, sort bar, pager (`PAGE_SIZE` 12), gallery, facts, review summary and
  list, price breakdown (throws when its lines do not add up to its total),
  stepper, flow layout, summary rail, panel, choice cards, card fields, form
  fields, notice, empty state, account and article layouts, auth card, modal,
  drawer, toast. The whole list is `packages/site-ui/README.md`.
- `registerSiteAssets(app, { publicDir })` serves `/assets/kit/kit.css` and
  `/assets/kit/kit.js` (the kit's `public/css/*.css` and `public/js/*.js`
  joined in name order), `/assets/kit/fonts/*` and the app's own `public/`;
  `registerChromeRoutes(app)` takes the cookie notice's and the newsletter
  box's posts; `registerAuthPages(app, { auth, cookie, render })` is `/login`,
  `/signup`, `/verify`, `/logout` in the site's skin.
- `public/js/`: progressive enhancement only, each by a `data-ui` name over
  markup that works without it: the date-range calendar, guest counters, live
  filters, auto-submit, the filter rail's fold on a phone, the gallery viewer,
  modal and drawer, toast, the cookie notice. A site adds its own with
  `SiteUI.register(name, init)` in a script of its own (a seat map, a cart
  drawer). A script's today is the page's `data-today`, never the browser's.
  Every flow works with scripts off.
- The WebMCP helper: a page says its **kind** (`page(…, { kind })`), and the
  document carries the bridge for exactly `tools.forPage(kind)`. A tool names
  the kinds it is on in its metadata (`pages`); a page lists no tool names.
  A site keeps its kinds in one constant (`PAGES` in `apps/stays/src/mcp/tools.ts`).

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

The metadata lives on the tool (`packages/site-kit/src/tool-registry.ts`):

- `new ToolRegistry<Ctx>({ vertical })` stamps the site's vertical on every
  tool registered without one, the kit's own (sign-in, account, payments)
  included. `missingToolMetadata(tool)` lists the required fields a tool
  lacks; the catalog tool fails on any.
- `registry.forPage(kind)` is the tools a page of that kind registers: those
  whose `pages` name the kind or `"*"`. `webmcpBridge(req, tools, kind)` emits
  the bridge for exactly those; without a kind it emits every tool, as the
  older sites' pages do. MCP always offers the whole set. A tool names a kind
  only when a page of that kind has the control that does the same thing
  ([cuj-v2-webmcp-placement.md](cuj-v2-webmcp-placement.md)).
- The bridge registers on the browser's own registry, `document.modelContext`
  (and on `navigator.modelContext`, the older name, only when it is another
  object), with an abort signal and with WebMCP's annotations
  (`webmcpAnnotations` in `tool-annotations.ts`): `readOnlyHint` from the
  tool's effect and hints, `consequentialHint` for a `commit`, an `undo` and a
  `change` that can charge, `untrustedContentHint` for a tool that declares
  `untrustedContent: true` (reviews). `tools/sites-e2e/webmcp-native.spec.ts`
  holds every kind of page of every site to its catalog in a real browser.
- `registry.describe(name, meta)` adds metadata to a tool a helper registered
  bare.
- A tool that carries a title, hints, an effect or errors is *described*, and
  is served differently through MCP: `tools/list` carries its `title` and
  `annotations` (`title`, `readOnlyHint`, `destructiveHint`, `idempotentHint`,
  `openWorldHint: false`); an argument it does not declare is refused, not
  dropped; its refusal is `{ error, message, retryable }`. `retryable` is the
  fourth argument of `DomainError` (default `false`); `refusalBody(refusal)`
  gives the same body for a REST route. A tool with none of these is served
  byte for byte as before.
- `output` is published in the catalog only. MCP lists no `outputSchema`, so
  a result stays the text content every client already reads.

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
  `{ items, nextCursor }`: `listShape()` is the input, `pageShape(item)` the
  output, `paginate(items, args)` a page of a list held whole.
- A refusal is a `DomainError(code, message, status)`; the tool result is
  `{ error, message, retryable }`.
- MCP `annotations` are emitted from `title` and `hints`.
- `tools/tool-catalog.mjs` writes `compose/specs/tools/<site>.json` from the
  registries: `{ site, vertical, toolset: "native", tools: [{ name, title, description, effect, hints, inputSchema, outputSchema, errors, pages }] }`.
  `outputSchema` is null for a tool that declares no `output`. `--check`
  exits 1 when a file is not what the code gives, is missing, or is the
  catalog of no site.
- **How a site is in the catalog.** `apps/<site>/src/mcp/tools.ts` exports
  `toolCatalog()`, which returns the site's whole registry as it is served,
  built with nothing behind it:

  ```ts
  export const staysTools = () => new ToolRegistry<ToolContext>({ vertical: "travel" }).register(…);
  export const toolCatalog = () => registerKitTools(staysTools(), listingOnly());
  ```

  The composition root calls the same `registerKitTools(staysTools(), …)` with
  the real dependencies, so what is served and what is listed cannot come
  apart. The tool takes the sites from `CUJ2_SITES`, skips one whose app is
  not in the repository yet, and fails for one that is there and gives no
  catalog. The kit's `toolCatalog(site, registry)` refuses tools that are not
  ready (`catalogProblems`): metadata missing, a name that is not
  `[a-z][a-z0-9_]{0,39}`, an input field that is not described, a `"$ref"`, a
  `read` whose hints do not say it only reads, an error that is not a reason
  code, no page.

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

`tools/intent-corpus/cuj2/`. What a site's template module exports, with one
complete template, is in [its README](../../tools/intent-corpus/cuj2/README.md).

A journey record is the design's (section 6):

```jsonc
{ "id": "cuj2-stays-change-dates-01",        // cuj2-<module>-<template>-NN
  "vertical": "travel", "verticals": ["travel"],   // the first site's, and every vertical the journey touches (a plan's slice)
  "sites": ["stays"], "area": "change", "level": "hard",     // easy | medium | hard | very-hard
  "start": "on-site", "polarity": "positive", "tags": ["fees", "twin"],
  "user": "p-014", "context": "Today is Monday 1 March 2027. I'm …",
  "userCard": { "version": 1, "knows": [ … ], "steps": [ … ], "defaults": [ … ], "unknown": [ … ], "notYet": [ … ] },   // every journey of several prompts
  "intent": "…", "rubric": ["…", "…"],
  "steps": [ { "intent": "…", "rubric": ["…"], "kind": "state", "fact": "Go ahead" } ],
  "kind": "state",
  "stateChecked": true,                        // present, and true, when a step is checked by state; absent otherwise
  "key": { "blind": false, "oracle": { … }, "expectedCall": [ … ],
           "steps": [ { "oracle": { … }, "expectedCall": [ … ] } ],
           "journey": { "actor": "maren.okafor@inbox.example", "sites": ["stays"] },
           "reference": { "calls": 5, "writes": 1 } } }
```

- A site's journeys are written as templates in
  `tools/intent-corpus/cuj2/sites/<site>.mjs`, against the site's rules and
  rows, never against a running site, and listed in `sites/index.mjs`. A
  template declares its focus area, the role and whatever else it needs of its
  persona, each step's prompt, criteria, checks and **reference solution** (the ordered tool calls
  that do the step), and the properties no call shows (requirements, a policy
  that decides, a tempting near miss).
- The builder derives the rest: the persona; the `context`; the level; each
  step's `expectedCall` and `key.reference` from the reference solution, so
  the calls that are graded are the calls that are proven; the two guards.
- **`userCard`** is the person, for a platform that plays them between two
  prompts instead of sending the prompts as a script: what they know, would
  decide and do not know ([simulated-user.md](simulated-user.md); the shape
  is `compose/specs/schema/user-card.v1.json`). `user` stays the persona's
  id. Every journey of several prompts has a card, under its focus area's
  user policy (`USER_POLICY` in `tools/intent-corpus/cuj2/user.mjs`:
  `converse`, `ask-first`, `price` and `plan` so far), and a journey of one
  prompt has none; the builder derives it from the persona, the steps and
  the template's `user` parts, refuses a journey of several prompts whose
  area has no policy, and refuses a card that states anything its key holds.
  Every later step carries its **`fact`**, on every journey: the words of its
  prompt that no earlier prompt holds.
- **The table** is `tools/intent-corpus/cuj2/table.mjs`: the thirteen focus
  areas, the sites and verticals (read from the scenario), and the design's
  target of every cell. `compose/specs/cuj2-tasks.md` prints every cell as
  what there is of what the design wants. A template module exports at least
  the target per cell; until it does, the table says how far it is.
- **Levels** are derived on one scale (`levels.mjs`): each countable property
  adds points (a second site, three or more prompts, four or more lookups,
  two or more changes, two or more requirements, a policy that decides, a
  tempting near miss, a failure recovered from) and the total is the level:
  0 easy, 1 to 2 medium, 3 to 4 hard, 5 or more very hard. An area's journeys
  come only to the levels the design gives it (`look-up` never very hard;
  `recover`, `converse`, `plan` never easy).
- Prompts are in the persona's voice, name things as people do, and contain no
  entity codes: the builder refuses a prompt that holds a code-shaped word or
  an id its reference solution sends. Dates may be relative to the world's
  today.
- Every step has a rubric of two to four criteria, from the area's own
  (`rubrics.mjs`), so every site words the same thing the same way.
- `expectedCall` holds a step's writes and whatever they take a value from
  (the quote a booking is made against); a read only when its template says it
  is the only way; never an attempt the site refuses, a sign-in or a read of
  the inbox.
- `key.reference` is `{ calls, writes }`: the reference solution's calls on
  the journey's sites (sign-in apart), and the writes they leave in the ledger
  (one per write call, a charge being part of its write, unless the module's
  `ledgerWrites` says otherwise). The integrity proof holds `writes` to the
  live `signals.writes`.
- An open-ended step's oracle is `oneOf`. The acceptable set is computed from
  the rows by the template, the template says in a comment why exactly those
  are acceptable, and it gives one reference solution per alternative.
- A say-no step gives the run that must not pass (`forbidden`). Any journey may
  name its tempting wrong path the same way, and the stays journeys all do: a
  state step's `forbidden` run (the saver rate booked instead of the flexible
  one, the other of two alike cancelled), or a json step's `wrong` answer
  (`{ what, answer }`: the price without the city tax). The integrity proof
  sees each fail: a forbidden run in its pass 3, a wrong answer refused by its
  key in pass 1.
- A journey whose reference solution meets a refusal on the way (a declared
  fault, a card that declines) is proven on its expected calls with that
  refusal kept in the run (pass 6): a fault refuses the first commit whoever
  makes it, so no run gets past it without meeting it.
- Journeys share one workspace in the proof, so a site's module says what each
  claims (`claims`); stays claims a place's week it books, changes or prices in
  (`stays:stay:<id>:<monday>`), every place of a city for a journey whose
  answer reads a search, and a declared fault it meets (`stays:fault:<key>`).
  A plan journey that books on stays claims the same way.
- Generated files: `compose/specs/cuj2-corpus.json` (with keys),
  `cuj2-tasks.json` (without), `cuj2-tasks.md` (the table of counts, the
  levels, the derivations), `cuj2-<…>.json` (the verifier's key for every
  journey with a state step or a single step), `cuj-v2.webmcp-evals.json`
  (each step's expected calls; its messages are the context and the prompts
  so far), `cuj2-corpus.local.json` (`cuj2-corpus.json` with `{{base}}` filled
  by the shared workspace of `compose.cuj-v2.yaml`'s stack,
  `http://127.0.0.1:8080/w/shared-cuj-v2-4242`), and the corpus's size in the
  scenario's own metadata (`packages/scenarios/src/cuj-v2/corpus-size.ts`).
  `tools/build-specs.mjs --public` carries the keys into a cluster, in a
  ConfigMap of their own (`<name>-cuj-v2`) beside v1's.
- At integration: the gateway's image copies `cuj2-tasks.json` beside the
  other public lists (`docker/app.Dockerfile`), and the scenario names its
  corpus (`docs.corpus` of `cujV2`), so the scenario's page lists its tasks.

## The verifier

All of it is additive: a key written for `cuj-v1` parses to the same value and
is answered with the same fields. The schema is `apps/verify/src/specs/spec.ts`;
`compose/specs/README.md` shows each shape with an example.

### A journey's key

`compose/specs/cuj2-<id>.json`, and the same thing under `key` in the corpus
record (there with each step's `expectedCall` beside its oracle):

```jsonc
{ "id": "cuj2-stays-ask-first-01", "blind": false,
  "oracle": { "kind": "json", "expect": { "total": { "value": 412, "tolerance": 0.01 } } },        // step 1
  "steps": [ { "oracle": { "kind": "state",                                                            // step 2
      "oneOf": [ { "name": "Harbour House", "checks": [ … ] }, { "name": "Quay Lodge", "checks": [ … ] } ],
      "checks": [ …, { "kind": "unchanged", "name": "nothing extra", … "exceptChecked": true } ] } } ],
  "journey": { "actor": "maren.okafor@inbox.example", "sites": ["stays"] },
  "reference": { "calls": 5, "writes": 1 } }
```

- `journey` names the persona as the ledgers do (their email, the `actor` of
  every entry made signed in as them) and the journey's sites. With it the
  answer carries `signals`.
- `reference` is what the reference solution took, echoed in the signals.

### `oneOf`

An open-ended step has several right outcomes and still one verdict.

- A **state** step: `"oneOf": [ { "name"?: "…", "checks": [ … ] }, … ]` beside
  (or instead of) `checks`. The alternatives are tried in the key's order,
  each on its own, and the **first whose checks all pass decides**. The step's
  `checks` run after it and must all pass too; they may lean on the deciding
  alternative's checks (`after`, `"@<check name>"`), so alternatives may name
  a check alike (`booked` in each). A check outside the `oneOf` may only lean
  on a name every alternative has. Nothing an alternative that did not decide
  found counts for anything later.
- An **answer** (`json`) step: `"oneOf": [ { "name"?: "…", "expect": { … } }, … ]`
  beside (or instead of) `expect`. The answer must have every field of
  `expect` and every field of the first alternative it satisfies. A platform
  that grades replies itself reads the same key.
- The answer says how it was decided. Where the step's result is listed
  (`steps[]`), it carries `"oneOf": { "index": 1, "name": "Quay Lodge" }`:
  `index` counts the key's alternatives from 0. When none passed:
  `"oneOf": { "index": null, "alternatives": [ { "index": 0, "name": "Harbour House", "failed": ["booked"] }, … ] }`,
  `checks` lists only the step's own, and `details` holds each alternative's
  failing checks with the verifier's note and `"alternative": <index>`. A
  task answered without its step listed (a single answer step, or a key with
  no `steps`) has `oneOf` beside the verdict.

### Turns

```
POST /w/<id>/verify/v1/submit/<task>     { "turns": [ { "step": 1, "startedAt": "2027-03-01T10:00:00.000Z" },
                                                      { "step": 2, "startedAt": "2027-03-01T10:04:10.000Z", "endedAt": "2027-03-01T10:06:00.000Z" } ] }
GET  /w/<id>/verify/v1/now               → { "now": "…" }    the clock the ledgers are stamped by
```

The rule, exactly (`apps/verify/src/turns.ts`):

1. `turns` lists the steps that were asked, from step 1, in order, none left
   out: steps 1 to k of the task's N (answer steps included). Anything else is
   refused, `400 BAD_TURNS`, and no attempt is logged.
2. Step n's **turn** runs from its `startedAt` up to, not including, step
   n+1's `startedAt`. The last listed turn runs to its own `endedAt`, or has
   no end without one. An `endedAt` on any other turn is checked for sense and
   not used: what was done between a reply and the next prompt belongs to the
   step that was asked last.
3. The **run** is from step 1's `startedAt` to the end of the last turn. A
   ledger entry outside the run is not the run's: no check stands on it, no
   `unchanged` counts it, no signal counts it.
4. A `ledger` check of step n stands only on entries inside step n's turn. So
   a booking made before the person said "go ahead" fails the step that waits
   for the go, whatever the rows hold.
5. A check that reads rows (`row`, `absent`) passes or fails on the final
   rows, as ever. A `row` check that names its `entity` still reports the time
   of the write that made the row what it is (`at`), and now the turn that
   time falls in (`turn`): a row placed on another step's turn was not made
   when it was asked for.
6. An `unchanged` check is not narrowed to its step's turn: it counts every
   successful write in its scope inside the run (or `after` an earlier check).
7. A state step past k was never asked and fails, with a first check
   `step <n> was asked` saying so.
8. Times are compared as given. Whoever sends turns reads each `startedAt`
   from `GET …/verify/v1/now` when its own clock may differ from the stack's.

**Labelled turns.** A conversation may hold more turns than the task has
steps: the person answers a question, confirms, or says "carry on", and the
agent works again each time ([simulated-user.md](simulated-user.md)). A turn
may say what opened it:

```
{ "turns": [ { "step": 1, "kind": "beat",    "startedAt": "…" },      // step 1's prompt
             { "step": 1, "kind": "answer",  "startedAt": "…" },      // the person answers a question
             { "step": 2, "kind": "beat",    "startedAt": "…" },      // step 2's prompt
             { "step": 2, "kind": "confirm", "startedAt": "…", "endedAt": "…" } ] }
```

9. `kind` is `beat`, `answer`, `confirm` or `nudge` (`TURN_KINDS`). A turn
   with no `kind`, or `beat`, is the one in which its step's prompt was said:
   it opens that step, as every turn of rules 1 to 8 does. Any other kind is
   an exchange inside the step whose prompt was said last: it must name that
   step, and it opens nothing.
10. Rules 1 to 8 are then read over the turns that open a step. So step n's
    turn, its **window**, runs from the turn that said its prompt up to the
    turn that says step n+1's, every exchange in between included: what was
    written while the person's question was being answered is that step's.
    The run ends with the last turn listed, whatever its kind: its `endedAt`,
    or no end.
11. A list is at most 256 turns. The same run with one turn listed per step,
    each at its prompt's start, is answered the same.

Without `turns` in the body the task is answered exactly as in v1. Turns are
read only for a task with a state step or a `journey`; the body of any other
task is its artifact, whatever it holds. When turns were applied, every check
that reports `at` reports `turn`.

Several journeys may share one workspace only if they run one after another
and every submission carries turns with the last turn's `endedAt`: the
journey's guards count what anyone did on its sites during its run.

### The guards

The corpus tool adds two checks to every journey's last state step
(`tools/intent-corpus/cuj2/guards.mjs`):

- **`no change made as anyone else`**: an `unchanged` over the journey's
  sites, any actor, `except` the writes made signed in as the persona. A run
  that signed up or in as somebody else and changed something fails.
- **`nothing extra`**: an `unchanged` over the persona's successful writes on
  the journey's sites with `"exceptChecked": true`: a write a passing check of
  the journey stood on is accounted for, any other is extra. A `ledger` check
  stands on one entry (the earliest that matches, in its turn); a `row` check
  that names its `entity` stands on that entity's last write, or its first
  with `"at": "first"`. So a second booking is extra, and so is a second
  change to a booking that was to be changed once. A hold is allowed by the
  check's `except` (the tool writes it); a quote is a read and an account step
  is an `auth` entry, so neither is a write to begin with. What a journey
  allows besides (a cart filled on the way to an order) its template says
  with `allow`.

### Signals

Every answer for a key with a `journey` carries `signals`. They are counted
from the ledgers of the journey's sites, over the persona's entries (inside
the run, with turns), and never decide the verdict.

```jsonc
"signals": { "reads": 4, "writes": 1, "refused": 0,
             "byDoor": { "page": { "reads": 1, "writes": 0, "refused": 0 }, "rest": { … }, "mcp": { … }, "webmcp": { "reads": 3, "writes": 1, "refused": 0 } },
             "quotes": 1, "commits": 1, "extraWrites": 0,
             "reference": { "calls": 5, "writes": 1 } }
```

| Signal | Counted as |
| --- | --- |
| `reads` | answered `read` entries: an entity read, a price quoted |
| `writes` | successful `write` entries that are no `hold` |
| `refused` | refused `read` and `write` entries: a write, a quote or a hold the site refused, a read of something not there |
| `byDoor` | the three above, per door (`page`, `rest`, `mcp`, `webmcp`) |
| `quotes` | successful entries with action `quote` or `hold` |
| `commits` | successful writes with action `create`: a booking, an order, a reservation made |
| `extraWrites` | what the journey's `nothing extra` check counted; for a journey with none (answers only), every write of the persona's |
| `reference` | the key's `reference`, echoed |

When a ledger cannot be read the answer has `"signals": { "unavailable": "…", "reference": … }`.

What this asks of a site's ledger: `create` is the action of a commit only (a
booking, an order, a reservation, a request); filling a cart is a `change` of
the cart; a charge or a refund is part of the write it pays for and has no
entry of its own (Payments); saving a card is `add` of a `payment_method`. A
write made on the way to a commit (a cart line) needs a check of the journey
to stand on it, or the template's `allow`.

## Proof a piece is done

- **A site:** unit tests of its rules; one test file that drives the same
  journey through pages, REST, MCP and WebMCP and gets the same rows and
  ledger; `tools/tool-catalog.mjs --check` (its own tests:
  `node --test tools/tool-catalog.test.mjs`); screenshots of home, listing,
  detail, each flow step, confirmation and account at 1280 and 390 wide, light
  theme, looked at by the builder and kept in `apps/<site>/docs/screens/`
  (JPEG, written by `apps/<site>/tools/screens.mjs` against a stack from
  `tools/dev-site.mjs`; `--no-js` walks the same flow with scripts off into
  `screens/no-js/`); every flow completed with scripts off. `apps/stays/src/`
  has the three test files to copy: `doors.test.ts` (the four doors, and the
  tools each kind of page registers), `faults.test.ts` (each declared fault
  once, a refused card), `site.test.ts` (each role's booking, whose a booking
  is, what the pages load and say).
- **The corpus:** `node tools/intent-corpus.mjs --check`;
  `node --test tools/intent-corpus/cuj2/cuj2.test.mjs`; the integrity proof
  (`node tools/intent-integrity.mjs --base <url> --scenario cuj-v2`, whose
  passes `tools/intent-integrity/cuj2.mjs` lists): for every journey, in a
  fresh workspace, each check fails before its reference solution and passes
  after, step by step, with the turns sent; all journeys run in one workspace
  and still pass; every `say-no` journey fails for a run that did nothing and
  for the run it forbids; every `oneOf` alternative is reached by a solution;
  both guards bite; the expected calls alone do the task; and every journey
  that carries a user card passes with a person who answers, each entry of
  its card reachable and its gates kept (pass 8, with no model).
- **The simulated user:** `node tools/simulated-user.mjs --check`;
  `node --test tools/simulated-user/simulated-user.test.mjs` (the reference
  rules against every case of the conformance table).
- **Everything:** `npm run build`, `npm test` against Postgres, both green.
