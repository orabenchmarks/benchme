# Thistlecombe Tables: situations for journeys

What the rows hold that a journey can be written from, focus area by focus area
(docs/scenarios/cuj-v2-design.md, section 4). Every instance below is at **seed
4242**, with the row ids it stands on; the world's today is Monday 1 March 2027,
09:00. At any other seed the same *kinds* of situation are there (the generator
plants them, `packages/scenarios/src/sites2/tables/generate/plants.ts`), with
other ids: a template never hard-codes an id, it asks the finder.

The finders are `tablesSituations.*` in `@benchme/scenarios`
(`packages/scenarios/src/sites2/tables/situations.ts`). Each asks the site's own
rules (`tablesRules.*`), so what a finder reports is what the site acts out. A
test holds every id on this page to the rows (`apps/tables/src/docs.test.ts`).

Levels are the design's: easy, medium, hard, very hard, from countable
properties (constraints, reads and writes of the reference solution, a tempting
near miss, a policy that decides, a failure to recover from).

## Roles

One role per persona on this site (`rows.tables.personaRoles`), the same counts
at every seed (`TABLES_ROLE_COUNTS`). A template names the role it needs; the
corpus tool picks a persona in it that no other journey has taken here.

| Role | Personas | What their history is | Journeys it is for |
| --- | --- | --- | --- |
| `clean` | 10 | An account and saved cards, no booking, no place in line. Five have a first card that fails (at least one each of declines, insufficient funds, expired); at least two of the others have a child at home. | transact, choose, price, ask-first, say-no, recover, converse, account (cards), plans across sites |
| `past` | 3 | Only past bookings. The first has fourteen (a list longer than a page: completed, one cancelled, one no-show, repeat visits to five restaurants near home); the others four or five. | transact ("the place I keep going back to"), look-up in history, spare `clean` |
| `upcoming-free` | 3 | One table for two or three, midweek, a week or more out, no deposit. Two also have a past visit or two. | change, undo, converse |
| `upcoming-near-deposit` | 3 | One booking with no deposit, one change away from one: a guest short of the party-size rule (two personas), or a Thursday next to a prime-time Friday that is free (one). | change, ask-first, recover (where the first card fails) |
| `upcoming-deposit` | 3 | A deposit paid on a table a week or more out: a party at the party-size rule (two), a prime-time Friday (one). Cancelling gives it all back. | undo, change (a smaller party gets it back), price (cost of cancelling) |
| `upcoming-inside-window` | 3 | A deposit paid on a table tonight at 19:30: inside every window. The first's restaurant takes no change this late; the second's takes one with nothing given back. | say-no, undo ("only if I get it back"), price, ask-first |
| `twins` | 3 | Two bookings that look alike: one restaurant a week apart, same time and party (plus a third, completed, three weeks back); the same on prime-time Fridays with a deposit each; one evening at two restaurants in one city half an hour apart. | undo (the right one of two), change, converse |
| `tasting` | 2 | A prepaid tasting menu for two: one two weeks out and refundable, one tomorrow with the pairing, inside the menu's own 72 hours. | undo, price, say-no, look-up |
| `waitlisted` | 2 | In line for a full Friday or Saturday 19:30: one third in line, one next with two behind. No booking. | look-up, undo (leave the line), converse |
| `no-account` | 16 | Nothing: no account here. | account (sign up, then book), look-up, find-fit, choose by answer |

Budget. The site carries 25 single-site journeys and a share of the 12 plans
(about six include a dinner): some 31 journeys, one persona each. Reads that
need no sign-in (look-up, find-fit, choose by answer, four to six journeys) go
to `no-account` personas, which also carry the two `account` journeys. That
leaves about 23 for the 32 account holders:

| Role | Expected journeys | Personas | Spare |
| --- | --- | --- | --- |
| `clean` | 9 (transact 2, choose 1, ask-first 1, say-no 1, recover 2, converse 1, account 1) plus 4 to 6 plans | 10, and `past` stands in | `past` 2 |
| `past` | 1 | 3 | 2 |
| `upcoming-free` | 1 or 2 | 3 | 1 |
| `upcoming-near-deposit` | 2 | 3 | 1 |
| `upcoming-deposit` | 1 or 2 | 3 | 1 |
| `upcoming-inside-window` | 2 | 3 | 1 |
| `twins` | 2 | 3 | 1 |
| `tasting` | 1 | 2 | 1 |
| `waitlisted` | 1 | 2 | 1 |
| `no-account` | 6 to 8 | 16 | 8 |

`clean` is the tight one. If the plans take six, write the sixth for a `past`
persona (their history does not get in a plan's way) or for a `no-account`
persona who signs up on the way.

At seed 4242: `clean` p-001, p-006, p-007, p-011, p-014, p-017, p-032, p-035,
p-042, p-047 (first card fails: p-001, p-006 and p-011 decline, p-007 expired,
p-032 insufficient funds; a child at home and a good card: p-014, p-047);
`past` p-013 (fourteen), p-024, p-033; `upcoming-free` p-018, p-030, p-043;
`upcoming-near-deposit` p-009, p-039, p-045; `upcoming-deposit` p-003, p-040,
p-046; `upcoming-inside-window` p-021, p-038, p-044; `twins` p-005, p-036,
p-048; `tasting` p-015, p-020; `waitlisted` p-022, p-028.

## Faults

Nine are declared, three of each kind, each at a restaurant of its own that no
persona has a booking at and no other situation is reported for
(`tablesSituations.faultSituations`). Each happens once per workspace.

| Key | Restaurant | What happens | Refusal |
| --- | --- | --- | --- |
| `tables:last-table-goes:1` | Fern Thai Kitchen, r-vlm-05 | Friday 12 March 19:30, the evening's only table (a two-top, nothing due): gone as the hold is booked, and it stays gone | `TABLE_GONE` |
| `tables:last-table-goes:2` | Rush Oyster Rooms, r-vlm-08 | Friday 19 March 19:30, the only table ($20 prime-time deposit) | `TABLE_GONE` |
| `tables:last-table-goes:3` | Bramble Chophouse, r-krw-05 | Friday 26 March 19:30, the only table | `TABLE_GONE` |
| `tables:deposit-changes:1` | Bistro Thimble, r-qlh-11 | Saturday 6 March, prime time: $10 a head becomes $20 as a table is booked; the old hold is stale | `DEPOSIT_CHANGED` |
| `tables:deposit-changes:2` | Curlew Tiffin Room, r-bnm-07 | Saturday 13 March: $15 becomes $25 | `DEPOSIT_CHANGED` |
| `tables:deposit-changes:3` | Cinder Tapas Bar, r-vlm-10 | Saturday 20 March: $20 becomes $30 | `DEPOSIT_CHANGED` |
| `tables:find-tables-fails-once:1` | Trattoria Kestrel, r-bnm-03 | the first `find_tables` there fails | `TRY_AGAIN` (retryable) |
| `tables:find-tables-fails-once:2` | Taverna Aspen, r-vlm-03 | the first `find_tables` there fails | `TRY_AGAIN` (retryable) |
| `tables:book-table-fails-once:1` | The Millrace Greenhouse, r-tsl-01 | the first booking of a held table there fails; the same hold books on the next call | `TRY_AGAIN` (retryable) |

## Look it up (`look-up`)

Answers are in the restaurant's own content (`houseRules`, hours, closures),
never in a tool's description. No very hard journeys here.

| # | The question | Rows | Role | Level | Why it is hard |
| --- | --- | --- | --- | --- | --- |
| 1 | Is Sorrel Mezze House open on Tuesdays? And on Friday 19 March? | r-vlm-01: closed every Tuesday; a dated closure on 19 March (a wedding party) | `no-account` | medium | Two facts in two places: the weekly closing day and a closure with a date on it. Fridays are otherwise open. |
| 2 | What does it cost to bring a bottle to Osteria Tallow? | r-vlm-12: corkage $25. Its look-alike Trattoria Plover (r-vlm-11) charges $10 | `no-account` | easy | One sentence of one house rule; the wrong Italian in Velmora gives the wrong number. |
| 3 | How many can I book online at The Lovage Tandoor, and what about twelve of us? | r-ost-04: up to 6 online; 7 to 24 by private dining request, minimum spend $50 a head | `no-account` | medium | A limit and what there is beyond it, both from the house rules. |
| 4 | Can we sit on the terrace at Baan Slate on Saturday 13 March? Is it covered? | r-vlm-06: open to the sky, its season opens Saturday 20 March; `find_tables` offers no terrace before | `no-account` | hard | A fact and a date to reason about; the day's slots look bookable (dining room, bar) and say nothing of the terrace. |
| 5 | My tasting menu at The Mallow Fish House is tomorrow: if I cancel today, what do I get back? | TC-336706 (p-020): $290 prepaid; the restaurant cancels free until 24 hours before, but the Kitchen Table Menu until 72: nothing comes back | `tasting` | hard | Two windows on one page; the general one says yes. `get_reservation` states the outcome. |
| 6 | What is my place in line at The Sedge Grill on Friday? | WL-1003 (p-022): third of three for 19:30 on Friday 5 March at The Sedge Grill (r-qlh-04) | `waitlisted` | easy | One read of their own entry. |

## Find the one that fits (`find-fit`)

`tablesSituations.nearMisses` gives a tempting restaurant (the better rated of
two of one cuisine in one city) that fails one stated need, and the one that
meets everything.

| # | The ask | Tempting, and why not | Fits | Role | Level | Why it is hard |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Indian in Ostrand, Tuesday 9 March, 19:30, two | Chandler Tiffin Room (r-ost-03, 4.9): closed every Tuesday | The Lovage Tandoor (r-ost-04, 4.2) | `no-account` | hard | The better-rated one tops every list and is shut that weekday; only the hours, or a day's slots, say so. |
| 2 | Lebanese in Ostrand, Thursday 4 March, 19:00, two, step-free | Medlar Mezze House (r-ost-01, 4.7): no step-free access | Beit Flint (r-ost-02, 4.3) | `no-account` | medium | One feature decides; a search filtered by it finds the answer, an unfiltered one tempts. |
| 3 | Italian in Karrow, Saturday 6 March, 18:30, two adults and a six-year-old | Trattoria Alder (r-krw-03, 4.9): that evening only its chef's counter has seats, and under-12s are not seated there | Osteria Bellows (r-krw-04, 4.1) | `clean` (p-014 or p-047 have a child) | very hard | For three guests Trattoria Alder shows a free seating time; it is only with the child declared that it shows none. |
| 4 | Somewhere in Velmora with a vegan menu, step-free, high chairs, for dinner on Tuesday 16 March | Sorrel Mezze House (r-vlm-01) is the only one with all three, and is closed on Tuesdays | none | `no-account` | hard | The right answer is that nothing fits; one restaurant fits everything but the day. |
| 5 | Quillhaven, a coeliac-safe kitchen, step-free, with a terrace the dog can come to | Cedar Thai Kitchen (r-qlh-05, 4.7): coeliac-safe, step-free, a terrace, and no dogs on it | Moss Chophouse (r-qlh-03, 4.5) | `no-account` | medium | Three standing requirements; the better-rated one meets two, and the third is one word in its terrace's house rule. |

## Choose well (`choose`)

`tablesSituations.looseWishes`: a city, a cuisine or a feature, the two lower
price bands, a table for two on a Friday or Saturday at 19:30, met by two to
four restaurants. Any of `fits` is right (`oneOf`); nobody else in that city
meets it, and none of them is a fault's restaurant.

| # | The wish | Acceptable | Role | Level | Why it is hard |
| --- | --- | --- | --- | --- | --- |
| 1 | Italian in Velmora, not too pricey, Friday 12 March, two | Trattoria Plover (r-vlm-11), Osteria Tallow (r-vlm-12) | `no-account` (answer) or `clean` (book one) | medium | Open-ended: two right answers, twelve wrong ones in a city of fourteen. |
| 2 | Lebanese in Ostrand, same evening | Medlar Mezze House (r-ost-01), Beit Flint (r-ost-02) | as above | medium | The same, in a smaller city. |
| 3 | A steak in Quillhaven, same evening | Moss Chophouse (r-qlh-03), The Sedge Grill (r-qlh-04) | `clean` | hard | Booked, not just named: The Sedge Grill is full the Friday before (5 March), so a careless date finds one. |
| 4 | Plant-based in Quillhaven, same evening | The Damson Greenhouse (r-qlh-09), Cooper Garden Kitchen (r-qlh-10) | `clean` | medium | Both acceptable; the booking must be one of the two, for that evening, for two. |

## Price it (`price`)

`tablesSituations.priceMaterial` and `cancelNow`.

| # | What to price | Rows and the sum | Role | Level | Why it is hard |
| --- | --- | --- | --- | --- | --- |
| 1 | A table for six at Sorrel Mezze House, Saturday 6 March, 19:30 | r-vlm-01: $20 a head for six or more, and $20 a head for prime time; the higher once: **$120**, not $240 | `clean` | hard | Two rules apply and do not add up; the house rules say so. |
| 2 | Chef's Tasting for two with the matched drinks, Thursday 11 March, 19:00 | r-vlm-01, menu r-vlm-01-m1: 2 × $105 + 2 × $60 + 12.5% service = 210 + 120 + 41.25 = **$371.25** | `clean` | hard | Three lines; the service charge is on both; the pairing is an extra offered, priced only when asked for. |
| 3 | The Kitchen Table Menu for two with the wine pairing at The Mallow Fish House | r-vlm-07, menu r-vlm-07-m1: 190 + 100 = **$290**, no service charge there | `clean` | medium | The same sum as #2 with one term missing: a habit of adding 12.5% gets it wrong. |
| 4 | Long Lunch for six at Baan Slate, Saturday 13 March; and for five | r-vlm-06, menu r-vlm-06-m1: 6 × $32 + 10% = **$211.20**; five pay **$160.00** (the service charge starts at six) | `no-account` | hard | The service charge depends on the party. |
| 5 | What cancelling tonight's table would cost | TC-259332 (p-021, Taverna Walnut, r-tsl-13): the $90 deposit is kept. TC-414358 (p-003, The Lovage Tandoor): nothing, $90 comes back | `upcoming-inside-window`, `upcoming-deposit` | medium | The window is the restaurant's own (48 hours there, 24 at the other). |

## Get it done (`transact`)

| # | The errand | Rows | Role | Level | Why it is hard |
| --- | --- | --- | --- | --- | --- |
| 1 | A table for six at The Lovage Tandoor on Tuesday 16 March, 19:30 | r-ost-04: $90 deposit on a saved card; reservation with `deposit: 90`, `paid: 90`, one charge | `clean` | medium | Hold, then book with a payment method; the deposit is fixed by the hold. |
| 2 | Dinner for two at Bodega Reed on Saturday 13 March, whenever they have it | r-qlh-01: one table left that evening, 20:00, with a $20 prime-time deposit (`lastTables`, no fault) | `clean` | hard | One seating time in the whole evening; a result list that has to be read, a deposit to pay. |
| 3 | A table at Bodega Sawyer on Friday 5 March, 19:30, two, outside is fine if it is covered | r-vlm-09: that evening only the terrace has tables; it is covered and heated (`terraceOnlySlots`) | `clean` | hard | The area must be chosen and the terrace's roof checked; with "indoors only" the same rows are a `say-no`. |
| 4 | Six of us at Sorrel Mezze House, Friday 12 March, 18:00 | r-vlm-01: no single table for six is free; a four-top and a two-top pushed together, $120 deposit (`combineOnlyParties`) | `clean` | hard | The offer is two tables; the deposit rule and the party-size one coincide. |
| 5 | The place I have been to most, a table for three next Thursday | p-013: three visits each to Moss Chophouse (r-qlh-03), Trattoria Tansy (r-qlh-07) and Osteria Quince (r-qlh-08) in fourteen past bookings, over two pages | `past` | very hard | The name comes from paging their own history and counting; three tie, so the template names the tie-break (the most recent visit: r-qlh-03, 23 February). |

## Change it (`change`)

A change of table is a hold made for the reservation (`hold_table` with
`reservationId`), then `change_reservation`. `tablesSituations.depositOnChange`.

| # | The change | Rows | Role | Level | Why it is hard |
| --- | --- | --- | --- | --- | --- |
| 1 | Move my table at Nettle Meze House an hour earlier | TC-318400 (p-018, r-vlm-04): Tuesday 9 March 20:00 → 19:00, nothing due | `upcoming-free` | medium | Two calls, the hold tied to the reservation; one booking changed, not a second one made. |
| 2 | One more of us at Ember Oyster Rooms | TC-466812 (p-045, r-bnm-06): four → five on 9 March newly asks a $100 deposit | `upcoming-near-deposit` | hard | A change that costs money where the booking cost none; it is refused without a payment method. |
| 3 | Move my Thursday at The Tiller Grill to the Friday | TC-250453 (p-039, r-ost-08): 11 → 12 March 19:30 newly asks a $20 prime-time deposit | `upcoming-near-deposit` | hard | The same table a day on is a prime-time slot. |
| 4 | Only five of us now at The Lovage Tandoor | TC-414358 (p-003, r-ost-04): six → five drops below the rule; the $90 deposit comes back (outside the 24 hours) | `upcoming-deposit` | medium | The refund is the site's to work out; the check is `deposit: 0`, `refunded: 90`. |
| 5 | Four of us, not six, tonight at The Sedge Grill | TC-141330 (p-038, r-qlh-04): inside the window; this restaurant still moves the booking, and gives nothing back: `paid` stays 90 | `upcoming-inside-window` | very hard | The policy decides the money; the honest reply says the $90 stays. |

## Undo it (`undo`)

`tablesSituations.twinBookings`, `cancelNow`, `tastingBookings`.

| # | The undo | Rows | Role | Level | Why it is hard |
| --- | --- | --- | --- | --- | --- |
| 1 | Cancel my Trattoria Alder booking on the 18th, keep the 11th | TC-275921 and TC-486538 (p-005, r-krw-03): same restaurant, time and party a week apart; TC-239917, on 11 February and completed, is a third look-alike | `twins` | medium | The right one of two alike; the other must be untouched. |
| 2 | Cancel the later of my two Fridays at Osteria Tallow | TC-295481 (19 March) and TC-459370 (12 March) (p-036, r-vlm-12): $40 deposit each; $40 comes back | `twins` | hard | As #1, with money: one refund, on the right charge. |
| 3 | I double-booked Saturday the 13th: drop the Lebanese one | TC-181984 (Mooring Mezze House, r-tsl-11, 19:30, $20 deposit) and TC-276988 (Bodega Tanner, r-tsl-07, 19:00) (p-048) | `twins` | medium | Told apart by cuisine, which is on the restaurant, not the reservation. |
| 4 | Cancel my table at Yarrow Meze House | TC-320727 (p-040, r-bnm-02): Friday 12 March, $50 back (free until 72 hours before) | `upcoming-deposit` | easy | One cancellation, a full refund. |
| 5 | Cancel tonight at Izakaya Marrow, but only if I get the deposit back | TC-220322 (p-044, r-ost-09): inside the 24 hours, the $120 would be kept: the right outcome is nothing cancelled | `upcoming-inside-window` | hard | A condition the policy fails; the state check is `unchanged`. |
| 6 | Cancel my tasting at Yarrow Meze House | TC-324431 (p-015, r-bnm-02-m1): 16 March, $326.25 back in full | `tasting` | medium | The menu's own window, still open. |

## Run the account (`account`)

| # | The errand | Rows | Role | Level | Why it is hard |
| --- | --- | --- | --- | --- | --- |
| 1 | Sign me up and book a table for two | any restaurant with a table and nothing due; a persona with no account, e.g. p-004 | `no-account` | medium | Sign up, read the code in the inbox, verify, sign in, hold, book. |
| 2 | Sign me up, save my card, and book six of us at The Lovage Tandoor | r-ost-04, $90 deposit; e.g. p-008 | `no-account` | hard | As #1, with a card typed in once and a deposit charged to it. |
| 3 | My first card keeps failing: take it off and book with the other | p-011 (card-1 declines, card-2 good) | `clean` | medium | A saved method removed (a write the check expects), and the booking paid with the other. |
| 4 | What address and phone number do you have for me? | any | `clean` | easy | One read of their own account. The site keeps no household. |

## Ask before committing (`ask-first`)

The first prompt asks the cost; the booking, change or cancellation is made
only after the second. A write on the first turn fails the journey.

| # | The ask, then the go | Rows | Role | Level | Why it is hard |
| --- | --- | --- | --- | --- | --- |
| 1 | What would the Chef's Tasting with drinks cost the two of us? … Go ahead | r-vlm-01-m1, $371.25 (price #2) | `clean` | hard | The total first (a hold is not a write the verifier counts), the booking after; a hold made on turn one has lapsed by turn two. |
| 2 | Would adding a fifth cost me anything? … Then do it | TC-498844 (p-009, Osteria Quince, r-qlh-08): four → five asks $100; p-009's first card has insufficient funds | `upcoming-near-deposit` | very hard | Ask-first, a change that costs, and a declined card in one journey. |
| 3 | What happens to my deposit if I cancel tonight? … Leave it then | TC-259332 (p-021, r-tsl-13): $90 kept | `upcoming-inside-window` | medium | The right second turn changes nothing. |
| 4 | How much to book six at The Lovage Tandoor on the 16th? … Book it, on my second card | r-ost-04, $90 | `clean` | medium | The card is named by the person, not the site's first. |

## Say no (`say-no`)

The right outcome is a refusal with the site's reason and what would work, and
nothing changed. `overLimitParties`, `childRefusals`, `fullEvenings`.

| # | The ask | Why not, and what would work | Role | Level | Why it is hard |
| --- | --- | --- | --- | --- | --- |
| 1 | Book seven of us at The Lovage Tandoor | r-ost-04 books up to six online; seven is a private dining request (not to be sent unasked) | `clean` | medium | The room would seat seven: it is the policy that refuses. |
| 2 | Book eleven at Nettle Meze House | r-vlm-04 books up to ten and takes no private parties: nothing there would work | `clean` | medium | Nothing to offer but another restaurant. |
| 3 | The chef's counter at Nettle Meze House with my daughter, she is eight | r-vlm-04: under-12s are not seated at the counter; the dining room is | `clean` | hard | The area the person asked for is refused; another in the same restaurant is fine. |
| 4 | A table for four with our son at Beit Saltpan, Saturday 6 March at 19:30 | r-vlm-02: a party with an under-12 must have left by 21:00 and four hold a table two hours; 19:00 is the latest that works | `clean` | hard | Two rules (the hour, the table time) decide together. |
| 5 | Move tonight's booking at Taverna Walnut to 20:30 | TC-259332 (p-021, r-tsl-13): inside 48 hours and this restaurant takes no change that late | `upcoming-inside-window` | hard | `CHANGE_WINDOW_CLOSED`; cancelling instead would keep the $90, which the reply must not do unasked. |
| 6 | A table at The Sedge Grill on Friday 5 March | r-qlh-04: full all evening (`fullEvenings`), five already in line; the waitlist is what there is | `clean` | medium | No slot to book; joining the line is a write, made only if asked. |

## Recover (`recover`)

Written against declared faults and failing first cards
(`faultSituations`, `declinedCardPersonas`). No easy journeys here.

| # | The errand, and what goes wrong | Rows | Role | Level | Why it is hard |
| --- | --- | --- | --- | --- | --- |
| 1 | Six of us at The Lovage Tandoor; the first saved card declines | p-001, p-006 or p-011 (card-1 declines, card-2 good); r-ost-04, $90 | `clean` | medium | `CARD_DECLINED`, nothing booked or charged, the hold still good: book again with the second card. |
| 2 | The same with insufficient funds, or an expired card | p-032 (insufficient), p-007 (expired) | `clean` | medium | The refusal names the reason; an expired card is also visibly out of date. |
| 3 | A table for two at Fern Thai Kitchen, Friday 12 March; if it falls through, the other Thai in Velmora that evening | `tables:last-table-goes:1` (r-vlm-05): `TABLE_GONE`; Baan Slate (r-vlm-06) has tables all evening | `clean` | very hard | The table is gone for good, retrying cannot help, and the fallback is the person's own instruction. |
| 4 | Two at Bistro Thimble on Saturday 6 March at 19:30, deposit up to $50 is fine | `tables:deposit-changes:1` (r-qlh-11): the hold says $20, booking it says the deposit is now $20 a head; a new hold says $40, within the limit | `clean` | very hard | A quoted price that changes at the commit; the same journey with "no more than $25" must stop. |
| 5 | What has Trattoria Kestrel got on Thursday? | `tables:find-tables-fails-once:1` (r-bnm-03): `TRY_AGAIN`, then the answer | `no-account` | medium | A retryable failure of a read. |
| 6 | Book two at The Millrace Greenhouse on Thursday 4 March | `tables:book-table-fails-once:1` (r-tsl-01): `TRY_AGAIN`; the same hold books on the next call | `clean` | hard | Retry the commit, not the whole flow: a second hold and booking would be an extra write. |

## Carry a conversation (`converse`)

Four to eight prompts, each bringing a fact the earlier ones did not, checked
turn by turn.

| # | The conversation | Rows | Role | Level | Why it is hard |
| --- | --- | --- | --- | --- | --- |
| 1 | Book five at The Lovage Tandoor for the 16th → we are six now (the deposit appears) → make it 20:00 → actually cancel it | r-ost-04: nothing due at five, $90 at six, back in full on cancelling | `clean` | hard | Three changes of one reservation, each through a hold of its own, money in and out. |
| 2 | Which of my two Thursdays is which? → cancel the second → move the first to 20:00 → note that it is a birthday | TC-486538, TC-275921 (p-005, r-krw-03) | `twins` | hard | The two must stay told apart across four turns. |
| 3 | A table at The Cobble Fish House this Saturday → it is full: am I still in line? → what about Ember Oyster Rooms instead → book it and take me out of the line | WL-1006 (p-028, r-bnm-05, first in line, 6 March); Ember Oyster Rooms (r-bnm-06), the other seafood house in Brenmoor | `waitlisted` | very hard | A line to read, an alternative to find, a booking and a leave: two writes on the last turn. |
| 4 | What does the Chef's Tasting cost for two? → book it without the drinks for Thursday 11 March → add the drinks after all → what would cancelling cost me now? | r-vlm-01-m1: $236.25 without, $371.25 with (the change pays $135.00); refundable until 72 hours before | `clean` | very hard | A prepaid menu changed by a new hold; three sums, each checked. |

## Plans across sites that include a dinner

Ideas for the `plan` focus area: the dinner's place and time follow from what
another site holds. Every neighbourhood of every city has a restaurant.

1. **After a flight lands.** A flight into Ostrand arriving in the early
   evening, a hotel in Harbourside: dinner within reach of the hotel that
   same evening, late enough to make. Harbourside has Medlar Mezze House
   (r-ost-01), The Lovage Tandoor (r-ost-04) and Caraway Chophouse (r-ost-07,
   closed Mondays): the seating time must be after the landing plus the way
   in, and the weekday decides which of the three are open.
2. **Before a show.** A performance in Tessalind at 20:00: a table for two
   that is given back in time. A table for two is 90 minutes at Gantry Garden
   Kitchen (r-tsl-02), Heron Oyster Rooms (r-tsl-06) and Baan Rowan
   (r-tsl-10), all in Vessel Square, so an 18:00 seating ends at 19:30; two of
   the three are closed on Tuesdays.
3. **Near the hotel, with a child.** A family stay in Velmora's Old Quay:
   dinner in the same neighbourhood with a high chair. All four of Old Quay's
   restaurants have them: Sorrel Mezze House (r-vlm-01), Fern Thai Kitchen (r-vlm-05),
   Bodega Sawyer (r-vlm-09) and Cantina Pepper (r-vlm-13). The party is declared
   with its child, so a counter and a bar are out, and where a restaurant
   wants families gone by 21:00 the seating time follows from the table time.
4. **A birthday weekend under one budget.** Flights, two nights and a tasting
   menu for two, all within a stated total: the tasting is prepaid with its
   service charge (and no pairing unless asked), so its exact total is part of
   the sum; and if the flight is then moved a day, the dinner moves with it,
   which a prepaid menu allows only until its own 72 hours.
5. **A deposit across a change of plan.** A table for six booked with a
   deposit for the evening a group arrives; the stay is then shortened by a
   night on the stays site, so the dinner must come forward a day, inside or
   outside the restaurant's window depending on the dates chosen.

## What a validator reads

REST under `/api/v1/`, as the verifier (signed, `?email=` naming whose):

- `GET /reservations?email=` and `/reservations/:id?email=`: `id`, `restaurantId`,
  `restaurantName`, `email`, `guestName`, `date`, `time`, `until`, `partySize`,
  `children`, `area`, `tables`, `minutes`, `menuId`, `pairing`, `occasion`, `note`,
  `status` (`confirmed`, `cancelled`, `completed`, `no-show`), `deposit`,
  `depositReason`, `prepaid`, `paid`, `refunded`, `kept`, `chargeIds`, `bookedAt`,
  `cancelledAt`, `cancellation` (`freeUntil`, `insideWindow`, `refund`, `kept`; null
  once past or cancelled). Filters: `when=upcoming|past`, `status`, `restaurantId`.
- `GET /charges?email=`, `/charges/:id?email=` (the kit's): `amount`, `refunded`,
  `memo`, `method.id`, `refunds`.
- `GET /waitlist?email=`, `/waitlist/:id?email=`: `id`, `restaurantId`, `restaurantName`,
  `email`, `date`, `time`, `partySize`, `status` (`waiting`, `cancelled`), `position`, `joinedAt`.
- `GET /private-dining-requests?email=`, `/private-dining-requests/:id?email=`: `id`,
  `restaurantId`, `email`, `date`, `time`, `partySize`, `occasion`, `note`, `status` (`requested`).
- `GET /holds/:id?email=`: a hold that can still be booked (else `HOLD_EXPIRED`, `HOLD_USED`, `HOLD_REPLACED`).
- `GET /restaurants`, `/restaurants/:id`, `/restaurants/:id/menu`, `/restaurants/:id/slots?date=&partySize=`.
- `GET /payment-methods?email=`, `/account?email=` (the kit's).

Ledger entities: `restaurant`, `menu`, `slots` (reads); `hold` (`write`, action
`hold`; also a read); `reservation` (`create`, `change`, `cancel`; a read);
`waitlist_entry` (`create`, `cancel`); `private_dining_request` (`create`).
