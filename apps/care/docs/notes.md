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

## For phase B (pages)

- Add routes under `src/ui/`. A page calls the ledgered services the
  composition root already builds (`catalog`, `patients`, `appointments`,
  `prescriptions`): hand them to `registerUi`. No rule, no SQL and no charge
  belongs in a page.
- Page kinds are `PAGE_KINDS` in `src/site.ts`: `home`, `results`,
  `provider`, `clinic`, `review`, `payment`, `appointment`, `prescriptions`,
  `account`, `help`. Tools already name the kinds they are registered on;
  `webmcpBridge(req, tools, kind)` emits the bridge for a page of that kind.
  `tools.test.ts` holds that every kind has a tool of its own.
- What a page renders is already in the rows: `topics` (the help and policy
  pages, written from the policy numbers), clinics' hours and services,
  clinicians' bios, languages, sessions and ages, the plans' copay tables,
  the self-pay prices. The provider view (`ProviderDetail`) joins what a
  profile page shows.
- The estimate is the review page's content (`EstimateView`: items, total,
  due now, due at the visit, terms). `quotes.peek` shows it again on the
  payment step without using it up; the services do not expose a peek yet:
  add `peekEstimate` to `CareAppointments` (unrecorded) when the page needs it.
- Every list a page shows is already paged by the REST shape (`paginate`,
  12 by default).
- The pages must carry the name "Calvenor Health" (`SITE`); a test in
  `packages/scenarios/src/docs.test.ts` holds the app's source to it.
- Photography: clinicians are people, so illustration (the design says so).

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
  `visit` (the quote), `appointment`, `prescription`, `refill`; actions
  `read`, `quote`, `create`, `change`, `cancel`, `add`, `remove`).
- A refused write is in the ledger with the rule's code: `say-no` journeys
  can require `unchanged` and may also look for the refusal.
- An appointment collection over REST answers every appointment by default
  (`scope=all`); the `list_appointments` tool answers upcoming ones by
  default. `patientId=self` is the account holder's own.

## Not done in phase A

- The pages, the skin, screenshots, the WebMCP run of the journey test (the
  bridge is on the placeholder pages; the four-door journey test needs the
  real pages).
- `tools/intent-corpus/cuj2/sites/care.mjs` (phase C).
- Nothing in `compose.yaml`, the chart, the image workflow or the README:
  see `../WIRING.md`.
