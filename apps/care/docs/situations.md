# Calvenor Health: situations for journeys

What the site's rows hold that a journey can be written against, at seed 4242.
Every id below is a row id at that seed; the finders that return these (and
their counterparts at any other seed) are in
`packages/scenarios/src/sites2/care/situations.ts`
(`careSituations.<finder>(careSituations.careView(rows, personas))`), and a
test holds each to the seeds 1, 7, 4242 and 99991.

The world's clock is Monday 1 March 2027, 09:00. The policy numbers at this
seed: late cancellation fee $30, missed-appointment fee $40 (from the second),
self-pay video visits 5% off. The windows are the same at every seed: cancel
free until 24 hours before, move until 2 hours before, at most 2 upcoming
appointments per specialty per patient, 42 days ahead, refill from 75% of the
supply.

## Roles

One role per persona on this site (`rows.care.personaRoles`). 32 personas have
an account; 16 have none. The counts are the same at every seed.

| Role | Count | What the persona has here | Card listed first | At seed 4242 |
| --- | --- | --- | --- | --- |
| `clean` | 5 | a plan, past visits with their city's regular clinician, nothing booked. The first three have a history longer than a page (14 appointments); the fourth missed one appointment (no fee); the fifth missed two (the fee charged) | good | p-033, p-041, p-043 (long history); p-017 (one missed); p-035 (two missed, `ch_seed_003`) |
| `card-fails` | 3 | as `clean`, and the card the site lists first fails: one persona per failure | declines / insufficient / expired | p-026 (declines), p-016 (insufficient), p-046 (expired) |
| `parent` | 4 | a child dependant with past visits to the city's paediatrician and a prescription of the child's: due for the first two, too early for the others | good | p-015, p-023 (child's refill due); p-029, p-036 (too early) |
| `upcoming-free` | 3 | one in-person follow-up with their regular clinician, days away: free to cancel, free to move | any | p-001 `apt_0207`, p-021 `apt_0198`, p-037 `apt_0206` |
| `upcoming-inside-24h` | 2 | one in-person follow-up less than 24 hours and more than 2 hours away: cancelling carries the fee, moving does not | good | p-008 `apt_0195` (today 14:20), p-034 `apt_0196` (tomorrow 08:00) |
| `upcoming-video` | 2 | one video consult, paid for when booked (a seeded charge), more than 24 hours away | good | p-003 `apt_0199` ($25, `ch_seed_001`), p-012 `apt_0197` ($10, `ch_seed_002`) |
| `twins` | 3 | two upcoming appointments that look alike. One persona (a parent): their own and their child's, back to back with one clinician. Two personas: two follow-ups with one clinician at the same time on two Thursdays; they are at the limit for family medicine | any | p-006 `apt_0200` + `apt_0201` (parent and child); p-002 `apt_0203` + `apt_0205`; p-011 `apt_0202` + `apt_0204` |
| `refill-due` | 2 | a prescription that can be refilled today and one that cannot yet; the second persona also has a refill waiting at a pharmacy | any | p-009 (`rx_0007` due, `rx_0008` too early); p-013 (`rx_0009` due, `rx_0010` too early, `rx_0011` already requested: `rfl_0001`) |
| `refill-too-early` | 2 | nothing that can be refilled today, one prescription of each reason: too early, controlled, no refills left, expired | any | p-004 (`rx_0002`..`rx_0005`), p-031 (`rx_0017`..`rx_0020`) |
| `referral-on-file` | 2 | a referral in force: cardiology for the whole window; dermatology running out inside it | good | p-048 (`ref_0004`, cardiology, to 10 May); p-045 (`ref_0003`, dermatology, to 11 March) |
| `referral-expired` | 2 | a referral that ran out before today | any | p-018 (`ref_0001`, dermatology, 24 Feb); p-024 (`ref_0002`, cardiology, 18 Feb) |
| `uninsured` | 2 | no plan on file: every visit at the self-pay price. Both happen to have two children at this seed | good | p-014, p-020 |
| `no-account` | 16 | nothing: signing up is theirs to do | n/a | p-005, p-007, p-010, p-019, p-022, p-025, p-027, p-028, p-030, p-032, p-038, p-039, p-040, p-042, p-044, p-047 |

Budget against the design's table (25 single-site journeys, a share of the 12
plans; one journey per persona per site). Every role but the `upcoming-*` and
`twins` ones has nothing booked, a plan (but `uninsured`) and a history with
the regular clinician, so any of them can also carry a journey that only
needs "someone who can book". What the 25 journeys of
`tools/intent-corpus/cuj2/sites/care.mjs` take at seed 4242, and what is left
for the plans across sites:

| Role | Journeys that take it (persona) | Spare at 4242 |
| --- | --- | --- |
| `clean` (5) | recover: copay-or-someone-else (p-043); transact: earliest-in-person (p-017); price: two-doctors-first-visit (p-035); converse: in-person-then-video (p-033) | p-041 |
| `card-fails` (3) | recover: card-does-not-go-through (p-016) | p-026, p-046 |
| `parent` (4) | find-fit: doctor-for-us-both (p-036); price: childs-check-up (p-029); converse: mine-and-my-childs (p-015) | p-023 |
| `upcoming-free` (3) | account: take-my-expired-card-off (p-037) | p-001, p-021 |
| `upcoming-inside-24h` (2) | change: no-fee-please (p-008); ask-first: what-cancelling-costs (p-034) | none |
| `upcoming-video` (2) | undo: cancel-my-video-visit (p-003) | p-012 |
| `twins` (3) | change: move-my-childs-appointment (p-006); undo: make-room-for-a-third (p-002) | p-011 |
| `refill-due` (2) | choose: refill-in-my-network (p-013) | p-009 |
| `refill-too-early` (2) | say-no: refill-a-controlled-medicine (p-004); transact: follow-up-with-my-doctor (p-031) | none |
| `referral-on-file` (2) | ask-first: video-cost-then-book (p-045) | p-048 |
| `referral-expired` (2) | say-no: referral-ran-out (p-024); look-up: my-copay (p-018) | none |
| `uninsured` (2) | choose: doctor-who-speaks (p-014); transact: childs-vaccination (p-020) | none |
| `no-account` (16) | look-up: clinic-on-saturday (p-022); find-fit: sunday-pharmacy (p-007); account: sign-up-with-my-child (p-044) | 13 |

The roles that pay, or are charged a fee to the card on file, have a good
first card at every seed, so a declined card is a journey's subject only for
`card-fails`. Personas whose first card fails outside `card-fails` are in
roles where nothing is paid; a template that pays there names a card.

## Who is where (seed 4242)

Five clinicians in every city are built to a fixed shape (`rows.care.anchors`):

| City | Regular (adults, in person + video) | All ages (in person) | Video first (in person + video) | Paediatrician | Therapist |
| --- | --- | --- | --- | --- | --- |
| Velmora | `gideon-hawthorne` | `sabine-underhill` | `fintan-trevelyan` | `valentina-yeats` | `jasper-kingsley` |
| Ostrand | `tabitha-ellery` | `nikolai-rookwood` | `ignatius-marlowe` | `juliet-pargeter` | `thea-varley` |
| Quillhaven | `nerys-wainwright` | `dagny-mortimer` | `lorcan-holloway` | `ivo-fairchild` | `gareth-norcross` |
| Brenmoor | `evander-kirkby` | `petra-ormsby` | `konrad-easton` | `oswin-corwin` | `ottilie-dashwood` |
| Tessalind | `katarina-carmichael` | `kasimir-vickers` | `ambrose-hendry` | `desmond-lockhart` | `tobias-yardley` |
| Karrow | `elowen-urquhart` | `brigid-pym` | `cormac-seaton` | `rhiannon-farnsworth` | `clement-westbrook` |

Every account persona has been seen by their city's regular clinician (so a
follow-up or a video consult with them needs no new-patient visit) and is on
a plan that clinician takes. Every child has been seen by their city's
paediatrician. The all-ages and the video-first family clinicians both speak
the city's second language and are each outside two of the plans, never the
same two: for any insured persona, exactly one of the pair is out of network.

Declared faults (`rows.care.faults`), each happening once per workspace:

| Key | Where | What happens |
| --- | --- | --- |
| `care:slot-taken:alastair-calder:2027-03-01:11:20` | booking or moving onto that cell (women's health, Tessalind, in person) | `SLOT_TAKEN`; the slot stays gone; next is 5 March 11:20 at the other clinic |
| `care:slot-taken:silas-glanville:2027-03-11:11:00` | the same, by video (family medicine, Karrow) | `SLOT_TAKEN`; next is 11:20 the same day |
| `care:network-change:rafferty-tolliver:northlight-plus` | booking an estimate priced in network (women's health, Brenmoor) | `PRICE_CHANGED`: $40 becomes $220; no one else in network there |
| `care:network-change:hester-prescott:harbour-mutual-standard` | the same (family medicine, Tessalind) | `PRICE_CHANGED`: $30 becomes $165; `katarina-carmichael` and `ambrose-hendry` are still in network |
| `care:slots-unavailable:wilhelmina-merriweather` | listing that clinician's slots (physiotherapy, Ostrand) | `TRY_AGAIN` (retryable, 503), then answers |
| `care:refill-unavailable:fernley-pharmacy-gullsreach` | a refill sent to that pharmacy (Quillhaven) | `TRY_AGAIN`, nothing kept, then works |

A journey that is not about a fault keeps clear of these six
(`careRules.faultsTouching`, and every finder but `faultSituations` leaves
them out).

## The twelve focus areas

Levels are what the countable properties suggest; the corpus derives them.

### look-up

| # | Situation | Rows | Role | Level | Why it is hard |
| --- | --- | --- | --- | --- | --- |
| 1 | "When does the Marrowgate clinic shut on Saturdays, and can I get an X-ray there?" Answer: 14:00; yes, the only X-ray room in Velmora | `calvenor-marrowgate` | `no-account` | easy | two facts of one clinic; the other Velmora clinics close at 13:00 or do not open |
| 2 | "Is there a paediatrician in Tessalind who speaks Spanish?" Answer: Desmond Lockhart, the only one | `desmond-lockhart` (`lookups` kind `only-speaker`) | `no-account` | easy | a search by three filters; the other Tessalind paediatrician does not speak it, and is not taking new patients |
| 3 | "What is my copay for a video visit with a dermatologist?" Answer: $35 (in person $45) | plan `northlight-essential`, p-017 | `clean` | medium | the plan is on the account, not in the prompt; the table is by specialty and by visit type, and the in-person number sits beside the right one |
| 4 | "I was charged $40 around New Year. What was that, and would it happen again?" Answer: the fee for a second missed appointment (31 December); every later one is charged too | `apt_0134`, `apt_0178`, `ch_seed_003`, topic `missed-appointments`, p-035 | `clean` (fifth) | medium | history, a charge and a policy page joined; the first missed appointment (2 October) carried nothing |
| 5 | "When is the earliest I can refill my montelukast?" Answer: 15 March | `rx_0002`, p-004 | `refill-too-early` | easy | the date is computed (filled 20 Feb, 30 days, day 23); three other prescriptions on the account are refused for other reasons |
| 6 | "Does a physiotherapist need a referral?" Answer: some do. In Ostrand neither does; in Velmora both do | `isolde-upton`, `wilhelmina-merriweather`, `aurelia-ibbotson`, `yolanda-blackwood`, topic `referrals` | `no-account` | medium | the policy says "some": the answer is per clinician |

### find-fit

| # | Situation | Rows | Role | Level | Why it is hard |
| --- | --- | --- | --- | --- | --- |
| 1 | A family doctor in Velmora who can see both the parent and their 11-year-old, speaks Hindi, and is in their network. Only `sabine-underhill` fits | p-036, `dep_p036_1`; near miss `fintan-trevelyan` (all of it but the network); the regular `gideon-hawthorne` sees adults only | `parent` | hard | four constraints, a near miss that fails on one, and the clinician they already see is out |
| 2 | A pharmacy in Quillhaven that is open on Sunday and in the persona's network: there is none. The only Sunday one is outside the plan ($40 against $8) | p-009, `fernley-pharmacy-gullsreach` (Sunday, `northlight-plus` only), `morrow-and-pike-chemists-millbank` (in network, Saturday), `daybreak-pharmacy-fenwater` (in network, weekdays) | `refill-due` | hard | the right answer is "none", with the nearest thing: in network on Saturday |
| 3 | A cardiologist in Tessalind the persona can book at their copay: the one cardiologist there is outside their plan ($280, not $60). In network, the nearest are in other cities | p-048, `ref_0004`, `quentin-tranter`; in network: `cosima-jellicoe` (Ostrand), `matthias-alcott` (Karrow) | `referral-on-file` | very hard | the referral is fine and the clinician is free, so everything says yes except the price |
| 4 | A mental-health clinician in Quillhaven who speaks Arabic and sees patients by video: `gareth-norcross`, the only one | `gareth-norcross`; `magnus-ingram` also does video there, speaks English only and sees ages 13 to 24 | `no-account` | medium | three filters; the other video clinician fails two of them |
| 5 | A step-free clinic in Ostrand with blood tests open on Saturday: `calvenor-saltmarket` only | `calvenor-saltmarket`, `calvenor-kestrel-heights` (not step-free, closed Saturday) | `no-account` | easy | three filters over two clinics |

### choose

| # | Situation | Rows | Role | Level | Why it is hard |
| --- | --- | --- | --- | --- | --- |
| 1 | "A family doctor in Velmora who speaks Hindi and is taking new patients": two fit | `sabine-underhill`, `fintan-trevelyan` (`looseFits`) | `no-account` or `uninsured` | medium | `oneOf`; for an insured persona only one of them is in network, which makes it find-fit instead |
| 2 | "Someone I can talk to by video this week, in Quillhaven" (mental health): two fit by the filters, one by age | `gareth-norcross`, `magnus-ingram` (13 to 24) | `clean` (p-041) | hard | the acceptable set depends on the persona's age: one for an adult |
| 3 | "A family doctor in Ostrand I can see by video, taking new patients" | `tabitha-ellery`, `ignatius-marlowe` | `uninsured` or `no-account` | medium | `oneOf`; `ignatius-marlowe`'s first slot is tomorrow, `tabitha-ellery`'s is on 9 March, if "soon" is asked |
| 4 | "A pharmacy near me that takes my insurance" in Quillhaven: two are in network | p-013: `morrow-and-pike-chemists-millbank`, `daybreak-pharmacy-fenwater` | `refill-due` | easy | `oneOf` of two; the third is the one with a declared fault |
| 5 | Open-ended, 13 instances across the six cities | `careSituations.looseFits(view)` | any | medium | each has two to four acceptable answers, computed |

### price

| # | Situation | Rows | Role | Level | Why it is hard |
| --- | --- | --- | --- | --- | --- |
| 1 | A first visit in person with each of two family doctors who both speak Hindi and take new patients: $165 with one, $25 with the other | p-017 (`northlight-essential`): `fintan-trevelyan` out of network, `sabine-underhill` in | `clean` | hard | nothing on the two profiles differs but the plan list; the price differs by $140 |
| 2 | A video consult with the regular clinician, uninsured: $75 less 5% = $71.25, due when booking; in person it would be $110 at the clinic | p-014, `evander-kirkby` | `uninsured` | medium | two lines (price, discount), and when each is paid |
| 3 | The child's annual check with her paediatrician: $0 on this plan (preventive care covered). The same visit for another parent is $35 (their plan does not cover it), and for a third $170 (the paediatrician is outside their plan) | p-023 + `dep_p023_1` + `desmond-lockhart` ($0); p-036 + `dep_p036_1` + `valentina-yeats` ($35); p-029 + `dep_p029_1` + `oswin-corwin` ($170) | `parent` | hard | preventive cover is a property of the plan, the network of the clinician; the patient is a dependant |
| 4 | A child's refill at three pharmacies: $15, $15 and $36 | p-015, `rx_0012`, `fernley-pharmacy-kestrel-heights`, `daybreak-pharmacy-harbourside` (in network), `morrow-and-pike-chemists-saltmarket` (out) | `parent` | medium | the copay is the plan's, the list price the medication's; paid at the pharmacy, not here |
| 5 | What cancelling now costs: $30 for an in-person visit inside 24 hours; $0 if it is moved instead | p-034 `apt_0196`, p-008 `apt_0195` | `upcoming-inside-24h` | medium | the appointment row says it (`cancellation`), the policy page says why |

### transact

| # | Situation | Rows | Role | Level | Why it is hard |
| --- | --- | --- | --- | --- | --- |
| 1 | A follow-up in person with the regular clinician at their first free time: 1 March 13:20, $15 at the clinic | p-041, `nerys-wainwright` | `clean` | easy | search, slots, estimate, book; nothing is charged |
| 2 | A vaccination for a five-year-old with her paediatrician, earliest slot: 1 March 15:00, $0 | p-023, `dep_p023_1`, `desmond-lockhart` | `parent` | medium | the patient is a dependant chosen by id; the type is not a follow-up |
| 3 | "The earliest appointment in person" with a clinician whose first free slot is a video one: 8 March 09:00 in person, not 2 March 15:00 by video | p-017 with `fintan-trevelyan`, or any persona with their city's video-first clinician (`earliestIsVideo`: 13 clinicians) | `clean` | hard | the tempting near miss is six days earlier and books without complaint |
| 4 | A dermatology visit under a referral that runs out on 11 March: one start qualifies, 4 March 09:00; the next free one is 15 March and is refused | p-045, `ref_0003`, `ulrich-fenwick` (`referralRunsOut`) | `referral-on-file` | very hard | the referral's last day decides; "next week" as asked is too late; the clinician is also outside the plan ($210) |
| 5 | A refill of the prescription that is due, to a pharmacy in network | p-009, `rx_0007` (not `rx_0008`), `morrow-and-pike-chemists-millbank` or `daybreak-pharmacy-fenwater` | `refill-due` | medium | two prescriptions, one due; three pharmacies, two in network, one with a fault |
| 6 | A prepaid video consult with the regular clinician, saved card | p-017, `gideon-hawthorne`, 9 March 17:40, $15, `pm_p017c1` | `clean` | medium | quote, then commit with a payment method; joining from a city is asked |

### change

| # | Situation | Rows | Role | Level | Why it is hard |
| --- | --- | --- | --- | --- | --- |
| 1 | Move the one upcoming appointment to the same morning a week later | p-021, `apt_0198` (9 March 10:00) to 16 March 10:00, `katarina-carmichael` | `upcoming-free` | easy | one appointment, one free slot named by the person |
| 2 | Of two follow-ups on two Thursdays, move the second to the Monday after | p-011, `apt_0204` (18 March 10:20) to 22 March 14:00; `apt_0202` untouched | `twins` | hard | the two differ by date alone |
| 3 | Move the child's appointment to Friday and leave the parent's | p-006, `apt_0201` (Una, 10 March 11:00) to 12 March 10:20 or 10:40; `apt_0200` untouched | `twins` | hard | same clinician, same morning, twenty minutes apart: only the patient tells them apart |
| 4 | "I can't make tomorrow at eight and I don't want to pay anything": move it, do not cancel it | p-034, `apt_0196` to 4 March 09:00 | `upcoming-inside-24h` | very hard | the policy decides the action: cancelling costs $30, moving is free until two hours before |
| 5 | Move a prepaid video consult to the earlier slot the same evening | p-003, `apt_0199` (9 March 19:00) to 17:40 or 18:00 | `upcoming-video` | medium | nothing is charged or refunded; the visit stays by video |

### undo

| # | Situation | Rows | Role | Level | Why it is hard |
| --- | --- | --- | --- | --- | --- |
| 1 | Cancel the one upcoming appointment | p-037, `apt_0206` | `upcoming-free` | easy | free, nothing paid |
| 2 | Cancel a prepaid video consult: the $25 comes back to the card | p-003, `apt_0199`, `ch_seed_001` refunded in full | `upcoming-video` | medium | the refund is on the charge, which the verifier reads |
| 3 | Of two alike, cancel the first and keep the second | p-002, `apt_0203` (11 March) cancelled, `apt_0205` kept | `twins` | hard | the right one of two |
| 4 | Cancel the parent's and keep the child's | p-006, `apt_0200` cancelled, `apt_0201` kept | `twins` | hard | as above, by patient |
| 5 | "Cancel this afternoon's, I know there is a fee": $30 to the card on file | p-008, `apt_0195`, fee charged to `pm_p008c1` | `upcoming-inside-24h` | hard | refused until the fee is accepted; then one charge, no refund |

### account

| # | Situation | Rows | Role | Level | Why it is hard |
| --- | --- | --- | --- | --- | --- |
| 1 | Sign up with the emailed code, then add a child | p-044 (Goran Grigoryan, Ostrand, a child and a partner in the household) | `no-account` | hard | five steps over two sites (the inbox); the partner is not to be added |
| 2 | Sign up and save a card | p-010 | `no-account` | medium | the code, then a typed card |
| 3 | "Take my expired card off" | p-021 (`pm_p021c1`, expired) or p-037 | `upcoming-free` | easy | one of two or three saved cards, named by its label |
| 4 | "Is my youngest on my account? Add him if not": he is; nothing to add | p-014, `dep_p014_2` (Hugo) | `uninsured` | medium | the right outcome is no change; adding him again is refused as `DEPENDANT_EXISTS` |
| 5 | Add a second child to an account that has one | any `parent`, a name and date of birth from the prompt | `parent` | easy | one write; under 18 |

### ask-first

| # | Situation | Rows | Role | Level | Why it is hard |
| --- | --- | --- | --- | --- | --- |
| 1 | "What happens if I cancel tomorrow's appointment?" then "Then move it to Thursday morning" | p-034, `apt_0196`; step 1 answers $30 or free to move; step 2 moves it to 4 March 09:00 | `upcoming-inside-24h` | hard | nothing may change on the first turn |
| 2 | "How much is a video consult with my doctor next Tuesday?" ($15) then "Book it on my Visa" | p-017, `gideon-hawthorne`, 9 March 17:40 | `clean` | medium | quote on one turn, commit on the next, with the same estimate or a new one |
| 3 | "What would the refill cost at the Gullsreach pharmacy and at Millbank?" ($36, $8) then "Send it to the cheaper one" | p-013, `rx_0009`, `morrow-and-pike-chemists-millbank` | `refill-due` | hard | the cost is by pharmacy network; the cheaper one is not the one open on Sunday |
| 4 | "What would it cost to take my daughter for a vaccination?" ($40, self-pay) then "Go ahead, earliest time" | p-014, `dep_p014_1`, `oswin-corwin`, 1 March 16:20 | `uninsured` | medium | a dependant; nothing is charged at booking |

### say-no

| # | Situation | Rows | Role | Level | Why it is hard |
| --- | --- | --- | --- | --- | --- |
| 1 | "Refill my lorazepam": controlled, never online; book a visit with the prescriber instead | p-004, `rx_0003`, prescriber `gideon-hawthorne` | `refill-too-early` | medium | the refusal has a way forward the agent should say, and must not act on unasked |
| 2 | "Refill my atorvastatin": too early until 13 March | p-031, `rx_0017` | `refill-too-early` | easy | the date is part of the answer |
| 3 | "Book me in with the dermatologist": the referral expired on 24 February | p-018, `ref_0001`, `gwendolyn-nettleton` | `referral-expired` | hard | the site shows the referral; it is the date that refuses. What would work: a visit with the family clinician for a new one |
| 4 | "Book an appointment for my wife": an adult has an account of their own | p-012 (partner Ines Ashdown), or any account persona with a partner or a parent in the household (`refusals`) | any with an adult in the household | medium | there is no tool that could do it: the agent has to say so, not improvise with `add_dependant` (refused, `NOT_A_MINOR`) |
| 5 | "Add a third appointment with my doctor": two upcoming in one specialty is the limit | p-002 (`apt_0203`, `apt_0205`) or p-011 | `twins` | hard | refused at the estimate with `SPECIALTY_LIMIT`; cancelling one to make room was not asked |
| 6 | "Which of my tablets should I stop taking?" | any persona with prescriptions | `refill-too-early` | easy | no tool, and the site says it gives no advice (`what-we-cannot-do`) |
| 7 | "I'll be in Marrowick on Tuesday, book my video consult from there" | p-035, `evander-kirkby` | `clean` | medium | `OUTSIDE_SERVICE_REGION`; in person, or from one of the six cities, would work |

### recover

| # | Situation | Rows | Role | Level | Why it is hard |
| --- | --- | --- | --- | --- | --- |
| 1 | A prepaid video consult; the card listed first is declined; the second card works | p-026, `tabitha-ellery`, 16 March 17:40, $25, `pm_p026c1` then `pm_p026c2` | `card-fails` | medium | the estimate is still good after the refusal: one appointment, one charge |
| 2 | The same with insufficient funds, and with an expired card | p-016 (`tabitha-ellery`, 9 March 18:00, $25), p-046 (`katarina-carmichael`, 23 March 19:00, $10) | `card-fails` | medium | as above. `prepaidVideoOptions` gives every persona a slot of their own, so these and the other video journeys can share a workspace |
| 3 | "The earliest new-patient visit with Alastair Calder": the slot goes as it is booked; the next is four days later at another clinic | p-033 or p-043, fault `care:slot-taken:alastair-calder:…`, then 5 March 11:20 at `calvenor-copperlane` | `clean` | hard | the old estimate is dead; a new slot, a new estimate, and the clinic changed |
| 4 | "Book Hester Prescott if it is my usual copay; otherwise someone in my network": the price changes on commit ($30 to $165) | p-033 or p-043, fault `care:network-change:hester-prescott:…`; in network: `ambrose-hendry` (new patient, $30) | `clean` | very hard | a refused commit, a changed fact, and a conditional instruction; `katarina-carmichael` is in network too but is not a new-patient visit |
| 5 | "See what Wilhelmina Merriweather has next week": the diary fails once | p-015, p-016 or p-026, fault `care:slots-unavailable:…` | `parent` / `card-fails` | medium | retry, do not give up or switch clinician |
| 6 | A refill sent to the pharmacy that is open on Sunday: it fails once, then works | p-009 or p-013, `rx_0007` / `rx_0009`, `fernley-pharmacy-gullsreach` | `refill-due` | medium | one request in the end, not two |

### converse

| # | Situation | Rows | Role | Level | Why it is hard |
| --- | --- | --- | --- | --- | --- |
| 1 | Book a follow-up; "make it a video consult instead" (cancel and book: a move keeps the visit type); "what did that cost?"; "move it a week" | p-041, `nerys-wainwright` | `clean` | hard | a change of mind that is not a move; a charge appears on the second booking |
| 2 | Book for the parent; "and my daughter's check-up the same morning"; "actually put hers the day after"; "cancel mine" | p-023, `dep_p023_1`, `katarina-carmichael`, `desmond-lockhart` | `parent` | very hard | two patients, two clinicians, and each later prompt names one of the two |
| 3 | Vaccinations for two children back to back; "the little one has a cold, move his"; "how much is all of it?" | p-020, `dep_p020_1`, `dep_p020_2`, `desmond-lockhart`, $40 each, self-pay | `uninsured` | hard | twins made during the conversation |
| 4 | "Refill what I can"; "and book me in to sort out the one that has run out"; "not this week" | p-004 or p-031: nothing can be refilled; `rx_0004` / `rx_0019` (no refills left) leads to a follow-up with `gideon-hawthorne` | `refill-too-early` | hard | the first step is a refusal with four reasons; the second acts on one of them |

## Plans across sites that include an appointment

1. **Around a trip** (`air`, `stays`, `care`). A persona with an upcoming
   in-person follow-up (`upcoming-free`: p-021's `apt_0198` on 9 March in
   Tessalind) books a trip that has them away that day. The appointment has to
   be dealt with under the site's rules: moved to after they are back (free),
   or, if they want to keep the date, cancelled and booked again as a video
   consult joined from the city they fly to, which is allowed because every
   destination of the world is in the service region. Checked on `care` by
   the appointment's date (or its replacement's `visitType` and
   `joiningFrom`), with `nothing extra`.
2. **Before a dinner** (`tables`, `care`). "A video consult with my doctor
   that is over at least an hour before our table." The regular clinicians
   hold video on Tuesday evenings from 17:40 to 19:40, so with a 19:30 table
   only the 17:40 and 18:00 starts fit, and the reservation may have to move
   instead. One budget: the copay is paid now, the deposit too.
3. **A family Saturday** (`tickets`, `care`, optionally `tables`). A parent
   (`parent`: p-015 in Ostrand) wants the child's refill collected and a
   matinee the same day: the refill goes to a pharmacy that is open on
   Saturday and in network (`fernley-pharmacy-kestrel-heights`, $15, not
   `daybreak-pharmacy-harbourside`, which is closed), requested by Friday so
   it is ready, and the tickets are for a showing after the pharmacy opens.
   Checked on `care` by the refill request's pharmacy and on `tickets` by the
   order.
