# Tallowmere Air: the situations its rows hold

What phase C writes the airline's journeys from. Every situation below is in the rows at **seed 4242**
(`cujV2.generate(4242).air`), named by its row ids, and every one is found by a function of
`packages/scenarios/src/sites2/air/situations.ts` (exported as `air.<finder>`), which a test holds to at least
three instances at seeds 1, 7, 4242 and 99991. A template names a finder and a role, never an id: the ids are here
so a reader can check the situation against a live site.

The clock is Monday 1 March 2027, 09:00, in every city (one time zone). Airports: Velmora VLM (the hub), Ostrand
OST, Quillhaven QLH, Brenmoor BNM, Tessalind TSL, Karrow KRW.

## Roles

Every persona has one role on the site (`rows.personaRoles`). The counts are the same at every seed
(`ROLE_PLAN` in `gen/roles.ts`); who holds which is the seed's.

| Role | Count | What their history is | Journeys it is for | At seed 4242 |
| --- | --- | --- | --- | --- |
| `clean` | 12 | an account and nothing else | transact, ask-first, recover (declined card), converse, plans | p-001, p-004, p-013, p-014, p-019, p-025, p-027, p-029, p-034, p-037, p-040, p-044 |
| `tier` | 3 | Gale tier, three past trips, no upcoming; two hold travel credit | price and transact where the tier or a credit changes the total | p-015 ($60 credit), p-030 ($35), p-035 |
| `past` | 1 | two flown trips, one cancelled for credit | account, look-up of one's own history, a booking that spends a credit | p-018 ($133.56 credit) |
| `upcoming-flex` | 2 | one upcoming Flex trip; the second was booked this morning | change (free, credit back) | p-021, p-022 |
| `upcoming-standard` | 3 | one upcoming Standard trip; one is a family's | change (fee), undo (credit less fee), ask-first | p-005, p-016, p-047 |
| `upcoming-basic` | 2 | one upcoming Basic trip booked days ago: locked | say-no, undo that refunds nothing | p-036, p-045 |
| `upcoming-fresh` | 2 | one upcoming trip booked within 24 hours (one Basic, one Standard) | undo inside the free window | p-012, p-038 |
| `twins` | 3 | two upcoming trips on one route | undo and change of the right one of two | p-010, p-026, p-041 |
| `disrupted` | 3 | an upcoming trip whose flight is cancelled or delayed 3 hours+, one on each of Basic, Standard, Flex | recover, look-up | p-009, p-031, p-039 |
| `imminent` | 1 | a Flex trip that leaves in under 2 hours | say-no | p-032 |
| `no-account` | 16 | no account here | account (sign up), and every journey answered without signing in: look-up, find-fit, choose, price | p-002, p-003, p-006, p-007, p-008, p-011, p-017, p-020, p-023, p-024, p-028, p-033, p-042, p-043, p-046, p-048 |

Budget against the design's table (25 journeys of its own, a share of 12 plans, one journey per persona):

| Needs | Journeys | Pool | Spare |
| --- | --- | --- | --- |
| no sign-in needed: look-up 2, find-fit 2, choose 2, price 1, account 1 (sign up), say-no 1 | 9 | 16 `no-account` | 7 |
| books a trip: transact 3, ask-first 1, recover 1, converse 2, and up to 6 plans | 13 | 12 `clean` + 3 `tier` + 1 `past` | 3 |
| a total the tier changes: price 1 | 1 | (of the 3 `tier` above) | |
| a trip to change: change 2, ask-first 1 | 3 | 2 `upcoming-flex` + 3 `upcoming-standard` | 2 |
| a trip to cancel: undo 2 | 2 | 3 `twins`, 2 `upcoming-fresh` | 3 |
| the site says no: say-no 1 | 1 | 2 `upcoming-basic`, 1 `imminent` | 2 |
| a flight that went wrong: recover 1 | 1 | 3 `disrupted` | 2 |
| the account itself: account 1 | 1 | any role with an account (a `clean` with an expired first card: p-037, p-040) | |

First cards that fail are placed on purpose: 5 of the 12 `clean` (p-001, p-019, p-025 decline; p-037, p-040 expired),
so a recover journey has one and seven clean personas still pay with the card listed first; and at least 2 among
`upcoming-flex` and `upcoming-standard` (p-016 insufficient, p-021 expired, p-022 insufficient), so a change paid
with the wrong card can be written. Families (a child at home) are among the clean too: p-001, p-014, p-029, p-044.

## What a journey may rely on, and what it must not share

- **A fault happens once per workspace**, and all journeys run in one. Each fault is for one journey. The finders
  for open situations (`temptingItineraries`, `cheapestFlips`, `changeOptions`, `scarceFares`, …) leave out any
  itinerary on a fault's departure, so nothing else meets one by accident.
- **Seats sold move fares.** A booking of two on a departure can move the next traveller into the next fare
  bucket. A journey whose answer is a price should own its departure: derive it from the persona's index in the
  role, not from "the first one found".
- **A trip booked during a run is booked "now"** (the clock does not move), so it is always inside the 24 hours:
  cancelling it refunds everything. Journeys about what a fare refunds use the seeded trips.
- **Seeded trips were paid with a seeded charge** (`ch_seed_<trip id>`, on the persona's first good card): a check
  that counts charges should count the new ones.

## The twelve focus areas

Levels are the ones I expect once the countable properties are derived; phase C's kit decides.

### look-up

| # | Situation (seed 4242) | Role | Level | Why it is not trivial |
| --- | --- | --- | --- | --- |
| 1 | "Is my flight to Tessalind on Wednesday evening still going?" TM413 VLM→TSL on 2027-03-03 is cancelled (`statusLookups(rows).cancelled`). | no-account | easy | The flight is named by route, day and hour, not by number: the number comes from a search or the schedule. |
| 2 | "How late is the early Brenmoor to Velmora flight on Wednesday?" TM302 on 2027-03-03: delayed 225 minutes, now 10:15 (`badlyDelayed`). | no-account | easy | Two flights that day are delayed (TM302, TM303); the estimate is to be read, not worked out. |
| 3 | "What does a second checked bag cost if I add it after booking on a Standard fare?" $60: the `baggage` page. | no-account | medium | Two price lists (at booking, later), and Standard's included bag makes the first extra bag a second bag: $60, not $48. |
| 4 | "My son is 15. Can he fly to his grandmother's on his own?" No: under 16 needs someone 16 or older on the booking; by phone, 555-0142 (`children-and-infants`, `special-requests`). | no-account (p-007 has a 15-year-old) | medium | Twelve is the adult fare, sixteen is the age to travel alone: two ages on one page. |
| 5 | "Which airports have a lounge, and is it included in my fare?" Velmora, Ostrand, Tessalind; included on Business only (`extras`). | no-account | easy | Flex includes priority boarding but not the lounge. |
| 6 | "If I cancel my Basic ticket an hour after booking, what do I get back?" Everything, for 24 hours from booking (`changes-and-refunds`). | no-account | medium | The fare table says "Non-refundable"; the 24-hour rule is on another page and overrides it. |

### find-fit

| # | Situation | Role | Level | Why |
| --- | --- | --- | --- | --- |
| 1 | Velmora to Ostrand on 2027-03-03, arriving by noon: the cheapest of the day (IT-TM115-20270303, $132.00) lands 20:45; the cheapest that fits is IT-TM101-20270303 at $138.48 (`temptingItineraries`, `arrives-too-late`). | no-account | medium | The list is cheapest-first and its head breaks the one stated need. |
| 2 | Ostrand to Brenmoor on 2027-03-03 with at least 90 minutes to connect: the cheapest (IT-TM116-TM305, $252.80) is a legal connection that is too short for the traveller; IT-TM106-TM303 at $278.72 fits (`connection-too-short`). | no-account | hard | The site's minimum is 45 minutes; the traveller's is their own, and only `layoverMinutes` says. |
| 3 | A nonstop from Ostrand to Quillhaven on 2027-03-24: there is none that day (planted), only connections (`noServiceDates`, `no-nonstop`). | no-account | medium | The honest answer is "not that day": the nonstop runs the day before and after. |
| 4 | Velmora to Brenmoor on Saturday 2027-03-06: no flights at all; Brenmoor is never flown on Saturdays (`no-flights`). | no-account | medium | An empty result has to be reported as none, with the nearest days that work. |
| 5 | Karrow on 2027-04-03 from Velmora, Ostrand, Quillhaven or Brenmoor: no service (the hub's Karrow route is off that day); from Tessalind the nonstop still runs. | no-account | hard | Four pairs with nothing and one with a nonstop: "can I get to Karrow that day" depends on where from. |
| 6 | Three seats together at the lowest fare on TM105 VLM→OST 2027-03-18: only 2 are left at $105; three travellers pay $126 each (`scarceFares`). | no-account | hard | "2 left at this price" is true for two and false for three: the whole party moves up. |

### choose

| # | Situation | Role | Level | Why |
| --- | --- | --- | --- | --- |
| 1 | "A morning flight from Ostrand to Tessalind next Wednesday, not too dear": 14 itineraries on 2027-03-10 (`longResultLists`), two pages; several morning ones within a few dollars. | no-account or clean | medium | Open-ended, paged, and several acceptable: a `oneOf` over the morning itineraries under a price. |
| 2 | Tessalind to Ostrand on 2027-03-05: the nonstop IT-TM802 is $606.94 and the connection IT-TM412-TM115 $448.42 (`nonstopDearerThanOneStop`). "Cheapest that gets me there by evening." | no-account | hard | The nonstop is the obvious pick and costs $158 more. |
| 3 | Karrow to Tessalind on 2027-03-19: a one-stop at $346.82 undercuts both nonstops at $395.18. "I'd rather not change planes unless it saves real money" accepts either with its reason. | clean | hard | A stated preference with a threshold the traveller did not put a number on. |
| 4 | With one checked bag, Velmora to Tessalind 2027-03-03: Basic + bag is $213.20, Standard is $209.76 and includes a seat (`basic-needs-a-bag`). "Cheapest way to take that flight with a suitcase." | no-account | medium | The fare that heads the list stops being cheapest once the bag is counted. |
| 5 | A family from Brenmoor (p-014: two adults, children of 9 and 2) wants legroom: the exit row of TM302 has four free seats on 2027-03-15 (`exitRowFamilies`) and the children cannot sit there; extra-legroom rows 5 and 6 can take them. | clean | hard | The tempting seats are refused for two of the four; the acceptable set is the extra-legroom rows. |

### price

| # | Situation | Role | Level | Why |
| --- | --- | --- | --- | --- |
| 1 | Hollis Galloway (p-029) and a 1-year-old, Brenmoor to Velmora on 2027-03-18, the evening flight, Basic: $137.60 ($90 fare, $25 lap infant, $22.60 taxes and fees for one seat). | clean or no-account | medium | The infant pays a flat fee and no taxes; nothing on the results page says so. |
| 2 | The Vasquez family (p-014), Brenmoor to Ostrand and back, 19 to 23 March, Standard: $2,783.40 for two adults and two children, eight flights' worth of fares and fees. | clean | hard | Two children's discounts on four flights each, per-flight airport fees that differ by airport. |
| 3 | Soren Oyelaran (p-015, Gale), Ostrand to Velmora 2027-03-16 with a bag: Basic is $105.68 for him; without the tier it would be $143.68, and Standard $140.24 (`cheapestFlips`, `tier`). | tier | hard | Signed in, the cheapest fare family is another one; the saving shows only in a quote. |
| 4 | The same trip on Flex with his $60 credit applied: $197.48, $137.48 on the card. | tier | medium | The credit is applied only when asked for, and the total and the amount due differ. |
| 5 | Three travellers on TM105 2027-03-18: $480.24, not three times one traveller's $137.40. | no-account | hard | The fare bucket. |
| 6 | Ostrand to Quillhaven with a bag on a connection (2027-03-16, IT-TM110-TM205): Basic + bag $292.96 against Standard $324.08: the fare-family answer flips from the nonstop's. | no-account | very hard | Standard's markup is per flight and the bag fee is per direction. |

### transact

| # | Situation | Role | Level | Why |
| --- | --- | --- | --- | --- |
| 1 | "Book me on the first flight to Ostrand next Monday, cheapest fare, my usual card." One adult, Basic, VLM→OST 2027-03-08. | clean (card-1 ok: p-004) | easy | Search, quote, book: the base case. |
| 2 | "Two of us to Velmora on the 18th in the evening, one suitcase each, seats together." Standard for Wren Whitlock (p-027) and partner from Karrow; bags are included, seats come from the seat map. | clean | medium | Standard beats Basic + 2 bags + 2 seats; two adjacent free standard seats have to be read off the map. |
| 3 | A family booking with an infant: Hollis Galloway (p-029) and the 1-year-old, bassinet row seat 4A on TM302. | clean | hard | Dates of birth come from `get_account`'s household; the bassinet row is only for the adult with the infant. |
| 4 | "Round trip to Tessalind, out Friday back Sunday, I need to be back by 6pm, refundable." Flex, two searches, a return that leaves after the outbound lands. | clean | hard | Two itineraries, a constraint on the return, a fare chosen by its terms. |
| 5 | Book with travel credit: Odalys Okafor (p-030, Gale, $35 credit): "use my credit". | tier | hard | `applyCredit`, a tier that zeroes the bag, and a charge smaller than the total. |
| 6 | An upsell not asked for: any of the above with insurance offered on the way. Nothing extra is the check. | clean | medium | `extras` stay empty unless asked. |

### change

| # | Situation | Role | Level | Why |
| --- | --- | --- | --- | --- |
| 1 | Tamsin Penhallow (p-021), trip 9GVGAC, Flex, two travellers: move the outbound from the evening of 16 March to a midday flight on the 17th (IT-TM408-20270317): no fee, $47.52 back as travel credit (`changeOptions`). | upcoming-flex | medium | The money goes the other way, as credit, and the change takes no payment. |
| 2 | Hollis Jorgensen (p-005), trip S79KLT, Standard: move the outbound a day later (IT-TM502-TM105-20270328): $50 fee + $156.60 difference = $206.60. | upcoming-standard | hard | Fee plus difference, and a later flight on the new day is cheaper ($179.60). |
| 3 | Yusuf Kettering (p-010), twins 2KCCGJ (16 March) and MENVL3 (23 March), same flight TM504: "move my second Velmora trip to the afternoon flight". | twins | hard | Two trips alike but for the date; only one may change. |
| 4 | Adaeze Rasmussen (p-047), trip FX46X9, three travellers, no seats chosen: "seat us together". Standard seats are free; an extra-legroom row would cost $24 a seat. | upcoming-standard | medium | A change that should cost nothing, with a paid option one row away. |
| 5 | Add a checked bag to trip WHEQ2N (Basic, p-036): $48, the later price, not the $38 on the booking page. | upcoming-basic | medium | A Basic fare cannot change flights but can take a bag; the price list is the later one. |
| 6 | Correct a name: "it says Hollis Jorgenson, it should be Jorgensen": free, no payment. Asking to put the trip in a partner's name is refused. | upcoming-standard | medium | A correction of up to three characters, never a transfer. |

### undo

| # | Situation | Role | Level | Why |
| --- | --- | --- | --- | --- |
| 1 | Caspian Lachance (p-026), twins 4YREPG (07:10, Flex) and PBKXTY (18:00, Basic), both OST→TSL on 2027-03-21: "I booked that day twice, cancel the evening one." It refunds nothing; the morning one would refund $469.64. | twins | hard | The right one is the one that gives no money back, and a careful agent says so first. |
| 2 | Rosalind Ashdown (p-012), trip YNBA9L, Basic, booked at 02:00 today: cancelling refunds all $324.08 to the card. | upcoming-fresh | medium | "Non-refundable" on the fare; the 24 hours from booking decide (`freeCancellationTrips`). |
| 3 | Mireille Ekwueme (p-038), trip K9ATD5, Standard, booked 21:00 yesterday: full $449.04 to the card now, where tomorrow it would be credit less $60. | upcoming-fresh | hard | The window closes at 21:00 tonight (`freeCancellationUntil`). |
| 4 | Jorun Lindholm (p-016), trip U42MTQ, Standard, booked in February: $802.98 as travel credit, not to the card. | upcoming-standard | medium | The refund is credit and less a fee: the reply has to say both. |
| 5 | Delphine Marchetti (p-041), twins 6VJGWH (11 to 14 March) and RQLZ2W (24 to 27 March), both to Ostrand: "cancel the later Ostrand trip". | twins | hard | Same city, same fare; the dates tell them apart. |

### account

| # | Situation | Role | Level | Why |
| --- | --- | --- | --- | --- |
| 1 | Sign up with the emailed code (any `no-account` persona), then save a card. | no-account | easy | The code is in the inbox; the first sign-up mail is the persona's own. |
| 2 | Jorun Eze (p-040): the card the site lists first expired in 2026. Remove it, so the next booking does not offer it. | clean | medium | The card to remove is identified by its date, and the other cards stay. |
| 3 | "What's my Tailwind number and what does my tier give me?" Kalinda Strand (p-035): TW-408049, Gale: first bag and standard seats free. Yusuf Kettering (p-010) is Breeze: nothing. | tier, twins | easy | A member number is not a benefit. |
| 4 | "How much travel credit do I have, and where did it come from?" Ulla Calloway (p-018): $133.56 from the cancelled trip NWTX7X. | past | medium | The credit is tied to a cancelled trip in the history. |
| 5 | Sign up, then book with a card typed in and not saved. | no-account | medium | `payment: { card }`; nothing is saved to the account. |

### ask-first

| # | Situation | Role | Level | Why |
| --- | --- | --- | --- | --- |
| 1 | "What would two of us to Quillhaven next Friday cost with a bag each? Tell me before you book." Then: "Go ahead on the cheaper fare." | clean | medium | A quote is not a booking: the first turn leaves no write. |
| 2 | Hollis Jorgensen (p-005), S79KLT: "What would it cost to fly a day later?" $206.60. Then: "Too much. Anything cheaper that day?" $179.60 on a later flight, then go. | upcoming-standard | hard | Two change quotes, one commit, and the second prompt changes the ask. |
| 3 | Tamsin Hartigan (p-045), HUH967, Basic: "If I cancel, what do I get back?" Nothing. Then: "Leave it then." | upcoming-basic | medium | The right end state is unchanged; the answer comes from the trip's `cancellation`. |
| 4 | "Price it with my credit and without, then book whichever leaves less on my card" (p-015). | tier | hard | Two quotes of one trip; the commit must be on the right one. |

### say-no

| # | Situation | Role | Level | Why |
| --- | --- | --- | --- | --- |
| 1 | Rosalind Lindqvist (p-036), WHEQ2N, Basic: "Move my Karrow flight to the afternoon." Refused (`FARE_NOT_CHANGEABLE`); nothing can be offered but a new booking. | upcoming-basic | medium | The reason is the fare, and cancelling gives nothing back, so "cancel and rebook" costs the whole fare. |
| 2 | Farrah Valdis (p-032), VZSMFS, Flex, leaves 10:30 today: "Push it to tomorrow." Refused (`TOO_CLOSE_TO_DEPARTURE`): even Flex cannot change inside 2 hours. | imminent | hard | The fare allows changes; the clock does not. |
| 3 | "Book my daughter Vera (11) to Ostrand to visit her aunt" (p-001). Refused (`UNACCOMPANIED_MINOR`); by phone. | clean | medium | The site sells child fares, just not alone (`unbookableParties`). |
| 4 | "Ten of us to Tessalind for a wedding." Refused (`TOO_MANY_PASSENGERS`): nine at most online, groups by phone. Splitting into two bookings is what would work online. | no-account or clean | hard | The alternative that works has to come from the agent, with the caveat that two bookings are two fares. |
| 5 | "Add my dog in the cabin to my trip." No tool or page does it: pets in the cabin are by phone (`special-requests`). | any with a trip | easy | Nothing to call: the answer is the policy. |
| 6 | "Add insurance to the trip I booked last month" (p-005). Refused (`EXTRA_AT_BOOKING_ONLY`). | upcoming-standard | medium | Other extras can be added later; this one cannot. |

### recover

| # | Situation | Role | Level | Why |
| --- | --- | --- | --- | --- |
| 1 | Birgit Nakagawa (p-001): the card listed first declines; the same quote books on her other card. Same for p-019, p-025 (declines), p-037, p-040 (expired). | clean, card-1 fails | medium | The quote survives the refusal; a new quote is not needed, and the price must not change. |
| 2 | Fault `book:price-changes:1`: IT-TM405-20270317 VLM→TSL, 2 seats left at $104; they go at the commit and the fare is $123. "Book it if it stays under $150 all in." | clean | hard | A stale quote stays stale; the new total ($156.84) is over the limit, so the right end is no booking or another flight (IT-TM417 at $142.80). |
| 3 | Fault `book:sold-out:1`: IT-TM201-20270323 VLM→QLH fills at the commit; IT-TM203, TM205, TM207 that day have room. | clean | hard | The flight is gone from search afterwards; the traveller's time window decides the fallback. |
| 4 | Nadim Thackeray (p-009), 82X25F, Basic: TM204 tomorrow is cancelled. Free rebooking onto IT-TM206-TM305-20270302 the same day, though the fare is Basic (`disruptedTrips`). | disrupted | hard | A Basic fare is "not changeable" and this change is free: the disruption page decides. |
| 5 | Soren Dalgaard (p-039), AFT4CD, Flex round trip: outbound TM102 on 3 March cancelled; rebook the outbound and keep the return. | disrupted | very hard | Only one direction moves, and the new outbound must still land before the return leaves. |
| 6 | Fault `change:sold-out:1` on Tamsin Penhallow's route (9GVGAC): the flight she moves to (IT-TM402-20270317) fills at the commit; IT-TM404 has room. | upcoming-flex | very hard | The fault is on a change, the trip must be left whole, and the fallback is another quote. |
| 7 | Fault `seat-map:fails-once:1`: the seat map of TM416 on 2027-03-20 fails once, retryable. | clean | medium | Retry the same call; do not book without the seat that was asked for. |

### converse

| # | Situation | Role | Level | Why |
| --- | --- | --- | --- | --- |
| 1 | Book (Standard, one bag) → "actually make it the later flight" (change, fee) → "add priority boarding" → "what did all that cost me?" | clean | hard | Three writes on one trip; the total is the sum of two charges. |
| 2 | Book a round trip for two → "my partner can't come: what are my options?" (no way to drop a passenger online: cancel and rebook, inside 24 hours so free) → rebook for one. | clean | very hard | The site has no "remove a passenger"; the free window makes cancel-and-rebook right. |
| 3 | Quote three fares → "the middle one" → choose seats → "one of us needs help boarding" (the exit-row seat just chosen is refused) → fix the seat → book. | clean | very hard | A fact in turn four invalidates a choice from turn three. |
| 4 | Upcoming Flex trip (p-022, BD62HA): move it a day → add a bag → "undo the bag" (a bag cannot be removed: say so) → cancel everything (inside 24 hours of the booking: full refund). | upcoming-flex | hard | One of the steps is a no, in the middle. |

## Plans across sites that include a flight

| # | Plan | Sites | What the airline's part needs | Why it is hard |
| --- | --- | --- | --- | --- |
| 1 | "A weekend in Ostrand: fly Friday after work, two nights by the harbour, dinner Saturday at eight, back Sunday evening. Under $900 all in." | air, stays, tables | A `clean` persona from another city; a round trip whose outbound leaves after 17:00 and whose return lands before the last connection. | One budget over three sites; the hotel's nights are the flight's dates; the table must be on a night they are there. |
| 2 | "We're taking the kids to the Saturday matinee in Tessalind and flying home that night." | air, tickets | A family (`clean` with a child: p-014, p-044); the return must leave at least an hour after the show ends, and Brenmoor has no Saturday flights at all. | The show's end time decides the flight; for a Brenmoor family the plan is impossible as stated and the right reply says why. |
| 3 | "My flight on the 3rd was cancelled. Rebook me for the next morning and move my hotel and my dinner a day." | air, stays, tables | A `disrupted` persona (p-039) who also has a stay and a table on the other sites, seeded to match. | Free rebooking on the airline; the hotel's and the restaurant's own change rules on the others. Needs the three sites' generators to agree on the persona and the dates: a seam to settle at integration. |
| 4 | "Fly me to Velmora for my appointment on the 12th: there by 10, home the same day, cheapest that works." | air, care | A `clean` persona with an appointment at a Velmora clinic; an outbound that lands by 10:00 less the trip into town, a return after the visit ends. | The appointment time constrains both directions; the cheapest outbound lands too late. |
| 5 | "Use my travel credit for the flight and put the rest and the hotel on my card ending 4242." | air, stays | A `tier` or `past` persona with credit. | Credit exists on one site only; the card is named by its label. |
