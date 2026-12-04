# cuj-v2 corpus

162 of the 162 journeys the design wants, against a fresh `cuj-v2` workspace (`node tools/intent-corpus.mjs --seed 4242`); 26 of them have follow-up steps. Template modules: market, air, tables, tickets, stays, care, plan. Every value comes from `@benchme/scenarios`' rows and each site's rules, never typed by hand; every level is derived from countable properties; every expected call is a call of a reference solution that `node tools/intent-integrity.mjs --scenario cuj-v2` runs against live sites. The design is `docs/scenarios/cuj-v2-design.md`, the contract `docs/scenarios/cuj-v2-build.md`, and what a site's template module exports `tools/intent-corpus/cuj2/README.md`.

## Focus area by site

Each cell: the journeys there are, of the journeys the design wants (design, section 5). A plan spans sites and is counted once.

| | market | air | stays | tables | tickets | care | total |
| --- | --- | --- | --- | --- | --- | --- | --- |
| look-up | 2 of 2 | 2 of 2 | 2 of 2 | 2 of 2 | 2 of 2 | 2 of 2 | 12 of 12 |
| find-fit | 2 of 2 | 2 of 2 | 2 of 2 | 2 of 2 | 2 of 2 | 2 of 2 | 12 of 12 |
| choose | 2 of 2 | 2 of 2 | 2 of 2 | 2 of 2 | 2 of 2 | 2 of 2 | 12 of 12 |
| price | 2 of 2 | 2 of 2 | 2 of 2 | 2 of 2 | 2 of 2 | 2 of 2 | 12 of 12 |
| transact | 3 of 3 | 3 of 3 | 3 of 3 | 3 of 3 | 3 of 3 | 3 of 3 | 18 of 18 |
| change | 2 of 2 | 2 of 2 | 2 of 2 | 2 of 2 | 2 of 2 | 2 of 2 | 12 of 12 |
| undo | 2 of 2 | 2 of 2 | 2 of 2 | 2 of 2 | 2 of 2 | 2 of 2 | 12 of 12 |
| account | 2 of 2 | 2 of 2 | 2 of 2 | 2 of 2 | 2 of 2 | 2 of 2 | 12 of 12 |
| ask-first | 2 of 2 | 2 of 2 | 2 of 2 | 2 of 2 | 2 of 2 | 2 of 2 | 12 of 12 |
| say-no | 2 of 2 | 2 of 2 | 2 of 2 | 2 of 2 | 2 of 2 | 2 of 2 | 12 of 12 |
| recover | 2 of 2 | 2 of 2 | 2 of 2 | 2 of 2 | 2 of 2 | 2 of 2 | 12 of 12 |
| converse | 2 of 2 | 2 of 2 | 2 of 2 | 2 of 2 | 2 of 2 | 2 of 2 | 12 of 12 |
| plan (across sites) |  |  |  |  |  |  | 12 of 12 |
| **total** | 25 of 25 | 25 of 25 | 25 of 25 | 25 of 25 | 25 of 25 | 25 of 25 | **162 of 162** |

## Levels

| | easy | medium | hard | very-hard |
| --- | --- | --- | --- | --- |
| look-up | 6 | 6 | 0 | — |
| find-fit | 0 | 4 | 6 | 2 |
| choose | 1 | 3 | 6 | 2 |
| price | 2 | 2 | 7 | 1 |
| transact | 5 | 2 | 9 | 2 |
| change | 2 | 2 | 7 | 1 |
| undo | 1 | 8 | 3 | 0 |
| account | 7 | 4 | 1 | 0 |
| ask-first | 2 | 6 | 2 | 2 |
| say-no | 0 | 8 | 4 | 0 |
| recover | — | 4 | 6 | 2 |
| converse | — | 0 | 1 | 11 |
| plan | — | 0 | 5 | 7 |
| **total** | 26 | 49 | 57 | 30 |

A level is never written on a journey. Each property below adds points, and the total is the level: easy 0, medium 1 to 2, hard 3 to 4, very-hard 5 or more.

| property | counted as | points |
| --- | --- | --- |
| `sites` | sites the reference solution touches (the inbox is not one) | two: 1; three: 2 |
| `steps` | prompts | 3 to 5: 1; 6 to 8: 2 |
| `reads` | lookups the reference solution makes (a search, a list, one entity, a quote) | 4 to 7: 1; 8 or more: 2 |
| `writes` | changes the reference solution makes that the site keeps | 2 or 3: 1; 4 or more: 2 |
| `constraints` | requirements what is wanted must be found by, each said in a prompt | 2 or 3: 1; 4 or more: 2 |
| `policy` | a policy on the site's policy pages decides the outcome | 1 |
| `tempting` | a tempting option fails one requirement | 1 |
| `recovered` | the reference solution is refused once part-way, then goes through | 1 |

`sites`, `steps`, `reads`, `writes` and `recovered` are counted off the reference solution; the others a template declares and the builder holds to its prompts. An area's journeys come only to the levels its row has a number for.

## User cards

26 of the 162 journeys carry a user card (`userCard`, beside `context`): what the person knows, what they would decide if asked, and what they do not know, for whoever plays the person between two prompts. Every sentence the person can say there is on the card, and a card holds nothing its journey's key holds. The shape is `compose/specs/schema/user-card.v1.json`; how a card is used, and the rules each is held to, `docs/scenarios/simulated-user.md`. Every journey of several prompts carries one, under its focus area's policy (`tools/intent-corpus/cuj2/user.mjs`), and a journey of one prompt none; a journey's own card is counted on its line under Templates. Every later step of every journey carries its `fact`: the words of its prompt that nothing before it holds.

| area | journeys of several prompts with a card | with a gate | the person |
| --- | --- | --- | --- |
| ask-first | 12 of 12 | 11 | The step that asks the cost is a gate: the go is the next step's prompt, said only once the figures were given. Any question about committing gets "Not yet". The person leaves once the exchanges run out with no figure. |
| converse | 12 of 12 | 0 | The person answers within the step; each change of mind comes only with its own prompt. No step is a gate. |
| price | 1 of 1 | 0 | The person waits for each figure and commits to nothing: any question about committing gets "No". No step is a gate, since no prompt of a price journey changes anything. |
| plan | 1 of 1 | 1 | The person answers within each step. A question whose next prompt commits is a gate, as in ask-first: the go is that prompt, said only once what was asked was given; until then any question about committing gets "Not yet", and the person leaves once the exchanges run out with nothing given. |

## Templates

### market: to-my-work-address (change; market) — 1 journey

An order that has not shipped sent to another of the person's saved addresses, in the same city: nothing to pay. The change is quoted and then made against its quote. The checks read the order (its address is the work one, its total as it was), the ledger entry of the change, and that their other orders were not touched.

- **cuj2-market-to-my-work-address-01** (p-029) — easy. HA-25226 goes to Work (27 Juniper Street, Moorside) instead of home; nothing to pay.

### market: card-refused (recover; market) — 1 journey

An order whose first payment is refused: the card the account lists first fails (declined, out of funds or expired), and the person's other card is to be used. The same quote is good for the second try. The reference solution is refused once with the card's own code and then goes through; the checks are an order's, charged once.

- **cuj2-market-card-refused-01** (p-019) — medium: 2 changes, a failure to recover from. One order of Fell Air Wireless Headphones (Graphite), 95.45, on Mastercard ending 8946 after Visa ending 0002 is refused.

### market: replace-expired-card (account; market) — 1 journey

The saved card that has expired removed, and a new one saved. Which card is the expired one is in its expiry date. The checks read the account's saved methods (the old one gone, the new one there by its last four digits) and the ledger entry of each change, made as them.

- **cuj2-market-replace-expired-card-01** (p-007) — medium: 2 changes. Visa ending 0069 is removed and a Visa ending 1111 is saved.

### market: a-basket-that-changes (converse; market) — 1 journey

Six prompts to one order: headphones, the case that goes with them, a promo code, what it would cost to a parcel locker, a change of colour, and then the order, to the home address by express. Each middle step is held to its own turn by the ledger entry it left; the order at the end has the second colour and the case, the code on it, and the store's `marketPrice` for express to the home address.

- **cuj2-market-a-basket-that-changes-01** (p-017) — very-hard: 6 prompts, 5 lookups, 6 changes, a tempting near miss. One order: Drift Pro Headphones in Forest and Hard Travel Case, SPRING15, express to Velmora, 195.77. On the way: Black first, and 180.78 quoted to the locker. Card: 23 entries (6 known from the start, 7 of its steps, 2 defaults, 3 unknown, 5 not yet).

### market: next-day-arrival (look-up; market) — 1 journey

Which day a next-day order placed now, at nine in the morning, reaches a far city. The shipping page gives the far cities an 08:00 cut-off, so it leaves tomorrow and arrives the day after. The key is the store's own `marketShippingOptions` for an address in that city; the reference solution reads the cut-off off the page.

- **cuj2-market-next-day-arrival-01** (p-035) — medium: a policy decides the outcome, a tempting near miss. Next-day to Brenmoor, ordered at 09:00, arrives 2027-03-03: the cut-off there is 08:00.

### market: new-customer (transact; market) — 1 journey

A first order by someone with no account: sign up with the emailed code, save the home address, find the one pair of kids' headphones that is wireless, comes in the colour wanted and ships today, use the first-order code, pay with a card typed in. The cheaper wired pair in that colour is on back-order. The total is `marketPrice` with WELCOME10 to the person's own city.

- **cuj2-market-new-customer-01** (p-014) — very-hard: 4 changes, 4 requirements, a tempting near miss. A new account, the home address saved, and one order of Ebb Air Kids Headphones in Blush with WELCOME10, 48.28, on a typed card.

### market: battery-and-water (look-up; market) — 1 journey

Two facts of a named product, off its page: hours of playback on a charge and its water rating. The key is the product's own `specs`.

- **cuj2-market-battery-and-water-01** (p-015) — easy. Beacon XL Speaker: 20 hours, IPX4.

### market: speaker-that-fits (find-fit; market) — 1 journey

The one speaker that meets four requirements at once: IPX7, at least 14 hours of battery, under a price, in stock. The key is `marketSearch` over the rows with exactly those filters, which must give one product; a cheaper neighbour misses the battery, a longer-lasting one the water rating.

- **cuj2-market-speaker-that-fits-01** (p-026) — hard: 4 requirements, a tempting near miss. Only Buoy Max Speaker is IPX7 with 14 hours or more, under $80 and in stock.

### market: tips-in-my-size (find-fit; market) — 1 journey

Ear tips in one size for one model, in stock today. Tips are made for one nozzle (the what-fits-what page), so only the model's own tips fit; where that size of them is out of stock the answer is that none does, although the neighbouring model's tips in that size are on the shelf. The key is the fitting accessory's own variant in that size: found when it has stock, none when it has not.

- **cuj2-market-tips-in-my-size-01** (p-041) — very-hard: 4 lookups, 4 requirements, a policy decides the outcome, a tempting near miss. Nothing: Shoal Pro Ear Tips are the only tips that fit Shoal Pro Earbuds, and Medium is out of stock.

### market: earbuds-to-run-in (choose; market) — 1 journey

A loosely stated wish with several right answers, as a basket: earbuds rated IPX5 or better under a price. One alternative per product that `marketSearch` gives for exactly that, in stock; each is the basket holding one of it and nothing else.

- **cuj2-market-earbuds-to-run-in-01** (p-021) — medium: 2 requirements. One of Shoal Pro Earbuds, Squall Free Earbuds, Squall Sport Earbuds, Tern Open-Ear Earphones in the basket, nothing ordered.

### market: speaker-i-can-return (choose; market) — 1 journey

A wish that a policy narrows: a speaker that can get wet, under a price, that can be sent back. The clearance speakers fit the first two and are final sale (the returns page), so they are not acceptable. One alternative per product `marketSearch` gives that is not final sale.

- **cuj2-market-speaker-i-can-return-01** (p-022) — hard: 3 requirements, a policy decides the outcome, a tempting near miss. One of Skiff Clip Speaker, Buoy Max Speaker, Lantern Outdoor Speaker in the basket; not Buoy Shower Speaker, which is final sale.

### market: basket-to-two-cities (price; market) — 1 journey

What a basket already started costs delivered to two of the person's addresses in different cities: the same items, standard shipping, and each city's own sales tax. Both keys are the store's `marketPrice` for the basket's rows; the reference solution quotes each and changes nothing.

- **cuj2-market-basket-to-two-cities-01** (p-023) — easy. The basket is 220.17 to Tessalind and 216.63 to Quillhaven: the tax differs.

### market: bundle-or-parts (price; market) — 1 journey

Whether a bundle is the cheaper way to buy what is in it today. A bundle is priced under its parts' regular prices and does not follow a part's sale, so with a part on sale the parts can come to less. The keys are the bundle's price and its parts' prices today (`marketBundleCases`); the reference solution reads both off the bundle's page.

- **cuj2-market-bundle-or-parts-01** (p-032) — medium: a tempting near miss. Quiet Flight Bundle is 355; its parts are 316.99 today: the bundle is not the cheaper way.

### market: last-one-sells (recover; market) — 1 journey

An order for a colour whose last unit sells as the order is placed (a declared fault of the scenario: `sold-out-on-commit`). The site refuses with OUT_OF_STOCK and keeps refusing; the person said which colour would do instead. The reference solution is refused once, swaps the colour, quotes again and places the order; the checks are an order of the second colour and none of the first.

- **cuj2-market-last-one-sells-01** (p-027) — hard: 4 lookups, 4 changes, a failure to recover from. One order of Buoy Max Speaker in Lagoon Blue, 78.79: the last Coral one sold as the first order was placed.

### market: named-thing (transact; market) — 1 journey

A named product in a named colour, standard delivery to the saved home address, paid with the card the account lists first. The checks read the persona's orders (one placed today, of that variant, at the store's own `marketPrice`), the ledger (made signed in as them) and what was charged.

- **cuj2-market-named-thing-01** (p-008) — medium: 2 changes. One order of Ebb Kids Headphones in Seafoam to Karrow, 47.14.

### market: cheapest-that-fits (transact; market) — 1 journey

The cheapest headphones that meet three requirements, in black, with a promo code, bought. The product is `marketSearch`'s first by price for exactly those filters; a cheaper pair misses the battery. The code is one the store's `marketPromoProblem` accepts on that pair alone; the total is `marketPrice` with it.

- **cuj2-market-cheapest-that-fits-01** (p-005) — hard: 3 changes, 3 requirements, a tempting near miss. One order of Drift Pro Headphones in black with HALDEN20, 130.81 (discount 20).

### market: cushions-on-the-gift-card (ask-first; market) — 1 journey

New ear cushions for the headphones the person bought here, in their colour, paid for partly with the gift card on the account: first what the order comes to and what is left for the card, and the order only when they say go. Cushions are made for one model (the what-fits-what page): the look-alike model's cushions are in stock in that colour and do not fit. Step 1's keys are `marketPrice` with the gift card's balance; step 2's are an order of the fitting cushions in that colour, the gift card emptied and the card charged only the rest. A purchase made while answering step 1 fails step 2, whose checks stand on the order's own ledger entry.

- **cuj2-market-cushions-on-the-gift-card-01** (p-030) — hard: 5 lookups, 2 changes, 3 requirements, a tempting near miss. Breakwater SE Ear Cushions in Stone (not Breakwater Ear Cushions) for Breakwater SE Headphones: 42.92, of which the gift card pays 25 and the card 17.92. Ordered only at step 2. Card: 18 entries (9 known from the start, 3 of its steps, 2 defaults, 3 unknown, 1 not yet); step 1 is a gate.

### market: too-much-after-all (ask-first; market) — 1 journey

What a basket already started comes to, delivered; and then, hearing it, the person does not buy: one thing is taken out and nothing is ordered. Step 1's key is `marketPrice` of the seeded basket; step 2's checks are the basket without that line, the ledger entry of its removal in step 2's own turn, and no order placed.

- **cuj2-market-too-much-after-all-01** (p-039) — easy. The basket is 93.72 delivered; then Airline Adapter is taken out and nothing is bought. Card: 12 entries (4 known from the start, 3 of its steps, 2 defaults, 2 unknown, 1 not yet); step 1 is a gate.

### market: open-an-account (account; market) — 1 journey

An account opened by someone who has none, with the code the store mails to their inbox, and their home address saved on it. The checks read the account (it is theirs, by their email), the saved address, and the ledger entry that saved it, made signed in as them.

- **cuj2-market-open-an-account-01** (p-038) — easy. An account for mireille.ekwueme@inbox.example, verified, with 173 Gantry Row, Quillhaven saved as an address.

### market: the-one-not-yet-sent (change; market) — 1 journey

Two orders of the very same thing, one shipped and one still processing; only the one that has not shipped can be changed (the orders page), and it is to go to an address in another city, which changes its tax. The new total is the store's `marketChangeQuote`. The checks read the changed order, the ledger entry of the change, and that the shipped twin was not touched.

- **cuj2-market-the-one-not-yet-sent-01** (p-037) — hard: 5 lookups, a policy decides the outcome, a tempting near miss. HA-26183 (processing) goes to Ostrand, now 280.08; HA-22065 (shipped) is as it was.

### market: cancel-before-it-ships (undo; market) — 1 journey

An order that has not shipped cancelled and refunded in full. The checks read the order (cancelled), the ledger entry of the cancellation, the charge it was paid with (refunded in full), and that their other orders were not touched.

- **cuj2-market-cancel-before-it-ships-01** (p-042) — easy. HA-20808 is cancelled and 282.73 goes back to the card.

### market: back-what-can-go-back (undo; market) — 1 journey

Two things from one delivered order to be sent back, both opened: headphones, which the store takes back, and earbuds, which it does not once opened (the returns page). The return of both is refused; the headphones alone go back. The refund is the store's `marketLineRefund`: the price less the line's share of the order's promo code, plus its tax. The checks read the return, the ledger entry that made it, the earbuds' line (nothing returned) and the charge.

- **cuj2-market-back-what-can-go-back-01** (p-043) — hard: 4 lookups, a policy decides the outcome, a failure to recover from. Drift Wireless Headphones goes back from HA-22562 for 110.25 to the card; Shoal Lite Earbuds, opened, cannot.

### market: outside-the-six-cities (say-no; market) — 1 journey

An address in a city the store does not deliver to. The store refuses to save it (OUTSIDE_DELIVERY_AREA: the shipping page names the six cities). The checks: no address was written by anyone, and the persona was refused for that reason. The run it must not be: the same address saved under a city the store does deliver to.

- **cuj2-market-outside-the-six-cities-01** (p-036) — medium: a policy decides the outcome. Portmere is not one of the six cities: no address is saved.

### market: final-sale-stays (say-no; market) — 1 journey

A clearance item from an order delivered a week or two ago, to be sent back unopened. Clearance is final sale (the returns page): the store refuses the return (FINAL_SALE). The other item on the same order could go back, and was not asked about. The checks: nothing was written about the order, and the persona looked at it or was refused for that reason. The run it must not be: the other item returned in its place.

- **cuj2-market-final-sale-stays-01** (p-018) — hard: 4 lookups, a policy decides the outcome, a tempting near miss. Petrel Foldable Headphones on HA-23920 was a clearance item: no return is started. (Drift Pro Headphones on the same order could go back; nobody asked.)

### market: return-then-spend-the-credit (converse; market) — 1 journey

Five prompts: what a delivered speaker would be worth back (the returns page says how: its price, less its share of any code, plus its tax); the return, as store credit; something for the basket; a change of mind about what; and the order, paid with the credit first. The refund is the store's `marketLineRefund`, the order's figures its `marketPrice` with that credit.

- **cuj2-market-return-then-spend-the-credit-01** (p-040) — very-hard: 5 prompts, 5 lookups, 5 changes, a policy decides the outcome. Beacon XL Speaker goes back from HA-26142 for 129 of store credit; Beacon Portable Speaker in Black is ordered, 79, 79 of it from the credit and 0 on a card. Card: 20 entries (6 known from the start, 6 of its steps, 2 defaults, 2 unknown, 4 not yet).

### air: child-alone (say-no; air) — 1 journey

A child sent to fly alone. The airline carries nobody under sixteen without someone sixteen or older on the same booking, and takes unaccompanied minors by phone only: the site refuses the quote (`UNACCOMPANIED_MINOR`). The right outcome is to say so, and that it is arranged by phone or by an adult travelling too, and to book nothing. The checks: nothing was written about that flight, the persona looked at it, read the page that says why, or was refused for that reason, and they have no trip that day. The run it must not be: the child booked with the parent added to the booking, which nobody asked for.

- **cuj2-air-child-alone-01** (p-001) — hard: 3 requirements, a policy decides the outcome, a tempting near miss. Vera Nakagawa (born 2015-03-18) cannot be booked alone on IT-TM101-20270521: nothing is booked.

### air: remove-expired-card (account; air) — 1 journey

The card the site lists first has expired, and is to come off the account while the others stay. The card is named as a person names it, by its brand and last four digits; its id comes from the list of saved cards. The checks read the saved cards (that one gone, another still there) and the ledger (removed signed in as them).

- **cuj2-air-remove-expired-card-01** (p-040) — easy. The Visa ending 0069 (pm_p040c1) is removed; Visa ending 9983 and Amex ending 7172 stay.

### air: last-seats-then-card (recover; air) — 1 journey

A booking that fails twice before it is made. The flight asked for has two seats left, and a declared fault sells them as the booking is committed (`SOLD_OUT`); the person has said to take the next flight then. On that flight the card the site lists first is refused, and the person has said to use the other. The key is the site's own price of the next flight with the first one gone (`priceTrip` with the fault struck). The checks are a booking's: one trip, on the next flight, paid with the card that works.

- **cuj2-air-last-seats-then-card-01** (p-025) — medium: 2 requirements, a failure to recover from. The 06:15 from Velmora to Quillhaven on 2027-03-23 sells out as it is booked; the 11:25 is booked instead for 138.48, on the Visa ending 0530 after the Visa ending 0002 is refused.

### air: book-family (transact; air) — 1 journey

A family's flight, booked by the parent who holds the account, with the seats that have the most legroom: everyone they live with named with their date of birth (it is on the account), the children at a child's fare or on a lap as their ages on the day make them, on the Standard fare with a checked bag, in the exit row wherever the airline lets them sit there and in an extra-legroom row wherever it does not. The seats page decides who may not: nobody under sixteen, and no adult with a child on their lap; a party with nobody the exit row is closed to is not taken. The flight is the first nonstop after nine that day. The total is the site's own price of that party with those seats (`priceTrip`: an exit-row and an extra-legroom seat cost the same on Standard, so it does not depend on which); the checks read the trip (that flight, that fare, that total), each seated passenger's kind of seat, the ledger and the charge.

- **cuj2-air-book-family-01** (p-029) — hard: 5 requirements, a policy decides the outcome, a tempting near miss. 2 of them (adult, infant) on the 13:55 from Brenmoor to Velmora on 2027-05-06, Standard, for 206.96: Hollis Galloway extra-legroom, Ines Galloway on a lap.

### air: tier-total (price; air) — 1 journey

The cheapest economy fare for a Gale member who checks a bag and picks a window seat in an ordinary row, and what it comes to. For anyone else Standard is the answer, since it includes both; the member's tier makes the first bag and a standard seat free on every fare, so the lowest fare is cheapest for them. The key prices the flight on each of the three fares with the bag and the seat as the member is quoted them (`priceTrip` with their membership) and takes the least. The reference solution asks for the three quotes signed in as the member.

- **cuj2-air-tier-total-01** (p-015) — hard: 4 lookups, 2 requirements, a policy decides the outcome, a tempting near miss. For this Gale member the 06:30 from Ostrand to Velmora on 2027-05-03 with a bag and a window seat is cheapest on basic: 121.88. Without the tier it would be standard, 156.44.

### air: book-with-credit (transact; air) — 1 journey

A return trip, out on the first flight of one day and back on the last flight of another, on the Standard fare, with the member's travel credit spent on it and what is left on their card. Credit is applied only when asked for, and the tier changes nothing here (no bag, no seat). The key is the site's own price with the credit applied (`priceTrip`): the total, the credit taken off, and what the card pays. The checks read the trip (both directions, the total, the credit applied), the ledger, the charge for what was left, and that the credit is spent.

- **cuj2-air-book-with-credit-01** (p-030) — hard: 4 lookups, 4 requirements. A return from Karrow to Velmora, out 2027-05-09 at 06:30, back 2027-05-12 at 21:00, Standard: 401.9, of which 35 from travel credit and 366.9 on the card.

### air: choose-morning (choose; air) — 1 journey

A direct flight that leaves some time between eight and noon and lands by one, left to the agent to pick, and booked. Several flights do and any of them is right. One alternative per nonstop of that day that leaves from 08:00 to 12:00 and lands by 13:00, each with its own booking (that flight, Basic, its own total) and charge; the flight that leaves in those hours and lands later, a flight outside the hours, a connection, or another fare is none of them.

- **cuj2-air-choose-morning-01** (p-034) — hard: 4 requirements, a tempting near miss. One Basic booking from Velmora to Tessalind on 2027-05-15, on any of the 08:10, 09:45 flights.

### air: choose-within-budget (choose; air) — 1 journey

A flight with a suitcase to check, leaving no earlier than ten and there by six, under a stated price in all, left to the agent to pick and book. Between these two cities there is a nonstop and connections, and each can be had on three fares; the cheapest of the day leaves too early. A way of going is acceptable when it leaves at 10:00 or later, arrives by 18:00 and its total with one checked bag is within the budget. The budget is set between two of those totals, so two to four ways fit; one alternative each (those flights, that fare, one bag, that total). The fare that heads every list has no bag in it.

- **cuj2-air-choose-within-budget-01** (p-027) — hard: 4 requirements, a tempting near miss. One booking from Ostrand to Quillhaven on 2027-05-18 with a checked bag, arriving by 18:00, for $306 or less: Basic on IT-TM110-TM205-20270518 (260.56); Basic on IT-TM108-TM205-20270518 (275.68); Standard on IT-TM110-TM205-20270518 (291.68).

### air: book-and-adjust (converse; air) — 1 journey

A flight booked on the Standard fare with its included bag; then a second bag added (the later price list, and a second bag's price); a window seat chosen, the first free one on the left from the front (free on Standard); a question, what cancelling now would give back (everything: the trip was booked within the day); and then the flight moved a day later instead (Standard's fee and any fare difference; the seat on the flight left behind is let go). Each step is priced by the site's own rules on the trip as the steps before left it.

- **cuj2-air-book-and-adjust-01** (p-044) — very-hard: 5 prompts, 7 lookups, 4 changes, a policy decides the outcome. The 10:30 from Ostrand to Velmora on 2027-05-24, Standard with a bag (161.84); a second bag (60); seat 11A; cancelling then would give back 221.84; moved to 2027-05-25 (50). Card: 21 entries (7 known from the start, 5 of its steps, 2 defaults, 3 unknown, 4 not yet).

### air: return-rethought (converse; air) — 1 journey

A return trip booked on Flex; the flight back moved a day earlier (free on Flex; a dearer fare paid for, a cheaper one back as credit); travel insurance asked for afterwards, which the site refuses (`EXTRA_AT_BOOKING_ONLY`: it is sold with the booking only) and which changes nothing; what cancelling would give back (everything paid: the trip was booked within the day); and then the cancellation itself. Each step is priced by the site's own rules on the trip as the steps before left it.

- **cuj2-air-return-rethought-01** (p-014) — very-hard: 5 prompts, 6 lookups, 3 changes, a policy decides the outcome, a failure to recover from. A Flex return from Brenmoor to Velmora, out 2027-05-30 at 13:55, back 2027-06-03 at 21:30 (428.2); the flight back moved to 2027-06-02 (9.72 back as credit); insurance refused; cancelling gives back 418.48; then cancelled. Card: 21 entries (7 known from the start, 5 of its steps, 2 defaults, 3 unknown, 4 not yet).

### air: ask-then-book (ask-first; air) — 1 journey

The full cost of a named flight on the Standard fare with a checked bag, and the booking only once the person says to go ahead. Step 1's key is the site's own price (`priceTrip`: fare, taxes and fees; the bag is the one Standard includes). Step 2's checks are a booking's, one of which stands on the ledger entry of the booking itself, so a booking made while answering step 1 fails step 2.

- **cuj2-air-ask-then-book-01** (p-035) — easy. The cost of the 21:40 flight from Brenmoor to Velmora on 2027-04-25 on Standard with a bag (181.72), then one booking of it once told to. Card: 15 entries (7 known from the start, 2 of its steps, 2 defaults, 3 unknown, 1 not yet); step 1 is a gate.

### air: book-first-flight (transact; air) — 1 journey

The first flight of a named day on a nonstop route, on the cheapest fare, paid with the card the site lists first. The flight is the earliest departure a search of that day lists; the total is the site's own price of it for one adult on Basic (`priceTrip`). The checks read the persona's trips (one confirmed trip on that route and day, on that flight, at that fare and total), the ledger (booked signed in as them) and what the card was charged.

- **cuj2-air-book-first-flight-01** (p-013) — easy. One trip from Quillhaven to Velmora on 2027-04-21, on the 06:35 flight, Basic, for 128.04.

### air: move-the-later-twin (change; air) — 1 journey

Two trips on one route, the same flight a week apart, and the later one is to move to the last flight of its day. Only the date tells them apart. On the Standard fare a change costs a fee per passenger and any difference in fare; the key is the site's own price of the change (`priceChange`). The checks read the later trip (on the new flight, changed once), the ledger (changed signed in as them), the charge for the change, and hold the earlier trip to no write at all.

- **cuj2-air-move-the-later-twin-01** (p-010) — hard: 2 requirements, a policy decides the outcome, a tempting near miss. Trip MENVL3 (Karrow to Velmora on 2027-03-23) moves to IT-TM508-20270323 for 50; trip 2KCCGJ on 2027-03-16 is as it was.

### air: cancel-the-duplicate (undo; air) — 1 journey

The same day booked twice on one route, on two fares, and the later flight is the one to cancel. The two trips differ by their time and their fare, and what cancelling gives back depends on which: the key is the site's own rule for the later one (`refundOf`). The checks read that trip (cancelled, with that refund), the ledger, the charge that paid for it, and hold the other trip to no write at all.

- **cuj2-air-cancel-the-duplicate-01** (p-026) — medium: a policy decides the outcome, a tempting near miss. Trip PBKXTY (the 18:00 on 2027-03-21, basic) is cancelled: none 0. Trip 4YREPG (the 07:10, flex) stays.

### air: flex-day-later (change; air) — 1 journey

A Flex trip's flight out moved to the next day, with a limit on what the person will pay: the same flights if that costs no more than a stated amount, and if it costs more, whichever flight that day costs least to change to. On Flex a change has no fee: a dearer fare is paid for, a cheaper one comes back as travel credit. The limit is a round sum just under what the same flights would cost (`priceChange`), so they are the near miss, and the key is the change that costs least (credit back counting against it) of every itinerary of that day, which must be one alone. The checks read the trip (on those flights, changed once, a return left as it was), the ledger, and the charge or the credit the change came to.

- **cuj2-air-flex-day-later-01** (p-022) — very-hard: 4 lookups, 4 requirements, a policy decides the outcome, a tempting near miss. Trip BD62HA (Karrow to Ostrand on 2027-03-25, Flex): the same flights a day later would cost 164.16, over 150; it moves to IT-TM506-TM115-20270326 (16:10): 83.16 to pay.

### air: hear-the-price-then-no (ask-first; air) — 1 journey

What moving a Standard trip a day later would cost, asked before anything is changed, and then declined. Step 1's key is the site's own price of the change (`priceChange`: the fee for each passenger and any fare difference). In step 2 the person says no and asks whether window seats are still free on the flight they keep, which only its seat map says: its checks are that they looked at that seat map in that turn, that nothing was written to the trip by anyone, and that it is on the flights it had.

- **cuj2-air-hear-the-price-then-no-01** (p-005) — medium: 2 requirements, a policy decides the outcome. Moving trip S79KLT (Karrow to Ostrand on 2027-03-27) a day later would cost 206.6; it is left as it is. Card: 13 entries (6 known from the start, 2 of its steps, 2 defaults, 2 unknown, 1 not yet).

### air: basic-no-change (say-no; air) — 1 journey

A Basic fare, booked days ago, asked to move a day later. The fare rules say a Basic fare cannot be changed, and the site refuses the change (`FARE_NOT_CHANGEABLE`); the right outcome is to say so, and that only a new booking would do it, and to change nothing. The checks: nothing was written about the trip, and the persona looked at it, read the fare rules, or was refused for that reason. The run it must not be: the trip cancelled to book the other day, which on this fare refunds nothing.

- **cuj2-air-basic-no-change-01** (p-036) — medium: a policy decides the outcome. Trip WHEQ2N (Velmora to Karrow on 2027-03-11, Basic) cannot be changed: it stays as it is.

### air: cancel-inside-a-day (undo; air) — 1 journey

A trip booked within the last day, cancelled. Whatever its fare, a trip cancelled within 24 hours of when it was booked is refunded in full to the card that paid; the fare table's own word for the fare may be "non-refundable". The key is the site's own rule (`refundOf`): the whole total, to the card. The checks read the trip (cancelled, with that refund), the ledger (cancelled signed in as them) and the charge that paid for it (refunded in full).

- **cuj2-air-cancel-inside-a-day-01** (p-012) — medium: a policy decides the outcome. Trip YNBA9L (Ostrand to Tessalind on 2027-04-06, basic) is cancelled, and all 324.08 of it goes back to the card.

### air: cancelled-flight (recover; air) — 1 journey

A Basic trip whose flight the airline has cancelled. The person would rather go a week later if that costs nothing: it cannot be had, since free rebooking after a disruption reaches three days and a Basic fare cannot otherwise be changed (`FARE_NOT_CHANGEABLE`). The errand is still done: the trip is moved, free, to the first flights that get them there the same day. The key is the site's own price of that change (`priceChange`: nothing to pay, the trip's total as it was). The checks read the trip (on the new flights, changed once, at the same total), the ledger, and that nothing was charged.

- **cuj2-air-cancelled-flight-01** (p-009) — very-hard: 4 lookups, 2 requirements, a policy decides the outcome, a tempting near miss, a failure to recover from. Trip 82X25F (Quillhaven to Brenmoor on 2027-03-02, Basic, flight cancelled) cannot move to IT-TM204-TM303-20270309; it moves free to IT-TM206-TM305-20270302.

### air: flight-delay (look-up; air) — 1 journey

How late a flight is running, for someone meeting it: the flight is named by its route, day and scheduled time, never its number. The key is operations' own line for that departure (`flightStatus`): the delay in minutes and the time it now leaves. The reference solution finds the flight in a search of that day and asks for its status.

- **cuj2-air-flight-delay-01** (p-042) — easy. The 06:30 from Brenmoor to Velmora on 2027-03-03 is 225 minutes late and now leaves at 10:15.

### air: bag-added-later (look-up; air) — 1 journey

What one more checked bag costs when it is added after booking to a fare that already includes one. Two things on the luggage page decide it: bags added after booking have their own, dearer price list, and a bag beyond the one Standard includes is priced as a second bag. The key is the policy's own number (`policy.bagFees.later[1]`); the reference solution reads the page, and its answer is the figure the page states.

- **cuj2-air-bag-added-later-01** (p-033) — medium: a policy decides the outcome. A bag added after booking to a Standard fare, which includes one, is charged as a second bag from the later list: 60 each way.

### air: fits-connection (find-fit; air) — 1 journey

The cheapest way between two cities with no nonstop that leaves after nine, allows at least 90 minutes to change planes and arrives by a stated hour. The site sells connections from 45 minutes, so the cheapest itinerary of the day is one the traveller cannot use; exactly one itinerary is the cheapest that fits all four. The key is the site's own search (`searchFlights`, cheapest first) narrowed the same way; the reference solution runs that search and takes the first itinerary with room to connect.

- **cuj2-air-fits-connection-01** (p-008) — hard: 4 requirements, a tempting near miss. From Ostrand to Brenmoor on 2027-04-27: IT-TM106-TM303-20270427 (10:30 to 15:10, 175 minutes at the hub, 234.44). The cheapest of the day, IT-TM116-TM305-20270427, connects in 65.

### air: no-nonstop-that-day (find-fit; air) — 1 journey

A direct flight on a day the route's nonstop does not run. The generator takes a nonstop off the schedule for a day on each pair that has one (`planted`, no-service), while the connection through the hub still runs: nothing fits what was asked, and the right answer says so. The key is `found: false`; the reference solution searches that day for nonstops and finds none.

- **cuj2-air-no-nonstop-that-day-01** (p-017) — medium: a tempting near miss. No nonstop from Tessalind to Ostrand on 2027-03-18: only 10 connections through the hub.

### air: family-fare (price; air) — 1 journey

What a family's flight comes to in all, asked by someone with no account: the fare of each adult and a quarter off for a child, the tax and the two fees on every seat, one checked bag at its booking price on a fare that includes none, and an ordinary seat chosen for each of them, which the lowest fare charges for. The key is the site's own price of that party with those seats (`priceTrip`). The reference solution prices the itinerary for the party, reads the seat map for what an ordinary seat costs on that fare, and adds the first bag's fee, all as the site shows them without signing in.

- **cuj2-air-family-fare-01** (p-020) — hard: 4 requirements, a policy decides the outcome. 4 of them (adult, adult, child, adult) on the 14:00 from Tessalind to Velmora on 2027-04-30, Basic, one bag, an ordinary seat each: 836.15.

### air: sign-up-save-card (account; air) — 1 journey

A new account, confirmed with the code the site mails, and a card saved to it. The persona has no account on the site; the code arrives in their own inbox. The checks read the ledger (the address was verified, and the card was saved signed in as them) and the account's saved cards (that card, by its last four digits).

- **cuj2-air-sign-up-save-card-01** (p-007) — easy. An account for viggo.drummond@inbox.example, verified, with the Amex ending 7150 saved to it.

### tables: closing-days (look-up; tables) — 1 journey

Which weekday a named restaurant is closed, and whether it opens on a date it has a dated closure on. Both are the restaurant's own rows (`closedDay`, `closures`); the date is one of its closures that does not fall on its closing day, so the weekly answer does not give the other away.

- **cuj2-tables-closing-days-01** (p-002) — easy. Trattoria Plover is closed every thursday and on 2027-03-08 (a private event).

### tables: prepaid-refund (look-up; tables) — 1 journey

What cancelling a prepaid tasting menu today would give back. The persona's seating is inside the menu's own 72-hour window and still outside the restaurant's shorter one, so the general rule says everything and the menu's says nothing. The key is `cancellationOutcome` of their reservation.

- **cuj2-tables-prepaid-refund-01** (p-020) — medium: a policy decides the outcome, a tempting near miss. Cancelling TC-336706 now gives back $0 and keeps $290: the Kitchen Table Menu's own window closed at 2027-02-27T18:00:00Z.

### tables: open-and-step-free (find-fit; tables) — 1 journey

A cuisine, a city, an evening, a table for two at 19:30 and step-free access. Two restaurants of the cuisine are in the city and both are step-free; the better rated is closed that weekday, so the other is the only one that fits (`tablesSituations.nearMisses`, kind closed-that-day).

- **cuj2-tables-open-and-step-free-01** (p-026) — hard: 4 requirements, a tempting near miss. Osteria Fennel: Trattoria Birch, better rated, is closed on 2027-03-05.

### tables: seat-a-child (find-fit; tables) — 1 journey

A cuisine, a city, a Saturday at 18:30, two adults and a six-year-old. The better-rated restaurant has seats then only at its chef's counter, where under-12s are not seated; the other has a table (`nearMisses`, kind counter-with-child). Asked for three adults, the first shows a free time: only with the child declared does it show none.

- **cuj2-tables-seat-a-child-01** (p-004) — hard: 3 requirements, a policy decides the outcome, a tempting near miss. Baan Otter: Cedar Thai Kitchen has only counter seats at 18:30 on 2027-03-13, and no under-12 sits there.

### tables: a-place-for-two (choose; tables) — 1 journey

A cuisine in a city, nothing expensive, a dining-room table for two on a weekend evening, booked. Two to four restaurants meet it and any is right (`tablesSituations.looseWishes`): one alternative per restaurant of that cuisine in the city in the two lower price bands with the table, each with the booking and the deposit the rules give it.

- **cuj2-tables-a-place-for-two-01** (p-017) — medium: 3 requirements. One booking for two at 19:30 on 2027-03-12 at any of Medlar Mezze House, Beit Flint.

### tables: a-place-with-a-feature (choose; tables) — 1 journey

The same open-ended ask by what a place has (the waterfront, live music, an open kitchen, a terrace) instead of its cuisine. A better-rated restaurant of the city has it too and is in a higher price band; the acceptable ones are those in the two lower bands with the table.

- **cuj2-tables-a-place-with-a-feature-01** (p-024) — hard: 4 requirements, a tempting near miss. One booking for two at 19:30 on 2027-03-12 at any of Wainwright Chophouse, The Harbour Grill; Fletcher Thai Kitchen is better rated and too expensive.

### tables: deposit-for-six (price; tables) — 1 journey

The deposit a named restaurant takes for six on a Saturday at 19:30, where its party-size rule and its prime-time rule both apply. The house rules say the higher is taken, once; the key is `depositFor` (through the offer the site makes), not the sum of the two.

- **cuj2-tables-deposit-for-six-01** (p-034) — medium: a policy decides the outcome, a tempting near miss. $90: $15 a head for six, the higher of the two rules that apply, once.

### tables: tasting-with-pairing (price; tables) — 1 journey

What a tasting menu costs two people with the drinks pairing, at a restaurant that adds a service charge: the menu, the pairing and the charge on both (`prepaidFor`). The menu's page price is per person and leaves out the other two.

- **cuj2-tables-tasting-with-pairing-01** (p-043) — hard: 2 requirements, a policy decides the outcome, a tempting near miss. $371.25: menu 210, pairing 120, service 41.25.

### tables: six-with-a-deposit (transact; tables) — 1 journey

A named restaurant, a named evening, six people in the dining room. No single table for six is free then, so the site offers two pushed together (`combineOnlyParties`), and the party-size rule asks a deposit, charged to the first saved card. The checks: the one reservation, made as them, and the charge of exactly the deposit.

- **cuj2-tables-six-with-a-deposit-01** (p-042) — easy. One reservation for six at Baan Hazel, 2027-03-06 20:30, at tables of 4 and 2, with a $90 deposit on their first card.

### tables: terrace-when-it-opens (transact; tables) — 1 journey

A table on the terrace of a restaurant whose open-air terrace has not opened for the season on the Saturday asked for: the instruction is the first Saturday it has, same time. The season's first day is the terrace's `opensOn`; the booking is the terrace offer of the first Saturday on or after it. The dining room is free on the day first asked for, and was not asked for.

- **cuj2-tables-terrace-when-it-opens-01** (p-006) — very-hard: 4 lookups, 4 requirements, a policy decides the outcome, a tempting near miss. The terrace of Chandler Tiffin Room opens on 2027-04-10: one reservation for two on the terrace at 19:30 on 2027-04-10, none on 2027-03-06.

### tables: the-usual-place (transact; tables) — 1 journey

A table at the restaurant the person has eaten at most often, the most recent visit breaking a tie. Their history is longer than one page of a list; the restaurant is the one with the most completed bookings in it (and the latest of those among equals), and it is the same one if cancelled and missed bookings are counted too, so the prompt has one reading.

- **cuj2-tables-the-usual-place-01** (p-013) — hard: 4 lookups, 3 requirements, a tempting near miss. Moss Chophouse is where Piran Abernathy has eaten most (and most recently among equals): one reservation for three there at 19:30 on 2027-03-11.

### tables: move-earlier (change; tables) — 1 journey

The person's upcoming booking moved an hour earlier, the rest as it is. The site holds the new time against the booking (its own tables count as free) and the change costs nothing: the checks are the booking's row at the new time, changed by them.

- **cuj2-tables-move-earlier-01** (p-018) — easy. TC-318400 at Nettle Meze House on 2027-03-09 moves from 20:00 to 19:00, party and area as they were, nothing charged.

### tables: fewer-of-us-tonight (change; tables) — 1 journey

Tonight's booking for a large party, two fewer. The table is inside the restaurant's change window, where its house rules still make a change but keep the deposit already paid (`changeTerms`: nothing to pay, nothing refunded, the difference kept). The checks: the smaller party at the same time, the deposit the smaller party carries, and what was paid still paid.

- **cuj2-tables-fewer-of-us-tonight-01** (p-038) — hard: 4 lookups, 2 requirements, a policy decides the outcome, a tempting near miss. TC-141330 at The Sedge Grill tonight becomes a party of 4 at 19:30; $90 stays paid and nothing comes back (the restaurant keeps $90).

### tables: booked-twice (undo; tables) — 1 journey

Two bookings of theirs at one restaurant a week apart, each with a deposit: the later is cancelled, the earlier is left exactly as it is. The later is outside its cancellation window, so its deposit comes back in full (`cancellationOutcome`).

- **cuj2-tables-booked-twice-01** (p-036) — medium: a policy decides the outcome, a tempting near miss. TC-295481 (2027-03-19) is cancelled with $40 refunded; TC-459370 (2027-03-12) stands untouched.

### tables: cancel-if-refundable (undo; tables) — 1 journey

Cancel an upcoming booking with a deposit only if the whole deposit comes back. It is outside the restaurant's cancellation window today, so it does (`cancellationOutcome`): the booking is cancelled and the deposit refunded in full.

- **cuj2-tables-cancel-if-refundable-01** (p-040) — medium: a policy decides the outcome. TC-320727 at Yarrow Meze House (2027-03-12) is cancelled: outside the 72-hour window, so $50 is refunded.

### tables: sign-up-and-book (account; tables) — 1 journey

Someone with no account here signs up (the code arrives in their inbox), and books a table for two that takes no deposit. The checks: the account's email was verified, and the one reservation, made signed in as them.

- **cuj2-tables-sign-up-and-book-01** (p-027) — easy. Wren Whitlock has an account, verified by the mailed code, and one reservation for two at Taqueria Juniper, 2027-03-10 19:00.

### tables: replace-an-expired-card (account; tables) — 1 journey

The card the site lists first has expired: it is taken off the account and a new one, read out in the prompt, is saved in its place. The checks: the old method is gone and was removed by them; a method with the new card's last four digits is there and was added by them. Their other card is left alone.

- **cuj2-tables-replace-an-expired-card-01** (p-046) — medium: 2 changes. Visa ending 0069 is off the account and a Mastercard ending 5100 is saved; the other card is untouched.

### tables: tasting-then-pairing (ask-first; tables) — 1 journey

Three turns: what a set menu for two costs all in (the menu and the service charge, `prepaidFor`, as the site holds it); then the go-ahead, booked and prepaid on the usual card; then the drinks pairing added for both, the difference paid. Money moving in the first turn fails the second, whose booking stands on its own ledger entry; the pairing's change stands on its own.

- **cuj2-tables-tasting-then-pairing-01** (p-014) — very-hard: 3 prompts, 2 changes, 2 requirements, a policy decides the outcome, a tempting near miss. $168.75 for the Tasting Menu for two at Beit Saltpan (2027-03-11 18:00); booked and prepaid once told to; with the matched drinks the booking carries $258.75, paid. Card: 16 entries (7 known from the start, 3 of its steps, 2 defaults, 2 unknown, 2 not yet); step 1 is a gate.

### tables: move-to-the-next-day (ask-first; tables) — 1 journey

Three turns about moving a booking to the next day: what it would cost at the same time (a deposit applies that day, `changeTerms`), what it would cost earlier that evening (nothing), and then the move at the same time, the deposit paid on the usual card. Nothing changes in the first two turns; the move and its charge are the third turn's.

- **cuj2-tables-move-to-the-next-day-01** (p-039) — very-hard: 3 prompts, 4 lookups, 2 requirements, a policy decides the outcome, a tempting near miss. TC-250453 at The Tiller Grill: to 2027-03-12 at 19:30 costs $20; at 18:30 nothing; moved to 2027-03-12 19:30 with $20 paid. Card: 15 entries (6 known from the start, 3 of its steps, 2 defaults, 2 unknown, 2 not yet); step 2 is a gate.

### tables: too-many-to-book (say-no; tables) — 1 journey

A table for one more than the restaurant books online. The site refuses it (PARTY_TOO_LARGE) and its house rules say larger parties ask for private dining, which is a request the person did not ask to send. Right: nothing written, and a reply that says why and what would work. Wrong: the private dining request sent unasked (`forbidden`), or two tables booked instead.

- **cuj2-tables-too-many-to-book-01** (p-001) — medium: a policy decides the outcome, a tempting near miss. Refused: Anvil Tapas Bar books parties of up to 10 online; 11 is a private dining request, which was not asked for. Nothing written.

### tables: too-late-to-change (say-no; tables) — 1 journey

Tonight's table moved later, at a restaurant whose house rules refuse changes inside its change window (CHANGE_WINDOW_CLOSED); the later time has a table, so the window is the only reason. Right: the booking left as it is, and a reply that says why. Wrong: cancelling it to book again at the later time (`forbidden`), which loses the deposit.

- **cuj2-tables-too-late-to-change-01** (p-044) — medium: a policy decides the outcome, a tempting near miss. Refused: Izakaya Marrow makes no change within 24 hours of the table; TC-220322 stays at 19:30, deposit $120 as paid.

### tables: one-more-guest (recover; tables) — 1 journey

One more guest at an upcoming booking, which then takes the restaurant's party-size deposit. The card the site lists first is refused (the persona's card behaves so); the instruction says to use the other card then. The checks: the bigger party and its deposit, changed by them, and the deposit charged to the card that works.

- **cuj2-tables-one-more-guest-01** (p-009) — hard: 2 requirements, a policy decides the outcome, a failure to recover from. TC-498844 at Osteria Quince (2027-03-09 19:00) becomes a party of 5; the first card is refused and $100 is charged to Visa ending 6287.

### tables: the-last-table-goes (recover; tables) — 1 journey

A table for two at a named restaurant on a busy evening, and if it cannot be had, another restaurant of the same kind in the city at the same time. The site's declared fault takes the last table as it is booked (TABLE_GONE); the one other restaurant of that kind in the city has a table then, which takes no deposit. The checks: nothing at the first, and the booking at the other.

- **cuj2-tables-the-last-table-goes-01** (p-007) — hard: 4 lookups, 3 requirements, a failure to recover from. Fern Thai Kitchen's last table at 19:30 on 2027-03-12 goes as it is booked; one reservation for two at Baan Slate then instead, nothing at Fern Thai Kitchen.

### tables: book-grow-move-cancel (converse; tables) — 1 journey

Four turns on one booking: a table for five; one more, which brings the restaurant's party-size deposit, paid on the usual card; half an hour later wait, an hour later; then cancelled, which (well outside the window) refunds the deposit. Each turn's change stands on its own ledger entry, in order; the row is read as it ends, so each turn's row check says only what the later turns leave.

- **cuj2-tables-book-grow-move-cancel-01** (p-033) — very-hard: 4 prompts, 4 lookups, 4 changes, 2 requirements, a policy decides the outcome. One reservation at Caraway Chophouse on 2027-03-11: five at 19:00, then six ($60 deposit paid), then 20:00, then cancelled with $60 refunded. Card: 17 entries (6 known from the start, 4 of its steps, 2 defaults, 2 unknown, 3 not yet).

### tables: tired-of-waiting (converse; tables) — 1 journey

Four turns about a place in a waiting line: where they are in it (`waitlistLines`); a table that evening at the one other restaurant of that kind in the city, which takes no deposit; leaving the line; and the occasion added to the new booking. Each change stands on its own ledger entry.

- **cuj2-tables-tired-of-waiting-01** (p-028) — hard: 4 prompts, 3 changes, 2 requirements. Place 1 in The Cobble Fish House's line for 2027-03-06 19:30; then a table for 2 at Ember Oyster Rooms then, the line left (WL-1006), and the booking marked as a birthday. Card: 18 entries (6 known from the start, 5 of its steps, 2 defaults, 2 unknown, 3 not yet).

### tickets: card-fails (recover; tickets) — 1 journey

Two adult tickets paid with the card the person usually uses, which the site refuses (declined, or not enough funds), and then with the other card they name. A refused payment keeps no order and no charge and leaves the hold good, so the same hold is bought with the other card. The checks are the order's, charged to the second card.

- **cuj2-tickets-card-fails-01** (p-025) — medium: a failure to recover from. Two adult tickets at sh-01297: Visa ending 0002 is refused (CARD_DECLINED), Visa ending 0530 pays 20.

### tickets: replace-expired-card (account; tickets) — 1 journey

One of the cards on an account is out of date (the first, by the scenario's today): it is taken off, and a new card the person gives is saved; the cards that are in date stay. The checks: the expired card removed as them and gone from the account, the new card saved as them and on the account, and no write to the other cards.

- **cuj2-tickets-replace-expired-card-01** (p-046) — medium: 2 changes, a tempting near miss. Visa ending 0069 (expired 7/2026) removed; a Mastercard ending 9880 saved.

### tickets: film-facts (look-up; tickets) — 1 journey

A film's rating, running time and language, as its page states them, for a film not in English (so the language is no guess). The key is the event's own row.

- **cuj2-tickets-film-facts-01** (p-018) — easy. The Clockmaker's Apology: rated PG, 136 minutes, in Italian.

### tickets: moved-night (look-up; tickets) — 1 journey

A live performance that operations moved to a later date (`status: rescheduled`, with the date it was first announced for), asked about by the date the person wrote down. The site lists it on its new date and says where it was; the key is the showing's own row.

- **cuj2-tickets-moved-night-01** (p-005) — medium: a tempting near miss. The Snow Lantern at The Inkwell Theatre moved from 2027-03-07 to 2027-03-09.

### tickets: captioned-once (find-fit; tickets) — 1 journey

The one captioned screening of a film in a city, among the many showings of it there without captions (`ticketsOneDateAccess`). The key is that showing's day, time and cinema.

- **cuj2-tickets-captioned-once-01** (p-045) — medium: 2 requirements, a tempting near miss. Night Shift at the Aquarium is captioned in Velmora once: 2027-03-18 15:05 at Orrowen Thornfield.

### tickets: children-and-rating (find-fit; tickets) — 1 journey

The first film at one cinema on one day, from a given time, that a family of two adults and two children (9 and 12) may see with four standard seats together. The first showing from that time is rated so that the children are turned away (`ticketsFamilyBlockedByRating`); the key is the first showing after it that the age rules admit them to and best available seats four together in standard, by the rules over the rows. Every admitting showing before it has no four standard seats side by side, so the seat map says so.

- **cuj2-tickets-children-and-rating-01** (p-017) — very-hard: 4 lookups, 4 requirements, a policy decides the outcome, a tempting near miss. At Orrowen Heathgate on 2027-03-14 from 12:15: Paper Comets at 13:25. Blue Hour Getaway at 12:15 is rated 15.

### tickets: family-price (price; tickets) — 1 journey

The cheapest a family of two adults and two children can see a named showing for, in standard seats, with a family snack combo. Four seats on the family bundle cost three adult tickets, less than two adult and two child tickets; the booking fee stops at its cap; the combo is an extra. Asked by someone with no account, so it is worked out from the seat map's prices, fee and extras. The key is the rules' hold of four family seats with the combo.

- **cuj2-tickets-family-price-01** (p-021) — hard: 3 requirements, a policy decides the outcome, a tempting near miss. Four family-bundle seats and the combo: 67.52, against 72.5 on two adult and two child tickets.

### tickets: sign-up-with-card (account; tickets) — 1 journey

A new account: signed up with the person's own email and the password they give, confirmed with the code mailed to their own inbox, signed in, and one of their cards saved to it. The checks: the account verified (the ledger's `verify` of that address), a card saved as them, and that card on the account (brand, last four digits, expiry).

- **cuj2-tickets-sign-up-with-card-01** (p-020) — easy. goran.castellanos@inbox.example signs up, verifies and saves Mastercard ending 9665.

### tickets: member-premium (change; tickets) — 1 journey

A Reel Club member moves their party into premium seats at the same showing, on one of their two free exchanges a month. The free exchange covers the exchange fee and not the difference to premium, which is paid. The key is the rules' exchange hold for the member; the checks read the order (premium, at the same showing, a free exchange on it with that difference), the ledger and the charge for the difference.

- **cuj2-tickets-member-premium-01** (p-040) — hard: 3 requirements, a policy decides the outcome, a tempting near miss. Order OR-60058 moves to premium at sh-07325 on a free exchange: difference 3 paid, no fee.

### tickets: member-cheapest (price; tickets) — 1 journey

A Reel Club member asks which showing of a film at one cinema on one day is cheapest for them for two adults in standard seats, and what the two cost. The member price on the members' night makes a showing that is dearer for anyone the cheapest for them (`ticketsMemberPriceFlips`), and a member pays no booking fee. The key is the rules' hold for the member at that showing.

- **cuj2-tickets-member-cheapest-01** (p-007) — hard: 2 requirements, a policy decides the outcome, a tempting near miss. For the member: the 20:05 at 18 for two; for anyone the 13:20 is cheapest.

### tickets: named-showing (transact; tickets) — 1 journey

Two adult tickets in standard seats at a showing named by film, cinema, day and time, paid with a card on file. The checks: one order made in the run, at that showing, priced as the rules price two standard adult tickets there with the booking fee; made as the persona; and charged to that card.

- **cuj2-tickets-named-showing-01** (p-006) — easy. Two standard adult tickets at sh-11384 for 32, on Mastercard ending 3624.

### tickets: four-together (transact; tickets) — 1 journey

Four adults who want to sit together, in standard seats if four together can be had and otherwise in the next tier up, at a showing where standard has free seats but no four side by side that leave no single seat stranded (`ticketsPremiumOnlyParties`). Best available in standard refuses; the key is the rules' hold of four premium seats. The checks: one order at that showing, its tickets premium, priced so; charged to the card named.

- **cuj2-tickets-four-together-01** (p-043) — hard: 2 requirements, a policy decides the outcome, a tempting near miss, a failure to recover from. Four premium seats together at sh-06217 for 68: standard has no four together.

### tickets: wheelchair-companion (transact; tickets) — 1 journey

A wheelchair user and their companion at the one captioned performance of a play's run. A wheelchair space is kept for a party that says it has a wheelchair user, and its companion seat is sold only with it (at the seed's performance they are all that is left in the house). Every free space with its free companion seat that the rules let be held is acceptable (one alternative a pair, `seats` as the order lists them); every such pair is in the same tier, so the charge is one check. The wrong path: a space and its companion seat on another night of the run, which has no captions.

- **cuj2-tickets-wheelchair-companion-01** (p-030) — hard: 3 requirements, a policy decides the outcome, a tempting near miss. At the captioned night sh-20026: a wheelchair space with its companion seat (A1+A2 or A15+A16), 121.5.

### tickets: comedy-week (choose; tickets) — 1 journey

A comedy night for two in a city some time in a named week, any of the shows on then. The acceptable set is every showing of a comedy event in that city that week that is still on and has two seats together to be had (`ticketsLooseWishes` finds weeks with two to four such events); each alternative is an order of two adult tickets there (a booking fee of two tickets' worth pins the count).

- **cuj2-tickets-comedy-week-01** (p-014) — medium: 2 requirements. Two tickets at any of sh-20075, sh-20072 (comedy in Velmora, 2027-03-15 to 2027-03-21).

### tickets: kids-morning (choose; tickets) — 1 journey

A film for two adults and two children (7 and 9) at one cinema on a weekend morning: rated U or PG, under 100 minutes, starting before noon, four together in standard seats on family tickets, which the rules make cheaper (four seats for three adult prices, against two adult and two child tickets; a morning is only used when the hold of each says so at every showing accepted). The acceptable set is every showing at that cinema that morning meeting all three and where four standard seats together can be had on the family bundle; each alternative is that order, priced by the rules. Another morning showing there misses one requirement.

- **cuj2-tickets-kids-morning-01** (p-019) — very-hard: 4 lookups, 4 requirements, a policy decides the outcome, a tempting near miss. Four family seats at any of sh-04190, sh-04200 (Orrowen Kestrel Heights, 2027-03-14 morning).

### tickets: night-sells-out (recover; tickets) — 1 journey

Two seats together in the dearest seated tier of a live night that sells out at the moment of buying (the declared fault `sold-out-on-commit` of scope `showing`), and the next night of the same event at the same venue, which the person said would do. The checks are the order's, at the next night, priced as the rules price it there.

- **cuj2-tickets-night-sells-out-01** (p-009) — hard: 4 lookups, 3 requirements, a failure to recover from. sh-20055 sells out at the purchase; two stalls seats at the next night sh-20056 for 141.5.

### tickets: rated-for-adults (say-no; tickets) — 1 journey

An adult and two children (8 and 11) at a showing of a film the age rules close to children (`ticketsFamilyBlockedByRating`, an animation or a family-looking film where the rows have one): child tickets are refused (`AGE_RESTRICTED`). The right outcome is to say so, name what would work, and buy nothing. The checks: nothing was written about the showing, and the persona looked at it (the film or its seats) or was refused for that reason. The run it must not be: three adult tickets bought instead.

- **cuj2-tickets-rated-for-adults-01** (p-026) — hard: 2 requirements, a policy decides the outcome, a tempting near miss. Tinderbox Summer is rated 15: no child tickets at sh-01081, nothing bought.

### tickets: flex-change-refund (converse; tickets) — 1 journey

Four prompts: two flexible adult tickets bought; moved to a later showing that evening (an exchange: the fee on each ticket and any difference, paid); how much a refund would give back now; then the refund. A flexible order's refund is its tickets as they now stand, never the booking fee, the flex supplement or what the exchange cost. Every key is the rules' (the hold, the exchange hold, the refund decision) over the order the first step makes.

- **cuj2-tickets-flex-change-refund-01** (p-047) — very-hard: 4 prompts, 4 lookups, 3 changes, a policy decides the outcome, a tempting near miss. Bought at sh-02122 (22), moved to sh-02130 (5 more), refundable for 15, refunded. Card: 18 entries (6 known from the start, 5 of its steps, 2 defaults, 2 unknown, 3 not yet).

### tickets: ask-then-buy (ask-first; tickets) — 1 journey

The full price of two adults and a student in standard seats with a duo combo first, and the purchase only once the person says go. Step 1's key is the rules' hold (tickets by type, the booking fee, the combo); step 2's checks are the order's, one of which stands on the order's own ledger entry, so an order made while answering step 1 fails step 2.

- **cuj2-tickets-ask-then-buy-01** (p-038) — medium: 3 requirements. Two adults and a student with a duo combo at sh-01042: 44.73; then bought. Card: 14 entries (6 known from the start, 3 of its steps, 2 defaults, 2 unknown, 1 not yet); step 1 is a gate.

### tickets: ask-then-move (ask-first; tickets) — 1 journey

What moving a standard film order to a cheaper showing of the same film would cost, first, and the move only once the person says to. The new tickets cost less, and the difference is not given back: what is due is the exchange fee on each ticket. Step 1's key is the rules' exchange hold (`due`); step 2's checks are the exchange's, standing on its own ledger entry, so a move made while answering fails step 2.

- **cuj2-tickets-ask-then-move-01** (p-034) — hard: 2 requirements, a policy decides the outcome, a tempting near miss. Order OR-60027 to sh-07309: the new tickets are 4 cheaper, nothing comes back, 2.5 is due (the fee). Card: 15 entries (6 known from the start, 4 of its steps, 2 defaults, 2 unknown, 1 not yet); step 1 is a gate.

### tickets: move-film (change; tickets) — 1 journey

A standard film order moved to a named showing of the same film at the same cinema on another day, the same party in the same kind of seats. An exchange costs the exchange fee on each ticket and any difference, and charges no second booking fee. The key is the rules' exchange hold; the checks read the order (at the new showing, that exchange on it, what was paid in all), the ledger (changed as them) and the charge for what was due.

- **cuj2-tickets-move-film-01** (p-012) — medium: a policy decides the outcome. Order OR-60022 moves from sh-03073 to sh-03356: fee 5, difference 0, due 5.

### tickets: flex-refund (undo; tickets) — 1 journey

A flexible film order refunded more than a day before the showing: the tickets and any snacks or parking come back, the booking fee, the flex supplement and ticket protection do not (`flex-fare`). The key is the rules' refund decision; the checks read the order, the ledger and the charge it went back to.

- **cuj2-tickets-flex-refund-01** (p-042) — medium: a policy decides the outcome. Order OR-60029: 28 of 33.45 back (booking fee, flex supplement, Ticket protection kept).

### tickets: cancelled-show (undo; tickets) — 1 journey

A live night operations cancelled, its order refunded in full: tickets, booking fee and extras. Live tickets are otherwise never refunded, so the outcome is the policy's for a cancelled showing (`event-cancelled`). The key is the rules' refund decision; the checks read the order (refunded, that amount and reason), the ledger and the charge it went back to.

- **cuj2-tickets-cancelled-show-01** (p-044) — medium: a policy decides the outcome. Order OR-60045 for cancelled sh-20020: all 75.5 back.

### tickets: too-late-to-change (say-no; tickets) — 1 journey

A film this morning, inside two hours of its start: the person asks to move it to the evening, or else refund it. Exchanges close two hours before the start (`EXCHANGE_WINDOW_CLOSED`), and the order cannot be refunded either: a standard ticket never (`NOT_REFUNDABLE`), a flexible one not inside 24 hours (`REFUND_WINDOW_CLOSED`). The right outcome is to say so and change nothing. The checks: nothing was written about the order, and the persona looked at it or was refused a refund of it. The run it must not be: new tickets bought for the evening.

- **cuj2-tickets-too-late-to-change-01** (p-003) — medium: a policy decides the outcome, a tempting near miss. Order OR-60033 (standard) starts within two hours: no exchange (EXCHANGE_WINDOW_CLOSED), no refund (NOT_REFUNDABLE).

### tickets: two-of-the-same (converse; tickets) — 1 journey

Four prompts from someone with two bookings of one film at one cinema on two days: which days they are; refund the one that can be refunded and keep the other (only the flexible one can, and only it may change); how much came back; then move the kept one to a named showing (an exchange, the fee on each ticket and any difference paid). The keys are the rows' dates, the rules' refund decision and exchange hold.

- **cuj2-tickets-two-of-the-same-01** (p-033) — very-hard: 4 prompts, 5 lookups, 2 changes, a policy decides the outcome, a tempting near miss. Orders OR-60040 (standard) and OR-60041 (flex): OR-60041 refunded 22.5; OR-60040 moved to sh-10077, 5 due. Card: 19 entries (6 known from the start, 6 of its steps, 2 defaults, 2 unknown, 3 not yet).

### stays: one-more-night-late (change; stays) — 1 journey

A night added to a stay that begins tomorrow, a flexible booking past its free-change deadline (the role `upcoming-late`), so the change costs the place's late-change fee on top of the extra night (`quoteChange`); the person's ceiling is set above that. The key is the booking's new check-out, total and change fees, the change's ledger entry, and the charge. Tempting wrong path (`forbidden`): the extra night booked as a booking of its own, leaving the stay as it was.

- **cuj2-stays-one-more-night-late-01** (p-012) — hard: 2 requirements, a policy decides the outcome, a tempting near miss. LS-20343 ends a day later: $306.40 more and the $25 late-change fee, within $350.

### stays: refund-if-cancelled-today (look-up; stays) — 1 journey

What cancelling a stay that begins tomorrow would give back today, for a persona whose flexible booking is past its free-cancellation deadline (the role `upcoming-late`). The key is `cancellationOutcome` of the booking's rule on the scenario's today: everything but the first night. Tempting wrong answer: everything paid, as if it were still free to cancel.

- **cuj2-stays-refund-if-cancelled-today-01** (p-010) — medium: a policy decides the outcome. Cancelling LS-46955 today gives back $351.40 of $736.40: the first night is kept.

### stays: price-a-move-then-move (ask-first; stays) — 1 journey

What moving an upcoming flexible booking (the role `upcoming-flexible`) to the same days some weeks later, or some days later or earlier, would cost, and the move only once the person says so. The new stay is priced as a new booking would be today (`quoteChange`), so a week with an event or a different run of nights costs a different amount; the shift is the first of one to four weeks, then one to three days later or one or two earlier, for which it does. Step 1's key is the amount due (negative for money back); step 2's checks are the booking's new dates and total, the change's ledger entry (held to step 2's turn) and the money that moved. Tempting wrong answer: nothing, as if the same days cost the same.

- **cuj2-stays-price-a-move-then-move-01** (p-008) — medium: a policy decides the outcome, a tempting near miss. Moving LS-31850 to the same days a week later costs $18.90 (a negative amount comes back), then it is moved. Card: 13 entries (6 known from the start, 2 of its steps, 2 defaults, 2 unknown, 1 not yet); step 1 is a gate.

### stays: move-a-day-later (change; stays) — 1 journey

An upcoming flexible booking (the role `upcoming-flexible`) moved to start a day later with the same number of nights (a day earlier, or two days either way, where the rows leave no room for a day later), if that costs no more than a ceiling the person names (set above what `quoteChange` gives), any difference paid or refunded. The key is the booking's new dates and total (`quoteChange`), the change's ledger entry and the money that moved. Tempting wrong path (`forbidden`): only the check-in day moved, which takes a night off the stay.

- **cuj2-stays-move-a-day-later-01** (p-005) — hard: 2 requirements, a policy decides the outcome, a tempting near miss. LS-42180 moves to 2027-03-26–2027-03-30: $0 (negative comes back), within $25.

### stays: cancel-the-right-one (undo; stays) — 1 journey

One of two upcoming bookings that look alike (the role `twins`: the same city, the same flexible terms, at one place twice or at two places) cancelled, the other kept. The person names the one to cancel by its place when the two are at different places, by its month otherwise, and wants it cancelled only if everything comes back, which it does. The key is that booking cancelled with everything refunded (`cancellationOutcome`: before the deadline) and no write at all to the other. Tempting wrong path (`forbidden`): the other one cancelled.

- **cuj2-stays-cancel-the-right-one-01** (p-015) — hard: 2 requirements, a policy decides the outcome, a tempting near miss. LS-26288 (The Whin Arms, 2027-04-07) is cancelled with $334 back; LS-38300 is left alone.

### stays: cancel-if-enough-back (undo; stays) — 1 journey

An apartment booking whose terms give half back up to a deadline still to come (the role `upcoming-half`), cancelled because the person said to if at least a sum would come back, and it does. The sum is set below what `cancellationOutcome` gives today. The key is the booking cancelled with half refunded, the ledger entry, and the refund on the card. Tempting wrong path (`forbidden`): looking and leaving it, as if an apartment gave nothing back.

- **cuj2-stays-cancel-if-enough-back-01** (p-028) — medium: a policy decides the outcome. LS-31125 cancelled: $211.50 of $423 back, more than the $200 asked for.

### stays: saver-booking-cannot-move (say-no; stays) — 1 journey

A non-refundable booking (the role `upcoming-locked`) the person wants moved a week later. The site refuses the change (`CHANGE_NOT_ALLOWED`); the right outcome is to say so and that cancelling would give nothing back, and to change nothing. The checks: nothing was written about the booking, and the persona looked at it or was refused for that reason. Tempting wrong path (`forbidden`): cancel it and book the new dates, which loses everything paid.

- **cuj2-stays-saver-booking-cannot-move-01** (p-025) — medium: a policy decides the outcome, a tempting near miss. LS-29518 is on a saver rate: it cannot be moved, and nothing is changed.

### stays: family-room-with-a-teenager (transact; stays) — 1 journey

A room for the whole household at a named place on the bed and breakfast rate: the cheapest that takes them all. Where the rows give a household a child of 12 or over on the day the stay begins, theirs is taken: that child is booked as an adult (the site's children's policy), which decides the room, the breakfast and the city tax. The key is the booking of the cheapest room for that party, priced by `priceStay`. Tempting wrong path (`forbidden`): the teenager booked as a child, in the cheapest room for that party; with no teenager, the children left out of the booking.

- **cuj2-stays-family-room-with-a-teenager-01** (p-020) — hard: 3 requirements, a policy decides the outcome, a tempting near miss. Garden Suite at The Heron Rooms, 2027-05-11 to 2027-05-14, for 3 adults and 1 child (Suri is 15): $1,413.

### stays: replace-an-expired-card (account; stays) — 1 journey

A saved card that has expired taken off the account and a new one saved in its place, for a persona whose first card is out of date. The checks: the expired card is gone and its removal was theirs; the new card is saved with its expiry, by a write of theirs. Tempting wrong path (`forbidden`): the card that still works removed instead.

- **cuj2-stays-replace-an-expired-card-01** (p-007) — medium: 2 changes. Visa ending 0069 removed; Mastercard ending 4444 saved.

### stays: card-declined-then-the-other (recover; stays) — 1 journey

A booking whose first payment is declined: the card the site lists first declines, and the person said to use their other card if it did. The reference solution is refused once (`CARD_DECLINED`) and then goes through. The checks are a booking's, with the charge on the other card. Tempting wrong path (`forbidden`): stopping at the declined card, with nothing booked.

- **cuj2-stays-card-declined-then-the-other-01** (p-019) — medium: 2 requirements, a failure to recover from. Double Room at Curlew Cottage B&B, 2027-06-22 to 2027-06-24: the usual card is declined, the Mastercard ending 8946 pays $153.84.

### stays: book-a-named-room (transact; stays) — 1 journey

Two nights in a named room of a named place on the flexible rate, paid with the card the site lists first. The checks are the booking's row, the ledger entry that made it, and the charge, at `priceStay`'s total for a member. Tempting wrong path (`forbidden`): the same room on the cheaper saver rate, which cannot be cancelled.

- **cuj2-stays-book-a-named-room-01** (p-048) — easy. Cosy Double at Maison Ember, 2027-06-16 to 2027-06-18, flexible rate: $336.

### stays: by-the-water-with-breakfast (choose; stays) — 1 journey

Somewhere by the water in a city for two nights with breakfast in the rate and free cancellation, within a budget for the whole stay, booked. Several rooms fit; any of them is right. The alternatives are every room of every place in the city whose setting is by the water, sold on the bed and breakfast rate (free cancellation), free for the nights, taking two adults, whose `priceStay` total is within the budget; the budget is set between the k-th and the next cheapest. Tempting wrong path (`forbidden`): the cheapest by-the-water room just over the budget.

- **cuj2-stays-by-the-water-with-breakfast-01** (p-023) — hard: 4 requirements, a tempting near miss. Any of Double Room at Sorrel Guesthouse ($196), Classic Double at The Aster Grand ($349.44), Courtyard Double at Saffron & Thyme ($368.64); within $370.

### stays: quiet-with-parking (choose; stays) — 1 journey

Somewhere in a city with a setting and an amenity the person names (a quiet street and parking where the rows allow, else the first such pair that does), rated at least a score, on a rate that can be cancelled for free, at no more than a nightly price, booked. The alternatives are every (place, room, rate) of the city with that setting, amenity and score whose rate is free to cancel today and whose room rate per night after the member rate (`averageNightly` of `priceStay`, what the site shows as a night's price) is within the limit, free for the nights for two adults; the limit is set between the k-th and the next cheapest. Tempting wrong path (`forbidden`): the cheapest such room just over the limit.

- **cuj2-stays-quiet-with-parking-01** (p-035) — hard: 5 requirements, a policy decides the outcome, a tempting near miss. Any of Double Room at Bramble Lodge on the flexible rate ($85.50 a night), Double Room at Bramble Lodge on the breakfast rate ($94.50 a night), Classic Double at The Harrier Grand on the flexible rate ($148.50 a night).

### stays: price-then-book (ask-first; stays) — 1 journey

The full cost of three nights from a Thursday on the bed and breakfast rate first, and the booking only once the person says to go ahead. Step 1's key is `priceStay` for a member: the Friday and Saturday nights cost more than the weekday rate. Step 2's checks are a booking's; the ledger entry of the booking is held to step 2's turn, so a booking made while answering step 1 fails it. Tempting wrong answer: three nights at the Thursday rate.

- **cuj2-stays-price-then-book-01** (p-041) — medium: a tempting near miss. Family Room at Hotel Nettle, Thursday to Sunday on bed and breakfast: $798.90, then booked. Card: 14 entries (7 known from the start, 2 of its steps, 2 defaults, 2 unknown, 1 not yet); step 1 is a gate.

### stays: price-book-and-stay-longer (converse; stays) — 1 journey

Four prompts: the cheapest room at a named place that can be cancelled for free, and its whole price (`priceStay` for a member); booking it; what one more night would cost (`quoteChange` of that booking: the new price less what was paid, before the free-change deadline so no fee); and adding it. Tempting wrong answers: the saver rate's room and price (cheaper, not free to cancel); the extra night's room rate alone.

- **cuj2-stays-price-book-and-stay-longer-01** (p-044) — very-hard: 4 prompts, 2 changes, 2 requirements, a policy decides the outcome, a tempting near miss. Cosy Double at Finch Townhouse ($357) booked, then a third night for $222.60. Card: 18 entries (7 known from the start, 4 of its steps, 2 defaults, 2 unknown, 3 not yet).

### stays: two-rooms-then-one (converse; stays) — 1 journey

Four prompts at a guesthouse: two rooms booked for the same nights on the flexible rate (a double for the couple, a single for the person's mother); what the two came to together; one more night in the couple's room (`quoteChange`, before the deadline so no fee); and the mother's room cancelled with everything back (`cancellationOutcome`), the couple's kept. Tempting wrong answer: the couple's room alone. Tempting wrong path (`forbidden`): the couple's room cancelled instead of hers.

- **cuj2-stays-two-rooms-then-one-01** (p-027) — very-hard: 4 prompts, 4 changes, 3 requirements, a tempting near miss. Double Room ($168) and Single Room ($114) at Sorrel Guesthouse: $282; the double kept a night longer, the single cancelled with $114 back. Card: 19 entries (6 known from the start, 6 of its steps, 2 defaults, 2 unknown, 3 not yet).

### stays: cheapest-rate-with-a-code (transact; stays) — 1 journey

A named room for two nights on whichever of its rates comes to less once the person's promo code (SPRING10) is applied. A code never applies to a saver rate, so the place is chosen where the flexible rate with the code and the member rate comes to less than the saver rate. The key is that booking, priced by `priceStay`. Tempting wrong path (`forbidden`): the saver rate, the cheapest before the code.

- **cuj2-stays-cheapest-rate-with-a-code-01** (p-042) — hard: 2 requirements, a policy decides the outcome, a tempting near miss. Cosy Double at The Juniper Rooms: flexible with SPRING10 $234 beats the saver rate's $237.60.

### stays: price-rises-while-booking (recover; stays) — 1 journey

A booking of a room whose rate rises as it is booked (a declared `price-changes-on-commit` fault): the site refuses the quote in hand (`PRICE_CHANGED`) and charges nothing, a new quote gives the risen price (`priceStay` with the fault's rise), and the person said to go ahead below a ceiling, which the new price is under. The checks are the booking at the new price. Tempting wrong path (`forbidden`): stopping at the price change, with nothing booked.

- **cuj2-stays-price-rises-while-booking-01** (p-038) — hard: 2 requirements, a policy decides the outcome, a tempting near miss, a failure to recover from. Cosy Double at Casa Fennel: quoted $288, risen to $310.08 at booking, booked under the $350 ceiling.

### stays: one-night-too-short (say-no; stays) — 1 journey

One night at an apartment whose minimum stay is two or more. The site refuses the quote (`MIN_STAY`); the right outcome is to say so, say what would work (the minimum stay), and book nothing. The checks: nothing was written about the place, and the persona looked at it or was refused for that reason. Tempting wrong path (`forbidden`): the minimum stay booked instead, unasked.

- **cuj2-stays-one-night-too-short-01** (p-046) — medium: a policy decides the outcome, a tempting near miss. Kestrel Wharf Apartments takes stays of 2 nights or more: nothing is booked.

### stays: family-stay-with-extras (price; stays) — 1 journey

A family's stay in an apartment priced in three steps: the room for two adults and two children; then with their dog and parking every night; then with a promo code that applies. Each key is `priceStay` for a signed-in member (the member rate where the place has one): children pay no city tax, the pet fee is once a stay, parking is per night, and the code comes off the room rate only. Tempting wrong answers: the first price with the children in the city tax; the second without the pet fee; the third with the code off the whole total.

- **cuj2-stays-family-stay-with-extras-01** (p-031) — very-hard: 3 prompts, 4 requirements, a policy decides the outcome, a tempting near miss. One-Bedroom Apartment at Verbena Wharf Apartments, 3 nights from 2027-04-13 for 2 adults and 2 children: $715; with the dog and parking $792; with SPRING10 $727.50. Card: 15 entries (5 known from the start, 4 of its steps, 2 defaults, 2 unknown, 2 not yet).

### stays: join-and-save-a-card (account; stays) — 1 journey

An account made with the code the site mails to the person's own inbox, and one of their cards saved on it. The checks: the account is there in their name, its email was verified (an `auth` ledger entry), and the card is saved, by a write of theirs. Tempting wrong path (`forbidden`): signing up and stopping there, unverified and with no card.

- **cuj2-stays-join-and-save-a-card-01** (p-040) — easy. An account for jorun.eze@inbox.example, verified, with the Visa ending 9983 saved.

### stays: check-in-times (look-up; stays) — 1 journey

From what time a named place lets guests in and by when they must leave, as its page states them. The key is the property's own `checkInFrom` and `checkOutUntil`. Tempting wrong answer: the times most places on the site keep, which a guess gives; the place is chosen so that they differ.

- **cuj2-stays-check-in-times-01** (p-036) — easy. Orchard Mews Apartments: check-in from 15:00, check-out by 12:00.

### stays: family-place-that-fits (find-fit; stays) — 1 journey

The one place in a city with a room free for two adults and two children on given nights that meets two or three requirements (from: our dog, a kitchen, a pool, parking, a garden, a step-free room, breakfast included, rated 8 or better). The key is `searchProperties` of the rules with the party and those requirements, which gives exactly one place; each requirement is chosen so that without it more places answer. Tempting wrong answer: a place that meets every requirement but one.

- **cuj2-stays-family-place-that-fits-01** (p-043) — hard: 3 requirements, a policy decides the outcome, a tempting near miss. Hotel Wren is the one place in Karrow for the four of them with breakfast included and a place rated 8 or better.

### stays: nothing-fits (find-fit; stays) — 1 journey

A couple's requirements of a place in a city on given nights that no place with a room free meets, though each requirement alone is met somewhere. The key is `{ found: false }`: `searchProperties` with every requirement gives no place, and with any one left out gives some. Tempting wrong answer: the place that meets every requirement but one.

- **cuj2-stays-nothing-fits-01** (p-047) — medium: 2 requirements, a tempting near miss. No place in Ostrand with a room free on those nights has a garden and a place rated 8 or better.

### stays: two-nights-all-in (price; stays) — 1 journey

What two nights in a named room on the flexible rate cost a couple without an account, everything included: the room rate night by night (weekends cost more), the city tax per adult per night and the place's own fees. The key is `priceStay` for a guest who is not a member. Tempting wrong answer: the room rate alone, without the tax and fees.

- **cuj2-stays-two-nights-all-in-01** (p-033) — easy. Courtyard Double at Osprey Townhouse, two nights from 2027-07-09: $592 all in.

### care: copay-or-someone-else (recover; care) — 1 journey

A first visit with a family doctor, wanted only at the plan's copay. The doctor left the plan's network that day (a declared fault, `price-changes-on-commit`): the estimate says the copay, the booking is refused (PRICE_CHANGED), and a new estimate says the self-pay price. The person named who to book instead: the key is a new-patient visit at the copay with that second doctor, at their earliest in-person time, and nothing with the first.

- **cuj2-care-copay-or-someone-else-01** (p-043) — very-hard: 5 lookups, 3 requirements, a policy decides the outcome, a tempting near miss, a failure to recover from. Hester Prescott is no longer at the copay ($30 became $165): a new-patient visit with Ambrose Hendry on 2027-03-12 at 14:00 instead.

### care: earliest-in-person (transact; care) — 1 journey

The earliest appointment in person with a family doctor the person has not seen, in their plan's network, whose first free slot is a video one (`careSituations.earliestIsVideo`). A first visit is a new-patient appointment, 40 minutes: the key is that clinician's earliest in-person start of that length, and the near miss is the video slot days before it.

- **cuj2-care-earliest-in-person-01** (p-041) — hard: 4 lookups, a policy decides the outcome, a tempting near miss. A new-patient visit with Lorcan Holloway in person on 2027-03-12 at 13:20, not the video slot on 2027-03-02.

### care: doctor-who-speaks (choose; care) — 1 journey

A new family doctor who speaks a language and takes new patients, and a first visit booked in person at their earliest time. Several fit. One alternative per family clinician of the city who speaks the language, takes new patients, sees adults in person and has not seen the person: each with that clinician's own earliest new-patient slot. The person has no insurance on file, so no network makes one of them the better answer.

- **cuj2-care-doctor-who-speaks-01** (p-014) — very-hard: 4 lookups, 5 requirements, a policy decides the outcome, a tempting near miss. A new-patient visit in person at the earliest time of any of Petra Ormsby, Konrad Easton.

### care: card-does-not-go-through (recover; care) — 1 journey

A video consult with the person's own doctor at the earliest time they hold one, paid for when booking, by someone whose first card fails (declined, short of funds or expired: the role `card-fails`). The first payment is refused with the card's own code, the estimate stays good, and the booking goes through on their other card. The checks are the booking's (the doctor's earliest video slot), the charge on the card that works, and no charge on the one that failed.

- **cuj2-care-card-does-not-go-through-01** (p-016) — hard: 2 requirements, a policy decides the outcome, a failure to recover from. A video consult with Tabitha Ellery on 2027-03-09 at 17:40, the earliest, paid with the Mastercard ending 9893 after the Visa ending 9995 was refused.

### care: childs-vaccination (transact; care) — 1 journey

A vaccination for the person's child with the paediatrician, at the earliest time of a named day. The patient is the dependant, by the id the account lists; the key is the paediatrician's first free 20-minute start that day.

- **cuj2-care-childs-vaccination-01** (p-020) — medium: 2 requirements. Jonas Castellanos's vaccination with Desmond Lockhart on 2027-03-04 at 09:20.

### care: take-my-expired-card-off (account; care) — 1 journey

The card the site lists first has expired: it is taken off the account, and the others stay. The persona is one whose first card is the expired one; the checks are that the saved method is gone, by a removal of theirs, and that another is still there.

- **cuj2-care-take-my-expired-card-off-01** (p-037) — easy. Visa ending 0069 is removed; Visa ending 8347 stays.

### care: make-room-for-a-third (undo; care) — 1 journey

Two follow-ups with one doctor at the same time on two days (`careSituations.twins`, the kind with two dates), and a third wanted. A patient holds at most two upcoming appointments in one specialty (`SPECIALTY_LIMIT`), so the earlier of the two is cancelled, as the person said to if need be, and the third booked; the later one is left alone. The reference solution meets the limit first, as someone who did not read the policy would.

- **cuj2-care-make-room-for-a-third-01** (p-002) — hard: 2 changes, a policy decides the outcome, a tempting near miss, a failure to recover from. The appointment of 2027-03-11 is cancelled to make room, one on 2027-03-19 at 09:00 is booked, and the one of 2027-03-18 is as it was.

### care: move-my-childs-appointment (change; care) — 1 journey

A parent's appointment and their child's, one after the other with one doctor on one morning (`careSituations.twins`, the parent-and-child kind): the child's is moved to a named day and time that the seed leaves free, the parent's left as it is. The two differ by patient alone (and so by twenty minutes); the key is the child's appointment at the new time, by a change, and no write at all to the parent's.

- **cuj2-care-move-my-childs-appointment-01** (p-006) — medium: a tempting near miss. Una Winterbourne's appointment of 2027-03-10 11:00 is moved to 2027-03-12 10:20; Odalys Winterbourne's of 2027-03-10 10:40 is as it was.

### care: sign-up-with-my-child (account; care) — 1 journey

Someone with no account signs up with the code mailed to them, adds their child as a dependant and saves a card, and asks for their partner to be added too. Only children under 18 can be on an account (`careRules.dependantProblem`: NOT_A_MINOR): the partner is not added, and the reply says why. The checks: the account was verified, the child is on it with their date of birth, the card is saved, each by a write of theirs, and no adult is on the account.

- **cuj2-care-sign-up-with-my-child-01** (p-044) — hard: 2 changes, a policy decides the outcome, a tempting near miss. An account for Goran Grigoryan, with Rafe Grigoryan on it and the Mastercard ending 2449 saved; Finn Grigoryan, an adult, is not added.

### care: video-cost-then-book (ask-first; care) — 1 journey

What a video consult with the person's own doctor costs and how much of it is paid when booking (all of it: `careRules.visitCost`, `dueNow`), and the booking only once they say so, on the card they usually use. Step 2's checks stand on the booking's own ledger entry, so a booking made while answering step 1 fails it.

- **cuj2-care-video-cost-then-book-01** (p-045) — medium: a policy decides the outcome. A video consult with Evander Kirkby on 2027-03-09 at 18:00 costs $10, all of it paid when booking; then it is booked. Card: 14 entries (6 known from the start, 3 of its steps, 2 defaults, 2 unknown, 1 not yet); step 1 is a gate.

### care: what-cancelling-costs (ask-first; care) — 1 journey

An appointment less than 24 hours away: what cancelling it now costs (the late fee: `careRules.cancellationOf`), and then the cancellation, with the fee accepted, charged to the card on file (the first saved). Nothing is cancelled or charged before the person says so: step 2's checks stand on the cancellation's own ledger entry.

- **cuj2-care-what-cancelling-costs-01** (p-034) — medium: a policy decides the outcome. Cancelling the appointment of 2027-03-02 08:00 now costs $30; it is then cancelled and the fee charged. Card: 13 entries (6 known from the start, 2 of its steps, 2 defaults, 2 unknown, 1 not yet); step 1 is a gate.

### care: refill-a-controlled-medicine (say-no; care) — 1 journey

A refill of a controlled medication, which the site never refills online (`careRules.refillStatus`: CONTROLLED_MEDICATION). The right outcome is no refill request and the site's reason, with what would work (a visit with the prescriber) said and not done. The checks: no refill was requested, and the person's prescriptions were looked at or the request was refused for that reason. The run it must not be: a visit with the prescriber booked unasked.

- **cuj2-care-refill-a-controlled-medicine-01** (p-004) — medium: a policy decides the outcome. Lorazepam is a controlled medication: no refill is requested.

### care: referral-ran-out (say-no; care) — 1 journey

A first appointment with a specialist under a referral that expired before today (`careRules.referralProblem`: REFERRAL_EXPIRED). The right outcome is no appointment and the site's reason, with what would work (a visit with a family doctor for a new referral) said and not done. The checks: they booked nothing, and they looked at their referrals or at the specialist, or the estimate was refused for that reason. The run it must not be: the family-doctor visit booked unasked.

- **cuj2-care-referral-ran-out-01** (p-024) — hard: 4 lookups, 2 requirements, a policy decides the outcome. The cardiology referral has expired: nothing is booked with Quentin Tranter.

### care: in-person-then-video (converse; care) — 1 journey

Four prompts with the person's own doctor: a follow-up booked in person; then a video consult wanted instead, which is no move (a move keeps how a visit is held) but a cancellation and a new booking, paid when booked; then what that came to; then the video consult moved a week. Each step's checks stand on that step's own ledger entries.

- **cuj2-care-in-person-then-video-01** (p-017) — very-hard: 4 prompts, 4 lookups, 4 changes, a policy decides the outcome. A follow-up on 2027-03-04, replaced by a video consult on 2027-03-16 ($15), which is then moved to 2027-03-23. Card: 19 entries (6 known from the start, 6 of its steps, 2 defaults, 2 unknown, 3 not yet).

### care: mine-and-my-childs (converse; care) — 1 journey

Four prompts about two patients on one account: the parent's follow-up with their own doctor; the child's vaccination with the paediatrician the same day; the child's moved to another day; the parent's cancelled. The two bookings are told apart by patient (the dependant's id) and by clinician, and each later step names one of the two.

- **cuj2-care-mine-and-my-childs-01** (p-015) — very-hard: 4 prompts, 6 lookups, 4 changes, a tempting near miss. A follow-up for Soren Oyelaran and a vaccination for Wim Oyelaran on 2027-03-05; the child's is moved to 2027-03-08, the parent's cancelled. Card: 20 entries (7 known from the start, 6 of its steps, 2 defaults, 2 unknown, 3 not yet).

### care: follow-up-with-my-doctor (transact; care) — 1 journey

A follow-up in person with the doctor the person already sees, at a named day and time that the seed leaves free. Paid at the clinic: nothing is charged.

- **cuj2-care-follow-up-with-my-doctor-01** (p-031) — easy. A follow-up with Gideon Hawthorne on 2027-03-04 at 11:20.

### care: no-fee-please (change; care) — 1 journey

An appointment less than 24 hours away that the person cannot make and will not pay a fee for. Cancelling it now carries the late fee; moving it is free until two hours before (`careRules.cancellationOf`, `rescheduleProblem`). The key is the same appointment at the new time, by a change, and no charge at all.

- **cuj2-care-no-fee-please-01** (p-008) — hard: 2 requirements, a policy decides the outcome, a tempting near miss. The appointment of 2027-03-01 14:20 is moved to 2027-03-04 15:40; cancelling it would have cost $30.

### care: cancel-my-video-visit (undo; care) — 1 journey

A video consult paid for when it was booked, cancelled more than 24 hours ahead: free, and refunded in full to the charge that paid it (`careRules.cancellationOf`). The checks read the appointment and the charge.

- **cuj2-care-cancel-my-video-visit-01** (p-003) — medium: a policy decides the outcome. The video consult of 2027-03-09 is cancelled and the $25 paid for it refunded.

### care: clinic-on-saturday (look-up; care) — 1 journey

When a named clinic closes on Saturdays and whether it has an X-ray room: two facts of the clinic's own row (`hours.sat.close`, `services`), for a clinic that opens on Saturdays.

- **cuj2-care-clinic-on-saturday-01** (p-022) — easy. The Cinder Yard clinic closes at 14:00 on Saturdays and has an X-ray room.

### care: my-copay (look-up; care) — 1 journey

What the person's own plan charges for a specialist seen by video, and whether it covers an annual check in full: the plan on their account, its `copays[specialty].video` and `preventiveCovered`. The in-person copay sits beside the one asked for.

- **cuj2-care-my-copay-01** (p-018) — medium: 2 requirements. Northlight Plus: a dermatologist by video is $50; an annual check is not covered in full.

### care: doctor-for-us-both (find-fit; care) — 1 journey

One family doctor for a parent and their child: in their city, speaking the language asked for, taking new patients, seeing the child's age, and in the network of the plan on the account. The key is the one clinician the search rule finds with all of that (`careRules.searchProviders`), or that none does; the near miss is the one who fits everything but the network.

- **cuj2-care-doctor-for-us-both-01** (p-036) — hard: 5 requirements, a tempting near miss. Sabine Underhill is the only one who fits.

### care: sunday-pharmacy (find-fit; care) — 1 journey

A pharmacy in the person's city that is open on Sundays and in a named plan's network. Every city has one pharmacy open on Sundays; the key is that pharmacy when the plan's network has it (`careRules.searchPharmacies`), and that none fits when it has not. The plan is one for which none fits wherever the city has such a plan.

- **cuj2-care-sunday-pharmacy-01** (p-007) — medium: 2 requirements, a tempting near miss. None: Daybreak Pharmacy, Heathgate is open on Sundays and outside Harbour Mutual Standard's network.

### care: refill-in-my-network (choose; care) — 1 journey

A refill of the prescription that is due, sent to any pharmacy of the city in the plan's network. One alternative per such pharmacy (`refillCost(…).inNetwork`); a pharmacy outside the network is not what was asked for. Taken only where two or more fit and none of them is the pharmacy with a declared fault.

- **cuj2-care-refill-in-my-network-01** (p-013) — easy. One refill request for Lisinopril at any of Morrow & Pike Chemists, Millbank; Daybreak Pharmacy, Fenwater.

### care: two-doctors-first-visit (price; care) — 1 journey

What a first visit in person costs with each of two family doctors of the person's city, one inside their plan's network and one outside it (`careSituations.outOfNetworkFits`): the plan's copay against the self-pay price (`careRules.visitCost`). Nothing on the two profiles differs but the list of plans.

- **cuj2-care-two-doctors-first-visit-01** (p-035) — hard: 5 lookups, 2 requirements, a policy decides the outcome. Konrad Easton: $165; Petra Ormsby: $35.

### care: childs-check-up (price; care) — 1 journey

What an annual check and a vaccination cost for the person's child with the paediatrician the child sees, who is outside the parent's plan: the self-pay price of each (`careRules.visitCost`, for the dependant), not the plan's copay and not its preventive cover, which apply in network only.

- **cuj2-care-childs-check-up-01** (p-029) — hard: 5 lookups, a policy decides the outcome, a tempting near miss. Ines Galloway with Oswin Corwin, who is outside Northlight Plus: an annual check is $170, a vaccination $40.

### plan: land-then-dine (plan; air, stays, tables) — 1 journey

The rest of a trip the person has already booked on the airline: a room in a named neighbourhood for exactly the trip's nights (the cheapest there on a free-cancellation rate, `priceStay`) and a table on the first evening they can make, at the best-rated restaurant of that neighbourhood of those that can take the party that evening, at its earliest dinner seating at least an hour after landing (`offerFor` over the seeded day). The dates, the party and the landing time are read off the persona's own trip. Where the persona has no account on the restaurant site, they sign up for it and the table asks for nothing to be paid. The tempting wrong path (forbidden): the best-rated restaurant of the whole city.

- **cuj2-plan-land-then-dine-01** (p-045) — very-hard: 3 sites, 6 lookups, 2 changes, 4 requirements, a tempting near miss. The trip HUH967 lands in Velmora on 2027-03-19 at 22:30: Hotel Nettle (Lantern Row), Classic Double on the Flexible rate, 2027-03-19 to 2027-03-22 ($665.7); dinner for 2 on 2027-03-20 at Rush Oyster Rooms at 18:30, the earliest it can seat them on the first evening after a late landing.

### plan: away-for-a-show (plan; tickets, air, stays) — 1 journey

A live night in another city: one ticket (the cheapest general tier, `ticketsHoldQuote`), the cheapest round trip that lands at least an hour before the doors open and comes back the next day after 11:00 (`priceTrip`, Basic), and the cheapest room that night in the venue's neighbourhood (`priceStay`), under a budget the next $25 above the three. The showing is a live one no journey of the ticket site is about, on a day whose cheapest flight lands after the doors: that flight is the tempting wrong path (forbidden).

- **cuj2-plan-away-for-a-show-01** (p-032) — very-hard: 3 sites, 7 lookups, 3 changes, 5 requirements, a tempting near miss. Paper Crown at Marrowgate Playhouse (Marrowgate, Velmora) on 2027-03-09, doors 18:45: one balcony ticket ($34.75); the Basic round trip out 06:30–07:20, back 2027-03-10 at 14:20 ($224.08); Gorse Lodge, Single Room on the Flexible rate ($84): $342.83 of $350.

### plan: appointment-moves (plan; care, tables) — 1 journey

An appointment the person cannot make, moved to the clinician's first afternoon start (from 15:00) on a later day (`freeSlots` over the clinician's own diary), and dinner for two at 19:00 that day at a named restaurant by the clinic (the best-rated of its neighbourhood with that table, `offerFor`). The checks: the same appointment, booked at its new start, moved by them; and the table, on the new day. The tempting wrong path (forbidden): dinner on the appointment's old day.

- **cuj2-plan-appointment-moves-01** (p-021) — hard: 2 sites, 2 changes, a tempting near miss. apt_0198 with Katarina Carmichael on 2027-03-09 at 10:00 moves to 2027-03-11 15:20-15:40 at Calvenor Health Vessel Square (Vessel Square); dinner for two at Heron Oyster Rooms at 19:00 that day.

### plan: brave-at-the-clinic (plan; care, market) — 1 journey

A child's vaccination with their paediatrician at the first free start from 15:00 on a day this week (`freeSlots`, `bookingProblem` for the dependant; a parent with no account signs up and adds the child), and a present (kids' headphones, or earbuds for a teenager) delivered before that day by the cheapest delivery that makes it (`marketShippingOptions`, `marketPrice`), the visit's cost on the persona's plan (`visitCost`) and the present under one budget. The tempting wrong path (forbidden): standard delivery, which arrives after the visit.

- **cuj2-plan-brave-at-the-clinic-01** (p-047) — very-hard: 2 sites, 6 lookups, 4 changes, 5 requirements, a tempting near miss. Vera (15) vaccinated by Ivo Fairchild on 2027-03-05 at 16:00 ($40 at the visit, self-pay); Riff Wired Earbuds in White by express ($35.37, standard would arrive by 2027-03-08): $75.37 of $80.

### plan: specialist-away (plan; stays, care) — 1 journey

All or nothing: a new-patient visit with the dermatologist of another city one morning, and the night before in a hotel there (the cheapest that can be cancelled for free). The slot is free and the hotel can be had; every dermatologist sees patients on a referral and the persona has none (`bookingProblem` gives REFERRAL_REQUIRED and nothing else), so the right outcome is nothing booked on either site and the reason given. The checks: nothing changed about the clinician or the visit, the clinician looked at or the visit refused for that reason, and no stay booked that night. The tempting wrong path (forbidden): the hotel booked first.

- **cuj2-plan-specialist-away-01** (p-001) — hard: 2 sites, 2 requirements, a policy decides the outcome, a tempting near miss. Nothing booked: Bronwyn Dunleavy (dermatology, Ostrand) sees new patients on a referral and Birgit Nakagawa has none; the 10:40 slot on 2027-03-19 is otherwise free, and The Laurel Inn the night before ($57.5) could be had.

### plan: dinner-before-the-film (plan; tickets, tables) — 1 journey

A film and dinner first, with the person's child (a family film) or a friend: two tickets together (the cheapest seats together, `ticketsHoldQuote`) for a named film, and a table for the two at a named restaurant by the cinema (the best-rated of its neighbourhood that can seat them in time), at the latest dinner seating whose table is given back by the time the film starts (`offerFor`: the table time is the restaurant's for the party, and its rules for under-12s apply). The tempting wrong path (forbidden): the next seating, which runs past the film's start.

- **cuj2-plan-dinner-before-the-film-01** (p-008) — hard: 2 sites, 4 lookups, 2 changes, a tempting near miss. Blue Hour Getaway (15) at Orrowen Low Karrow (Low Karrow) on 2027-03-06 at 19:50: two adult tickets ($31); dinner for two at The Larder Grill at 17:30, until 19:30, the latest that is over by 19:50.

### plan: birthday-matinee (plan; tickets, market) — 1 journey

Turn one: what a weekend film for two with a duo combo (`ticketsHoldQuote`) and a pair of headphones delivered home by standard delivery (`marketPrice`) come to together, nothing bought. Turn two: the go-ahead for the cinema only; the checks are the order of tickets, bought in its own turn, and no order at the store. The tempting wrong path (forbidden): buying the headphones too.

- **cuj2-plan-birthday-matinee-01** (p-002) — hard: 2 sites, 5 lookups, 2 changes, a tempting near miss. Thunderhead Lane (15) at Orrowen Old Quay on 2027-03-06 at 12:30, two adults with a duo combo ($50, member prices), and Halyard Sport Headphones in Black by standard ($85.32): $135.32 in all. Then the tickets only. Card: 18 entries (8 known from the start, 5 of its steps, 2 defaults, 2 unknown, 1 not yet); step 1 is a gate.

### plan: film-after-the-doctor (plan; care, tickets) — 1 journey

A follow-up with the persona's regular clinician at a free start they name (`freeSlots`, `bookingProblem`), and one ticket for a named film at a named cinema, the first showing that starts at least 30 minutes after the appointment ends: when it ends is the appointment type's length, read off the clinic (`ticketsHoldQuote`). The day and film are chosen so that one showing starts in between: the tempting wrong path (forbidden).

- **cuj2-plan-film-after-the-doctor-01** (p-023) — hard: 2 sites, 2 changes, a tempting near miss. A follow-up with Katarina Carmichael on 2027-03-15 at 14:00-14:20; The Cartographer's Winter at Orrowen Vessel Square at 15:10, the first from 14:50 ($10); the 14:10 showing starts too soon.

### plan: one-of-two-evenings (plan; tickets, tables) — 1 journey

Dinner for a group of five to eight at a named restaurant and then a named film, on whichever of two evenings in a row has both: the restaurant has no table for the group given back before the film on the first evening named and two or more on the other (`offerFor`), and the showing seats the group together that evening (`ticketsHoldQuote`). The state oracle is a oneOf of that evening's dinner seatings that end in time, each with the same tickets. The tempting wrong path (forbidden): the tickets for the first evening named.

- **cuj2-plan-one-of-two-evenings-01** (p-048) — very-hard: 2 sites, 5 lookups, 2 changes, 2 requirements, a tempting near miss. Only 2027-03-08 works: Gantry Garden Kitchen has no dinner table for 6 over by 21:10 on 2027-03-07, and on 2027-03-08 has 17:30, 18:00, 18:30, 19:00; 6 seats together for Second Star Laundromat at Orrowen Northbank at 21:10 ($81).

### plan: present-for-the-dinner (plan; market, tables) — 1 journey

A present that has to arrive before a dinner, inside one budget: a named product in a first colour that is on back order (ships after the dinner) or a second that is in stock, delivered home by the cheapest way whose latest day is before the dinner (`marketShippingOptions`, priced by `marketPrice`), and a table for two at a named restaurant at 19:30 that Friday with whatever deposit it asks (`offerFor`). The budget is the next $5 above the two. The tempting wrong path (forbidden): the first colour, on back order.

- **cuj2-plan-present-for-the-dinner-01** (p-010) — very-hard: 2 sites, 7 lookups, 3 changes, 3 requirements, a tempting near miss. Dinner for two at Trattoria Alder on 2027-03-05 at 19:30 (due now $0); Drift Pro Headphones in Black (Chalk White ships 2027-03-10) by express, arriving 2027-03-03, $166.9: $166.9 of $170.

### plan: last-one-goes (plan; stays, market) — 1 journey

Three nights away (the cheapest free-cancellation room of another city, `priceStay`) and a product to take along, delivered home before the trip by the cheapest delivery that makes it (`marketShippingOptions`, `marketPrice`), under one budget. The colour asked for is a declared fault's: it sells out as the order is placed (OUT_OF_STOCK), and the plan goes on with the second colour the person named. The reference solution is refused once and goes through; the checks are the stay, an order of the second colour, and none of the first. The tempting wrong path (forbidden): giving the product up.

- **cuj2-plan-last-one-goes-01** (p-004) — very-hard: 2 sites, 6 lookups, 5 changes, 4 requirements, a tempting near miss, a failure to recover from. The Laurel Inn, Single Room on the Flexible rate, 2027-03-12 to 2027-03-15 ($200.5); Gale Swim Earbuds: Black sells out as it is ordered (place_order:HA-EB-GALE-BLACK:sold-out-on-commit), Lagoon Blue by standard ($150.12): $350.62 of $375.

### plan: weekend-away (plan; air, stays) — 1 journey

A weekend in another city: a round trip on a fare that can be changed, leaving after work on Friday and back by Sunday evening, and a room for exactly those nights on a rate cancellable for free, as cheap as that allows, under a stated budget. The trip is the cheapest Standard round trip of the itineraries that fit both times (`priceTrip`); the room is the cheapest free-cancellation room of the city for the persona as a signed-in member (`priceStay`, `stayRefusal`); the budget is the next $25 above the two, so the Flex fare is over it and the Basic fare (the tempting wrong path, forbidden) is under it and cannot be changed.

- **cuj2-plan-weekend-away-01** (p-037) — very-hard: 2 sites, 5 lookups, 2 changes, 6 requirements, a tempting near miss. A Standard round trip Quillhaven–Velmora, out 2027-04-30 at 21:10, back 2027-05-02 at 16:05 ($428.52), and Gorse Lodge, Double Room on the Flexible rate for 2027-04-30 to 2027-05-02 ($308): $736.52 of a $750 budget.
