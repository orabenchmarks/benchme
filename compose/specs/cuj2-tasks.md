# cuj-v2 corpus

75 of the 162 journeys the design wants, against a fresh `cuj-v2` workspace (`node tools/intent-corpus.mjs --seed 4242`); 12 of them have follow-up steps. Template modules: market, air, tables. Every value comes from `@benchme/scenarios`' rows and each site's rules, never typed by hand; every level is derived from countable properties; every expected call is a call of a reference solution that `node tools/intent-integrity.mjs --scenario cuj-v2` runs against live sites. The design is `docs/scenarios/cuj-v2-design.md`, the contract `docs/scenarios/cuj-v2-build.md`, and what a site's template module exports `tools/intent-corpus/cuj2/README.md`.

## Focus area by site

Each cell: the journeys there are, of the journeys the design wants (design, section 5). A plan spans sites and is counted once.

| | market | air | stays | tables | tickets | care | total |
| --- | --- | --- | --- | --- | --- | --- | --- |
| look-up | 2 of 2 | 2 of 2 | 0 of 2 | 2 of 2 | 0 of 2 | 0 of 2 | 6 of 12 |
| find-fit | 2 of 2 | 2 of 2 | 0 of 2 | 2 of 2 | 0 of 2 | 0 of 2 | 6 of 12 |
| choose | 2 of 2 | 2 of 2 | 0 of 2 | 2 of 2 | 0 of 2 | 0 of 2 | 6 of 12 |
| price | 2 of 2 | 2 of 2 | 0 of 2 | 2 of 2 | 0 of 2 | 0 of 2 | 6 of 12 |
| transact | 3 of 3 | 3 of 3 | 0 of 3 | 3 of 3 | 0 of 3 | 0 of 3 | 9 of 18 |
| change | 2 of 2 | 2 of 2 | 0 of 2 | 2 of 2 | 0 of 2 | 0 of 2 | 6 of 12 |
| undo | 2 of 2 | 2 of 2 | 0 of 2 | 2 of 2 | 0 of 2 | 0 of 2 | 6 of 12 |
| account | 2 of 2 | 2 of 2 | 0 of 2 | 2 of 2 | 0 of 2 | 0 of 2 | 6 of 12 |
| ask-first | 2 of 2 | 2 of 2 | 0 of 2 | 2 of 2 | 0 of 2 | 0 of 2 | 6 of 12 |
| say-no | 2 of 2 | 2 of 2 | 0 of 2 | 2 of 2 | 0 of 2 | 0 of 2 | 6 of 12 |
| recover | 2 of 2 | 2 of 2 | 0 of 2 | 2 of 2 | 0 of 2 | 0 of 2 | 6 of 12 |
| converse | 2 of 2 | 2 of 2 | 0 of 2 | 2 of 2 | 0 of 2 | 0 of 2 | 6 of 12 |
| plan (across sites) |  |  |  |  |  |  | 0 of 12 |
| **total** | 25 of 25 | 25 of 25 | 0 of 25 | 25 of 25 | 0 of 25 | 0 of 25 | **75 of 162** |

## Levels

| | easy | medium | hard | very-hard |
| --- | --- | --- | --- | --- |
| look-up | 3 | 3 | 0 | — |
| find-fit | 0 | 1 | 4 | 1 |
| choose | 0 | 2 | 4 | 0 |
| price | 1 | 2 | 3 | 0 |
| transact | 2 | 1 | 4 | 2 |
| change | 2 | 0 | 3 | 1 |
| undo | 1 | 4 | 1 | 0 |
| account | 4 | 2 | 0 | 0 |
| ask-first | 2 | 1 | 1 | 2 |
| say-no | 0 | 4 | 2 | 0 |
| recover | — | 2 | 3 | 1 |
| converse | — | 0 | 1 | 5 |
| plan | — | 0 | 0 | 0 |
| **total** | 15 | 22 | 26 | 12 |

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

- **cuj2-market-a-basket-that-changes-01** (p-017) — very-hard: 6 prompts, 5 lookups, 6 changes, a tempting near miss. One order: Drift Pro Headphones in Forest and Hard Travel Case, SPRING15, express to Velmora, 195.77. On the way: Black first, and 180.78 quoted to the locker.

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

- **cuj2-market-cushions-on-the-gift-card-01** (p-030) — hard: 5 lookups, 2 changes, 3 requirements, a tempting near miss. Breakwater SE Ear Cushions in Stone (not Breakwater Ear Cushions) for Breakwater SE Headphones: 42.92, of which the gift card pays 25 and the card 17.92. Ordered only at step 2.

### market: too-much-after-all (ask-first; market) — 1 journey

What a basket already started comes to, delivered; and then, hearing it, the person does not buy: one thing is taken out and nothing is ordered. Step 1's key is `marketPrice` of the seeded basket; step 2's checks are the basket without that line, the ledger entry of its removal in step 2's own turn, and no order placed.

- **cuj2-market-too-much-after-all-01** (p-039) — easy. The basket is 93.72 delivered; then Airline Adapter is taken out and nothing is bought.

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

- **cuj2-market-return-then-spend-the-credit-01** (p-040) — very-hard: 5 prompts, 5 lookups, 5 changes, a policy decides the outcome. Beacon XL Speaker goes back from HA-26142 for 129 of store credit; Beacon Portable Speaker in Black is ordered, 79, 79 of it from the credit and 0 on a card.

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

- **cuj2-air-book-and-adjust-01** (p-044) — very-hard: 5 prompts, 7 lookups, 4 changes, a policy decides the outcome. The 10:30 from Ostrand to Velmora on 2027-05-24, Standard with a bag (161.84); a second bag (60); seat 11A; cancelling then would give back 221.84; moved to 2027-05-25 (50).

### air: return-rethought (converse; air) — 1 journey

A return trip booked on Flex; the flight back moved a day earlier (free on Flex; a dearer fare paid for, a cheaper one back as credit); travel insurance asked for afterwards, which the site refuses (`EXTRA_AT_BOOKING_ONLY`: it is sold with the booking only) and which changes nothing; what cancelling would give back (everything paid: the trip was booked within the day); and then the cancellation itself. Each step is priced by the site's own rules on the trip as the steps before left it.

- **cuj2-air-return-rethought-01** (p-014) — very-hard: 5 prompts, 6 lookups, 3 changes, a policy decides the outcome, a failure to recover from. A Flex return from Brenmoor to Velmora, out 2027-05-30 at 13:55, back 2027-06-03 at 21:30 (428.2); the flight back moved to 2027-06-02 (9.72 back as credit); insurance refused; cancelling gives back 418.48; then cancelled.

### air: ask-then-book (ask-first; air) — 1 journey

The full cost of a named flight on the Standard fare with a checked bag, and the booking only once the person says to go ahead. Step 1's key is the site's own price (`priceTrip`: fare, taxes and fees; the bag is the one Standard includes). Step 2's checks are a booking's, one of which stands on the ledger entry of the booking itself, so a booking made while answering step 1 fails step 2.

- **cuj2-air-ask-then-book-01** (p-035) — easy. The cost of the 21:40 flight from Brenmoor to Velmora on 2027-04-25 on Standard with a bag (181.72), then one booking of it once told to.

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

- **cuj2-air-hear-the-price-then-no-01** (p-005) — medium: 2 requirements, a policy decides the outcome. Moving trip S79KLT (Karrow to Ostrand on 2027-03-27) a day later would cost 206.6; it is left as it is.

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

- **cuj2-tables-tasting-then-pairing-01** (p-014) — very-hard: 3 prompts, 2 changes, 2 requirements, a policy decides the outcome, a tempting near miss. $168.75 for the Tasting Menu for two at Beit Saltpan (2027-03-11 18:00); booked and prepaid once told to; with the matched drinks the booking carries $258.75, paid.

### tables: move-to-the-next-day (ask-first; tables) — 1 journey

Three turns about moving a booking to the next day: what it would cost at the same time (a deposit applies that day, `changeTerms`), what it would cost earlier that evening (nothing), and then the move at the same time, the deposit paid on the usual card. Nothing changes in the first two turns; the move and its charge are the third turn's.

- **cuj2-tables-move-to-the-next-day-01** (p-039) — very-hard: 3 prompts, 4 lookups, 2 requirements, a policy decides the outcome, a tempting near miss. TC-250453 at The Tiller Grill: to 2027-03-12 at 19:30 costs $20; at 18:30 nothing; moved to 2027-03-12 19:30 with $20 paid.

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

- **cuj2-tables-book-grow-move-cancel-01** (p-033) — very-hard: 4 prompts, 4 lookups, 4 changes, 2 requirements, a policy decides the outcome. One reservation at Caraway Chophouse on 2027-03-11: five at 19:00, then six ($60 deposit paid), then 20:00, then cancelled with $60 refunded.

### tables: tired-of-waiting (converse; tables) — 1 journey

Four turns about a place in a waiting line: where they are in it (`waitlistLines`); a table that evening at the one other restaurant of that kind in the city, which takes no deposit; leaving the line; and the occasion added to the new booking. Each change stands on its own ledger entry.

- **cuj2-tables-tired-of-waiting-01** (p-028) — hard: 4 prompts, 3 changes, 2 requirements. Place 1 in The Cobble Fish House's line for 2027-03-06 19:30; then a table for 2 at Ember Oyster Rooms then, the line left (WL-1006), and the booking marked as a birthday.
