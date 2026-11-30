# Calvenor Health: builder's notes

Where things are and why, for whoever continues: phase B (the pages) and
phase C (this site's journeys). The contract is
`docs/scenarios/cuj-v2-build.md`; what follows is what this site chose
inside it.

## Layout

```
packages/scenarios/src/sites2/care/
  types.ts, types-account.ts   the rows (catalogue; what accounts hold)
  clock.ts                     dates and times on the scenario clock
  policy.ts                    the policy numbers, appointment types, help pages (written from the numbers)
  rules.ts → rules/*.ts        the rules: slots, cost, booking, changes, refills, patients, search, faults
  generate.ts → gen-*.ts       the generator; roles.ts gives every persona a role; history-book.ts keeps the account rows
  situations.ts → situations/* finders over the rows; view.ts asks the rows the way the rules do
apps/care/
  migrations/                  001 the site's own tables; 002..008 the kit's, with the kit's text
  src/db/                      stores: plain SQL, no rules (catalog-store, account-store, rows, seed)
  src/services/                the rules applied: world (catalogue + what faults did), catalog, patients, appointments, prescriptions; ledger.ts
  src/api/                     inputs.ts (the shapes every door takes), routes.ts (REST)
  src/mcp/                     tools-*.ts, shapes.ts (outputs), tools.ts (careTools, toolCatalog)
  src/ui/                      the placeholder shell and the sign-in pages: phase B replaces these two files
  src/testing.ts               the test harness: the app on Postgres, workspaces, REST / MCP / verifier callers
```

Exports: `import { careRules, careSituations, careRows, type CareRows } from
"@benchme/scenarios"`. The rules and the finders are namespaced so nothing of
this site's collides with another site's exports in `sites2/index.ts`.

## Choices the contract left open

- **One clock for the six cities.** A time "HH:MM" on a date is that moment
  on the scenario clock (`CUJ2_NOW` is 09:00 on the Monday). No time zones.
- **Visit type and appointment type are two things.** Visit type is how it is
  held (`in-person`, `video`): a clinician's session is one or the other.
  Appointment type is what it is (`new-patient` 40 min, `follow-up` 20,
  `annual-check` 40, `vaccination` 20, `video-consult` 20). New-patient visits
  may be held by video; follow-ups, annual checks and vaccinations are in
  person; a video consult is by video. Lengths are multiples of the 20-minute
  diary cell, and a 40-minute visit needs two free cells in a row in one
  session, so "the earliest slot" depends on the type.
- **Seen before = a completed visit with that clinician.** A booked or missed
  one does not count. A vaccination is the one type open to a patient the
  clinician has not seen.
- **`estimate_visit_cost` always takes a slot** and is refused when the visit
  could not be booked (with the booking rule's code). There is no price-only
  estimate: prices without a slot are read from the plan's copay table
  (`get_coverage`, `list_insurance_plans`) and the clinician's self-pay
  prices (`get_provider`).
- **`book_appointment` always takes the estimate's `quoteId`**, in person
  too. `payment` is needed only when the estimate has an amount due now
  (video). A commit checks the diary again; the price is the quote's unless
  what it was worked out from changed (`PRICE_CHANGED`).
- **Cancelling.** Free until 24 hours before (the boundary included). After
  that `cancel_appointment` is refused with `FEE_NOT_ACCEPTED` until
  `acceptFee: true`. The fee of an in-person visit is charged to `payment` if
  given, else to the card on file, which is the first saved card of the
  account (`NO_CARD_ON_FILE` when there is none). For a prepaid video visit
  the fee is kept from the prepayment (never more than was paid) and the rest
  refunded to the charge.
- **Rescheduling** keeps clinician, patient, appointment type and visit type;
  it moves no money. It is held to the referral on the new date, the diary,
  and the patient's other appointments; not to the specialty limit or the
  first-visit rules.
- **Out of network costs the self-pay price** (the plan pays nothing).
  Self-pay video visits, paid when booking, are a few per cent less
  (`policy.selfPayVideoDiscountPct`, the seed's).
- **Insurance cannot be changed online** (the help page says so): a new
  account is self-pay. Dependants can be added and removed
  (`add_dependant`, `remove_dependant`: under 18 only).
- **Missed appointments** are history only: nothing in a workspace makes one.
  The rule (`FEE_RULES["no-show"]`) is tested and the seed's history obeys it.
- **Refill requests charge nothing here**: `estimatedCost` is what the
  pharmacy will charge at collection.
- **Declared faults leave a mark.** A slot lost to a fault stays taken and a
  network change stays changed, for everyone, read through
  `services/world.ts`. `PgFaults` is on the site's own pool, as the contract
  says; `CareWorld.happened` asks one fault at a time so a write never needs
  more than one extra connection.
- **`bookedAt` is the scenario's now**, not the wall clock; the ledger's `at`
  is the real order of things.
- **Ids.** Seeded: `apt_0001`.. in the order appointments happen, `rx_0001`,
  `ref_0001`, `rfl_0001`, `ch_seed_001`, `dep_<persona>_<n>` (derived:
  `careDependantId`). New in a workspace: `apt_` carries on from the seed's
  last number, `rfl_` too, `dep_0001`.. for dependants added. Clinicians,
  clinics, pharmacies, plans and help topics are slugs of their names.

## The pages (phase B)

The site on `packages/site-ui`. A page calls the ledgered services the
composition root builds (`registerUi` is handed `catalog`, `patients`,
`appointments`, `prescriptions`, the account read and the payments account);
no rule, no SQL and no charge lives in a page.

```
src/skin.ts                  the skin: palette, Plus Jakarta Sans, its own header (Book a visit) and footer (the emergency line)
public/css/care.css          what makes the kit's blocks read as this clinic, and its own blocks (cv-)
src/ui/routes.ts             registerUi: assets, the chrome's forms, sign-in pages, then the three groups below
src/ui/site.ts               Ui: who is signed in, the page's context, sending a page, sign-in-and-back
src/ui/routes-browse.ts      home, find care, a clinician, the clinics, insurance, pharmacies, help, the 404
src/ui/routes-book.ts        the booking flow: review (the estimate), payment, booked
src/ui/routes-account.ts     appointments (one, moving, cancelling), prescriptions and refills, coverage, family, profile
src/ui/pages/*.ts            the pages as functions of data (no request, no service)
src/ui/parts.ts, week.ts     labels (registries), the find-care bar, a week of free times
src/ui/art.ts                drawn avatars (initials), clinic fronts with their names, the map block, the hero, icons
tools/screens.mjs            the walk in a real browser, scripts on or off, and the pictures in docs/screens/
```

| Path | Kind | Reads, through the ledger |
| --- | --- | --- |
| `/` | home | signed in: the prescriptions (refills due) |
| `/find` | results | nothing (a search) |
| `/clinicians/:id` | provider | the clinician, their slots; the referrals when the clinician needs one |
| `/clinics`, `/clinics/:id` | clinic | the clinic |
| `/book?clinicianId&appointmentType&visitType&slot&patientId&joiningFrom` | review | the estimate: a quote, made when the step is opened |
| `/book/pay?quote=` | payment | nothing (`peekEstimate`, unrecorded) |
| `/appointments/:id`, `/booked`, `/reschedule`, `/cancel` | appointment | the appointment, the clinician; slots on `/reschedule` |
| `/appointments` | account | nothing (a list) |
| `/prescriptions` | prescriptions | the prescriptions |
| `/coverage`, `/family`, `/account`, `/account/payment-methods`, `/login`, `/signup`, `/verify` | account | coverage and referrals; the account on `/account` |
| `/help`, `/help/:id`, `/insurance`, `/pharmacies`, a 404 | help | the topic on `/help/:id` |

- The flow: a clinician's week of free times is one GET form whose buttons
  are its starts; the review step makes the estimate (as
  `estimate_visit_cost` does) and either confirms (`POST /book`, nothing due
  now) or goes to payment (`POST /book/pay`, a saved card or another one).
  A refusal is said on the step it happened on, with the way back that fits
  its code. Moving is a POST of one of the same clinician's free times; a
  late cancellation needs its own tick (`acceptFee`) and names the card.
- What the pages needed that the services lacked, added beside them and
  unrecorded: `catalog.about` (clock, policy, region, appointment types,
  self-pay prices), `appointments.peekEstimate` and `priceGuide` (what each
  appointment type would cost this account, before any slot),
  `patients.people` and `planOf`, `prescriptions.refillCosts`. The search rule
  gained `weekday` and `partOfDay` (the results' day and time filters); the
  tools and REST do not take them, so their inputs and the catalog are
  unchanged.
- A form post by nobody goes to sign in and back to the page the form is on;
  an account's page by nobody goes to sign in and back to it.
- Every page works with scripts off; the kit's scripts add the live filter
  rail, the sort, the auto-submitting pickers and the cookie notice. The
  card fields under "Another card" are not `required`: a browser would
  otherwise refuse the form for a saved card (the kit's `cardFields` marks
  them required, which blocks paying with a saved card in a real browser).
- Pictures: no photographs. Clinicians are drawn avatars from their
  initials; clinics, the map, the hero and the video visit are drawn. Three
  Commons searches were previewed for clinic interiors and exteriors with no
  people; none was fit to use, and nothing was fetched.
- Tests: `pages.test.ts` (each kind of page registers exactly its tools, an
  account's pages are its holder's, sign-in and back, the late fee's tick)
  and `journey.test.ts` (the same errand through the pages and WebMCP leaves
  what REST leaves).
- Screens: `docs/screens/` at 1280 and 390 wide, and `docs/screens/no-js/`.
  `node apps/care/tools/screens.mjs --base <site url> [--no-js]` walks the
  site again (personas read off the rows at seed 4242).

## For phase C (journeys)

- Start from `apps/care/docs/situations.md` and the finders. Each finder
  returns every instance at a seed with the row ids; a template computes its
  answer from the same rules (`careRules`) and never from a running site.
- Roles: `rows.care.personaRoles`; the table and the budget are in
  situations.md. One journey per persona on this site.
- Two journeys in one workspace must not want the same slot. Several
  personas of a city share a regular clinician, so their "first free slot"
  is the same one: `prepaidVideoOptions` hands each persona a slot of their
  own for that reason. A template that picks slots itself should do the
  same (the n-th free slot per journey).
- The verifier's reads meet no declared fault and use none up
  (`CareWorld.strikes`), so a check may read a faulted clinician's slots.
- Keep ordinary journeys clear of the six fault rows (`faultsTouching`); a
  fault can serve one journey per workspace.
- Validators read: `/api/v1/appointments?email=` (fields: `id`,
  `accountEmail`, `patientId`, `patientName`, `clinicianId`, `clinicId`,
  `specialty`, `appointmentType`, `visitType`, `date`, `time`, `minutes`,
  `status`, `cost.{coverage,planId,total,paidAtBooking,dueAtVisit}`,
  `chargeId`, `fee.{kind,amount,chargeId}`, `refunded`, `joiningFrom`),
  `/api/v1/prescriptions?email=` (`refillsLeft`, `refill.allowed`,
  `openRequestId`), `/api/v1/refills?email=` (`prescriptionId`, `pharmacyId`,
  `status`, `estimatedCost`), `/api/v1/dependants?email=`,
  `/api/v1/charges?email=` (the kit's), and the ledger (entities `slots`,
  `clinician`, `clinic`, `plan`, `pharmacy`, `topic`, `coverage`, `dependant`,
  `visit` (the quote), `appointment`, `prescription`, `refill`, and the two
  lists recorded as one read each by account, `prescriptions` and
  `referrals`; actions `read`, `quote`, `create`, `change`, `cancel`, `add`,
  `remove`).
- A refused write is in the ledger with the rule's code: `say-no` journeys
  can require `unchanged` and may also look for the refusal.
- An appointment collection over REST answers every appointment by default
  (`scope=all`); the `list_appointments` tool answers upcoming ones by
  default. `patientId=self` is the account holder's own.

## Phase C: the 25 journeys

`tools/intent-corpus/cuj2/sites/care.mjs` (the module) and `./care/`:
`kit.mjs` (the slot hand-out, the checks of a booking, a move, a refusal),
`find.mjs` (look-up, find-fit, choose, price), `book.mjs` (transact, change,
undo, a saved card), `people.mjs` (account, ask-first, say-no, recover,
converse). One line in `sites/index.mjs`.

- **Slots are handed out** (`careIndex`: `take`, `earliest`, `earliestOn`,
  `pick`), because every journey also runs in one workspace with all the
  others. A journey about a clinician's EARLIEST slot claims it and a floor:
  no other journey books that clinician, held that way, before it. One about
  "the earliest time that day" claims the whole day. A journey that names a
  time never takes a clinician's first two free slots. The choosy templates
  are listed first in `care.mjs` (`FIRST`), so they get what they need.
- **Claims, for the plans across sites.** Every booking journey claims each
  cell it books, `care:cell:<clinicianId>:<date>:<HH:MM>` (`cellClaims`), a
  journey about a clinician's earliest slot `care:earliest:<clinicianId>:<in-person|video>`,
  one about the earliest of a day `care:day:<clinicianId>:<date>`, and the
  fault journey `care:fault:<key>`. A plan that books on care claims its own
  cells the same way, and keeps off a clinician with an `earliest` claim
  (booking before that slot would move it), or the builder gives it another
  persona.
- **"Booked in the run"** is `bookedAt` equal to the scenario's now: the
  seed's appointments were booked days before. A check of an appointment a
  later step moves or cancels says so (`later: "moved" | "cancelled"`) and
  leaves out what that step changes.
- **Say-no** stands on looking at the list where the site says no (the
  account's prescriptions or referrals, recorded since phase C), or on the
  refusal itself, and on no appointment, refill or dependant written.
- **The proof**: `node tools/intent-corpus.mjs --out <scratch dir>` (never
  the committed `compose/specs`: the coordinator regenerates those at
  integration), then `node tools/dev-site.mjs care --port 18220 --specs
  <scratch dir>` and `node tools/intent-integrity.mjs --base
  http://localhost:18220 --scenario cuj-v2 --operator-key <its key> --only
  cuj2-care`. Other builders start and stop stacks on the same machine: run
  the proof right after starting a stack of your own.
- **A recover journey does not require its failure to have been met**, like
  the other sites' (a run that pays with the second card without trying the
  first passes the key; the criteria say what the reply owes). Pass 6 now
  replays a refused attempt with the published calls, so such a check would
  hold there; it was tried before that, failed pass 6, and was taken out.
- **Wrong paths are proven, not only described.** Every near miss a template
  names (`tempting`), and the plain mistake of most others, is a `forbidden`
  run (a state step: pass 3 holds that it fails) or a `wrong` answer (a json
  step: pass 1 holds that its key refuses it): 12 and 8 at seed 4242. A
  forbidden run that books or pays uses a card that works and a start the
  seed leaves free for that type (`workingCard`, `opens`), so it can be made.
  None where the site itself stops the wrong path (an adult added as a
  dependant is refused: `sign-up-with-my-child`), for two plain bookings and
  a cancellation with no near miss (`childs-vaccination`,
  `follow-up-with-my-doctor`, `cancel-my-video-visit`), or where the seed
  gives none (`refill-in-my-network` at 4242: no pharmacy of that city
  outside the network).
- **Pass 7** (one journey through the pages' WebMCP door) walks a care
  journey through the pages' bridge: the module's `pageFor` (phase B) names,
  for every tool, a page whose kind registers it. The whole proof, pass 7
  included, ran green against the pages on 30 November.
- `node tools/intent-corpus.mjs --check` holds `compose/specs/cuj2-*` to the
  modules. A `forbidden` run or a `wrong` answer is the proof's own, read
  from the module, and changes no file there; any other change to a journey
  does, and the coordinator regenerates those files at integration.

## Not done in phase A

- The pages, the skin, screenshots and the WebMCP run of the journey test
  came with phase B (above).
- Nothing in `compose.yaml`, the chart, the image workflow or the README:
  see `../WIRING.md`.
