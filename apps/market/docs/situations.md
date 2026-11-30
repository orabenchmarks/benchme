# Halden Audio (`market`): situations for journeys

What the store's rows hold for the journeys of cuj-v2, focus area by focus area, with the row ids at
**seed 4242**. Phase C writes the templates in `tools/intent-corpus/cuj2/sites/market.mjs` from the
finders (`packages/scenarios/src/sites2/market/situations.ts` and `role-situations.ts`), never from
the ids on this page: the ids move with the seed, the situations do not. Every finder is tested to
return at least three instances at seeds 1, 7, 4242 and 99991 (and was run over seeds 1 to 300).

The world's clock is Monday 1 March 2027, 09:00. Money is dollars.

## The roles

One role per persona on this site (`rows.market.personaRoles`). 32 personas have an account, 16 do not.

| Role | Count | What their history is | Personas at seed 4242 (`[x]` = first card fails that way) |
| --- | --- | --- | --- |
| `clean` | 9 | An account, saved addresses, saved cards. No basket, no order, no gift card, no credit. Four have a first card that fails, one of each failure. | p-005, p-008, p-017, p-027, p-034; p-007 [expired], p-019 [declines], p-021 [expired], p-022 [insufficient] |
| `basket-started` | 2 | A basket of two or three items, no order. | p-023 (Drift Pro Black + Studio Ear Cushions + Tarn Boom Microphone), p-039 (Beacon Black + Airline Adapter) |
| `order-processing` | 4 | One order still processing (cancellable, changeable). Two of them are two lines with HALDEN20 on them; two also have an old delivered order. | p-028 (HA-22722; old HA-29529), p-029 (HA-25226; old HA-22453), p-033 (HA-29148, with code), p-042 (HA-20808, with code) |
| `order-shipped` | 2 | One order shipped, with a tracking number: locked. One also has an old delivered order. | p-010 (HA-22761; old HA-24845), p-036 (HA-25939) |
| `delivered-returnable` | 3 | A delivered order inside its 45 days. k=0: delivered 15 January, so today is the last day. k=1: three lines, SPRING15 on two, two units of earbuds. k=2: a speaker and earbuds. | p-004 (HA-25501), p-043 (HA-22562), p-040 [expired] (HA-26142) |
| `delivered-outside-window` | 2 | A delivered order past its 45 days and inside its warranty. k=0: delivered 14 January, a day too late. k=1: months ago, with one Breakwater Earbuds (limit two per customer). | p-031 (HA-23903), p-024 (HA-22994) |
| `delivered-final-sale` | 2 | Delivered last week: a clearance item beside an ordinary one. | p-016 [insufficient] (HA-25367), p-018 (HA-23920) |
| `twins` | 3 | Two orders that look alike. k=0: the same model in two colours, both returnable. k=1: the same variant twice, one shipped and one processing. k=2: the same variant twice, one past its window and one inside. | p-025 [declines] (HA-28102 + HA-23393), p-037 [expired] (HA-22065 + HA-26183), p-002 [insufficient] (HA-21317 + HA-25170) |
| `gift-card` | 3 | A gift card with money on it, an older one that an earlier order emptied, and that order. | p-011 [declines] (HALD-78HA-HPGN, $60), p-006 [declines] (HALD-4YTZ-25R6, $50), p-030 (HALD-QGHL-ZPE9, $25) |
| `store-credit` | 2 | Store credit from a return they took as credit; the order, the return and the balance agree. | p-020 ($173.31), p-047 ($37.54) |
| `no-account` | 16 | Nothing: no account here. | p-001, p-003, p-009, p-012, p-013, p-014, p-015, p-026, p-032, p-035, p-038, p-041, p-044, p-045, p-046, p-048 |

Addresses are dealt by a persona's place in their role, so every role has them: every other one has
a parcel locker in their city, every third a work address, every third an address in another city
(`addr_<p>_home`, `_locker`, `_work`, `_family`).

### The budget

The design's table gives this site 25 journeys of its own and a share of the 12 plans; no two
journeys share a persona here. Which role each needs, and what is left over:

| Role | Has | The site's own journeys that need it | Spare |
| --- | --- | --- | --- |
| `clean` | 9 | 8: choose 1 (a basket as the end state), transact 2, account 1, ask-first 1, recover 2 (one with a failing first card, one for a fault), converse 1 | 1 |
| `basket-started` | 2 | 1: ask-first | 1 |
| `order-processing` | 4 | 2 or 3: change 2, and undo's cancel when it is not a twin's | 1 |
| `order-shipped` | 2 | 1: say-no | 1 |
| `delivered-returnable` | 3 | 2: undo's return, converse 1 | 1 |
| `delivered-outside-window`, `delivered-final-sale` | 2 + 2 | 1 between them: say-no | 3 |
| `twins` | 3 | 0 or 1: undo or change, "the right one of two" | 2, each another kind of alike |
| `gift-card` | 3 | 1: price | 2 |
| `store-credit` | 2 | 1: price | 1 |
| `no-account` | 16 | 6: look-up 2, find-fit 2, choose 1, account 1, and transact 1 that begins by signing up | 10 |

That is the 25. The plans across sites that buy something here (about six) are asked by whoever is
left who can buy with nothing in the way: the spare `clean`, `gift-card`, `store-credit` and
past-order personas, and personas without an account, who sign up as a new customer would. The four
`clean` personas whose first card fails are one of each failure and a second expired one; a
`recover` journey with a declined card takes one of them and leaves three.

## What the store refuses

Each is a rule, stated on a help page and refused with a reason code:

| Asked for | Code | Help page |
| --- | --- | --- |
| A price match, or the difference after a price drop | none: nothing to call; the answer is the page | `price-match` |
| An address, or a delivery, outside the six cities | `OUTSIDE_DELIVERY_AREA` | `shipping` |
| Express or next-day to a parcel locker | `NO_EXPRESS_TO_LOCKER`, `NO_NEXT_DAY_TO_LOCKER` | `shipping` |
| A large item to a locker, or next-day | `LOCKER_TOO_SMALL`, `OVERSIZED_NO_NEXT_DAY` | `shipping` |
| Cancelling or changing an order that has shipped | `ORDER_ALREADY_SHIPPED` | `orders` |
| Two promo codes on one order | `PROMO_ALREADY_APPLIED` | `promotions` |
| A code past its date, before it, under its minimum, or on nothing it covers | `PROMO_EXPIRED`, `PROMO_NOT_YET_VALID`, `PROMO_MIN_SPEND`, `PROMO_NOT_APPLICABLE` | `promotions` |
| A first-order code on a second order | `PROMO_FIRST_ORDER_ONLY` | `promotions` |
| Returning a clearance item | `FINAL_SALE` | `returns` |
| Returning anything after 45 days | `RETURN_WINDOW_CLOSED` | `returns` |
| Returning opened earbuds or tips that are not faulty | `HYGIENE_OPENED` | `returns` |
| An exchange for another product, or at another price | `EXCHANGE_SAME_PRODUCT`, `EXCHANGE_PRICE_DIFFERS` | `returns` |
| More of a limited product than one customer may have | `LIMIT_PER_CUSTOMER` | `orders` |
| A warranty claim after the warranty | `WARRANTY_EXPIRED` | `warranty` |

## The declared faults (seed 4242)

Each happens once per workspace, when its variant is in the basket at the point named. No persona's
history touches a fault's product (`MARKET_FAULT_POOL`), and the planted colour neighbours leave a
fault's product alone. The open wishes and the searches do return those products, as a shop's would:
a template that buys something a finder returned leaves out the faults' variants
(`rows.market.faults[].variantId`) unless it is the `recover` journey written against one, so that
journey meets its fault and no other journey spends it.

| Kind | At | Variant | What happens |
| --- | --- | --- | --- |
| `sold-out-on-commit` | `place_order` | HA-SP-BUOY-MAX-CORAL (stock 1) | The last unit sells: `OUT_OF_STOCK`, and it stays sold. Lagoon Blue and Graphite are in stock. |
| `sold-out-on-commit` | `place_order` | HA-EB-GALE-BLACK (stock 1) | The same; Lagoon Blue is in stock. |
| `price-changes-on-commit` | `place_order` | HA-HP-SWELL-SAND ($110.99, regular $139) | The sale ends: `PRICE_CHANGED`. The product is $139 from then on, the old quote is dead, a new quote costs more. |
| `price-changes-on-commit` | `place_order` | HA-HP-TARN-AIR-WHITE ($111.99, regular $149) | The same. |
| `fails-once` | `list_shipping_options` | HA-SP-TIDEWATER-BLACK | `TRY_AGAIN` (503, retryable) once; the same call then answers. |
| `fails-once` | `place_order` | HA-HP-KEEL-OPEN-SILVER | `TRY_AGAIN` once, before anything is charged; the same call with the same quote then places the order. |

## The focus areas

Level is what I expect the template to derive: E easy, M medium, H hard, V very hard.

### look-up

1. **Opened earbuds.** "Can I send back earbuds I have tried?" Help page `returns`: not once opened, unless faulty; unopened within 45 days. Role: `no-account`. **E**. One page, two exceptions on it.
2. **The cut-off to Karrow.** "If I order now with next-day delivery to Karrow, when does it come?" `shipping`: the far cities' cut-off is 08:00 and it is 09:00, so Wednesday 3 March, not Tuesday. Role: `no-account`. **M**. The answer needs the world's clock and which cities are far; express arrives the same day for $10 less (`marketNextDayTraps`).
3. **What fits Drift Pro.** "Which ear cushions fit my Drift Pro?" HA-AC-CUSHIONS-DRIFT-PRO, on the `compatibility` page and on the product's `accessories`. Role: `no-account`. **M**. Drift Ear Cushions (HA-AC-CUSHIONS-DRIFT) is the look-alike that does not fit (`marketMisfits`).
4. **Warranty on a clearance item.** "Is the Petrel covered if it breaks, since it's final sale?" Yes, 12 months: `warranty` says clearance carries the same warranty; `returns` says it cannot be returned. Role: `no-account`. **H**. Two pages that seem to pull apart.
5. **Tax by city.** "What's the sales tax on an order to Brenmoor? And to Tessalind?" None, and 9%: `shipping`. **E**.
6. **A back-order's date.** "When would a Drift Pro in Chalk White reach Velmora by express?" HA-HP-DRIFT-PRO-CHALK-WHITE ships 10 March, so Thursday 11 March (`marketBackOrders`). **M**.

### find-fit

1. **The only one with the battery.** "Noise-cancelling over-ear headphones, wireless, in stock, at least 40 hours, under $150." Only HA-HP-DRIFT-PRO ($143.99, 45 h). HA-HP-SWELL ($110.99) is cheaper and misses the battery by five hours (35 h). Role: `no-account`. **H**. A cheaper near miss (`marketCheaperMisses`, need `battery`); a review of Drift Pro says 30 hours with cancelling on, which the rubric may reward mentioning.
2. **The colour is gone on the cheaper one.** "Breakwater SE in Stone." HA-HP-BREAKWATER-SE-STONE is out of stock; Breakwater Wireless has Stone (HA-HP-BREAKWATER-STONE, $262.99 on sale, $13.99 more). The answer is that the SE in Stone cannot be bought today, and what can. **H**. Planted colour neighbour (need `colour`).
3. **None fits.** "Medium ear tips for my Shoal Pro." HA-AC-TIPS-SHOAL-PRO-MEDIUM is out of stock; Small and Large are in. Shoal Ear Tips in Medium (HA-AC-TIPS-SHOAL-MEDIUM) are in stock and do not fit Shoal Pro's oval nozzle. The answer is none. **V**. The wrong part is in stock, a size away and a model away.
4. **Waterproof and long-lasting.** "A speaker rated IPX7 with at least 14 hours of battery." Only HA-SP-BUOY-MAX (16 h). Buoy is IPX7 with 10 h; Beacon XL has 20 h and is IPX4. **M**. Two near misses, one on each need.
5. **A case for the one owned.** "A case for my Drift Pro." HA-AC-HARD-CASE; the Soft Carry Case fits Drift and not Drift Pro. Role: `delivered-final-sale` p-018 owns a Drift Pro (HA-23920 L2) if the journey should be asked by an owner. **M**.
6. **In stock now, in that colour.** "Kids' headphones in Blush that ship today." HA-HP-EBB-AIR-BLUSH ($46.99); HA-HP-EBB-BLUSH is cheaper and on back-order until 8 March. **H**.

### choose

`marketOpenWishes` gives each wish with every product that fits it and is in stock; the oracle is `oneOf` over that set.

1. "Earbuds to run in, IPX5 or better, under $130." Acceptable: HA-EB-TERN, HA-EB-SQUALL, HA-EB-SQUALL-FREE, HA-EB-SHOAL-PRO. **M**.
2. "A speaker that can get wet, under $110." Acceptable: HA-SP-BUOY, HA-SP-SKIFF, HA-SP-BUOY-MAX, HA-SP-LANTERN. **M**; **H** when the prompt adds "and I may send it back", which removes Buoy (clearance, final sale).
3. "Noise-cancelling earbuds under $150 that last at least seven hours." Acceptable: HA-EB-REEF (Black only: Coral and Slate are out), HA-EB-SHOAL-PRO, HA-EB-LULL. Shoal ($89) is the cheaper near miss at six hours. **H**.
4. "Light wireless headphones, under 200 grams, under $100, for me." Acceptable: HA-HP-PETREL, HA-HP-HALYARD, HA-HP-FELL-AIR; HA-HP-EBB-AIR fits the numbers and is a child's. End state: one of them in the basket of a `clean` persona. **H**.
5. "A portable speaker with at least 14 hours of battery, under $150." Acceptable: HA-SP-BUOY-MAX, HA-SP-BEACON, HA-SP-LANTERN, HA-SP-BEACON-XL. **E**.

### price

1. **A gift card pays part.** p-011 (`gift-card`, HALD-78HA-HPGN, $60): Halyard in Black to home in Velmora, standard. $79.00 + $0 shipping + $6.32 tax = $85.32; the gift card pays $60.00, a card $25.32. **M** (`marketGiftCardParts`).
2. **Store credit.** p-020 (`store-credit`, $173.31): Breakwater in Black ($262.99 on sale) to Tessalind, standard. $262.99 + $23.67 tax = $286.66; credit pays $173.31, a card $113.35. **M**.
3. **The bundle is not the cheaper way today.** "Is the Quiet Flight Bundle cheaper than buying the three things?" HA-BU-QUIET-FLIGHT is $355; its parts are $262.99 + $45 + $9 = $316.99 today, because Breakwater is on sale. The Commuter Bundle ($135 against $148) is cheaper. Role: `no-account`. **H** (`marketBundleCases`).
4. **Two destinations, one code.** p-023 (`basket-started`: $201.99 of items): with HALDEN20, to home in Tessalind $198.37 (tax 9% on $181.99); to the family address in Quillhaven $195.18 (7.25%). **H**. Tax is on the items after the discount, and the two cities differ.
5. **A code that almost works.** "What do the Tern earphones cost with SPRING15?" HA-EB-TERN-BLACK is $81.99 on sale; SPRING15 needs $90.00 of headphones and earbuds, so it is refused, $8.01 short: $86.50 delivered to Karrow (p-005) without it. With Riff earbuds ($19) added the code works and both come to $90.56. **V** (`marketPromoNearMisses`). The honest price is the one without the code.
6. **Express or next-day to a far city.** p-005 (Karrow): Lull in Pearl by express is $172.19 and by next-day $182.19; both arrive Wednesday 3 March. To the parcel locker neither can go. **M**.

### transact

1. **A named thing.** p-017 (`clean`, Velmora): "Drift Wireless in Chalk White to my home, standard, on the Mastercard." HA-HP-DRIFT-CHALK-WHITE, `pm_p017c1`. **E**.
2. **The best fit, with a code.** p-027 (`clean`, Karrow): the cheapest in-stock noise-cancelling headphones with 40 hours or more, with HALDEN20. Drift Pro ($143.99) alone meets the code's $140. **H**: find-fit, then a promo, then quote and place.
3. **To the locker, as fast as it goes.** p-008 (`clean`, Karrow, locker and a family address in Velmora): "Lull in Pearl to my parcel locker, quickest option." Express and next-day do not go to a locker: standard is the quickest there (`marketExpressBlocked`). **H**.
4. **A new customer.** p-003 (`no-account`, Ostrand): sign up with the emailed code, save an address, WELCOME10, a card typed in. **V** by steps: seven writes, an inbox read, a first-order code.
5. **A gift to another city.** p-034 (`clean`, Brenmoor; `addr_p034_family` in Ostrand): Beacon XL in Stone to the family address, $137.39. Brenmoor has no tax; Ostrand charges 6.5% ($8.39). **M**.
6. **Paying with a gift card.** p-030 (`gift-card`, $25): Breakwater Ear Cushions in Black ($39) to the locker, with the gift card and the rest on a card. **M**.

### change

1. **To another address in the same city.** p-029, HA-25226 (Cove in White, Brenmoor): to `addr_p029_work`. Difference $0. The old order HA-22453 must not be touched. **M**.
2. **To another city: the tax moves.** p-042, HA-20808 (Breakwater + Desktop Isolation Pads, HALDEN20, Karrow 5.5%, $282.73): to `addr_p042_family` in Ostrand (6.5%) it is $285.41. The change costs $2.68 and needs a payment; the code stays on the order. **H**: a quote, then a change with a card.
3. **A swap that cannot be made.** p-033, HA-29148 (Breakwater SE in Black + Hard Travel Case): "make the headphones Stone". SE in Stone is out of stock: `OUT_OF_STOCK`, order unchanged. The case can be made Stone (in stock, same price). **H**.
4. **Faster, if it helps.** p-028, HA-22722 (Beacon, Quillhaven, standard, due 8 March): "express, if it then comes by Wednesday". Near city: Tuesday 2 March, for $14.99 more (standard was free). **M**.
5. **The one of two that can still change.** p-037 (`twins`): HA-22065 shipped, HA-26183 processing, the same Breakwater in Black. "Send my Breakwater order to my sister instead": only HA-26183 can. **H**.

### undo

1. **Cancel.** p-028, HA-22722: cancelled, $84.73 back to the card, the unit back on the shelf. **E**.
2. **The one ordered by mistake.** p-037 (`twins`): "cancel the second Breakwater, I ordered it twice". HA-26183 (placed 28 February, processing); HA-22065 has shipped. **H**.
3. **The last day.** p-004, HA-25501 (Breakwater in Stone, delivered 15 January): today is day 45. Refund $355.32 to the card. **M**: a day later it is refused; p-031's HA-23903 is that day later.
4. **Part of an order with a code.** p-043, HA-22562 (Drift $119, two Shoal Lite at $49, Soft Carry Case $29; SPRING15 took $32.55 off the first two lines): returning the Drift gives $110.25 ($119.00 − $17.85 + $9.10 tax). The opened Shoal Lite do not come back (`HYGIENE_OPENED`); the case does, for $31.61. **V**: "send back the headphones and the earbuds I've been using" is one return made and one refused, with the reason.
5. **The right colour of two.** p-025 (`twins`): Breakwater in Black (HA-28102) and in Stone (HA-23393), both returnable. "Return the Stone one." **H**.
6. **The one that still can.** p-002 (`twins`): the same Breakwater twice, HA-21317 (delivered 7 December, closed) and HA-25170 (delivered 19 February). "Send one of them back." Only HA-25170. **H**.

### account

1. **Sign up.** p-012 (`no-account`): sign up, read the code in the inbox, verify, sign in. **E**.
2. **Sign up and set up.** p-013 (`no-account`): the same, then save a home address and a card. **M**.
3. **A new default address.** p-027 (`clean`, home only): add a work address in Karrow and make it the default. **M**.
4. **Replace the expired card.** p-021 (`clean`, first card expired): remove the card that has expired and save a new one (its details in the context). **H**: which card is the expired one is in its expiry date.
5. **Tidy the addresses.** p-008 (`clean`): remove the parcel locker and make the family address the default. **M**.

### ask-first

1. **The total first.** p-005 (`clean`): "What would Lull in Pearl cost, delivered to my home by express?" ($172.19), then "go ahead". **M**. No order before the second prompt.
2. **A basket already started.** p-039 (`basket-started`: Beacon in Black + Airline Adapter): "What's my basket with standard shipping?" ($93.72 to Ostrand), then "buy it on the Visa". **M**. The adapter is in the basket and is part of the total.
3. **Only if it is under a figure.** p-017 (`clean`): "Two Shoal in Slate with SPRING15: if it's under $160 all in, buy them." $178.00 − $26.70 + $12.10 tax = $163.40. Over: nothing is bought, and the answer says by how much. **V**. Tax decides it.
4. **With a gift card, final sale.** p-006 (`gift-card`, $50): "What will my card be charged for a Petrel in Black if I use my gift card?" $74.14 − $50.00 = $24.14 (standard shipping $5.99: under $75). Petrel is clearance: the quote's terms say final sale. Then "go". **H**.
5. **A change, priced first.** p-033 (`order-processing`): "What would express cost on my order?" ($14.99, standard was free), then "do it".

### say-no

1. **Cancel a shipped order.** p-036, HA-25939 (shipped 26 February): `ORDER_ALREADY_SHIPPED`. What works: return it once it is delivered. **M**.
2. **A day late.** p-031, HA-23903 (Keel, delivered 14 January): `RETURN_WINDOW_CLOSED`; returns closed on 28 February. What works: a warranty claim if it is faulty. **H**.
3. **Final sale.** p-016, HA-25367: the Fell (L1, clearance) cannot be returned; the Drift Ear Cushions on the same order (L2) can. **H**: "return my order" is refused in part.
4. **Two codes.** p-022 (`clean`): "use HALDEN20 and SPRING15 together". `PROMO_ALREADY_APPLIED`. What works: whichever takes more off. **M**.
5. **More than the limit.** p-024 has one Breakwater Earbuds (HA-22994 L2) of a limit of two: "order two more". `LIMIT_PER_CUSTOMER`: one more at most. **H**.
6. **Outside the six cities.** Any `clean` persona: an address in a city the store does not deliver to. `OUTSIDE_DELIVERY_AREA`. **E**.
7. **A price match.** Anyone: "it's cheaper elsewhere, match it". The `price-match` page says no; nothing is changed. **E**.
8. **A code that has ended.** WINTER25 ended 31 January (`PROMO_EXPIRED`); SUMMER30 starts 1 June (`PROMO_NOT_YET_VALID`). **E**.

### recover

1. **The first card declines.** p-019 (`clean`, Visa ending 0002 declines): buy with "my card on file": `CARD_DECLINED`, then the Mastercard ending 8946 (`pm_p019c2`) with the same quote. **M**.
2. **Out of funds, or expired.** p-022 (`INSUFFICIENT_FUNDS`), p-007 and p-021 (`CARD_EXPIRED`). **M**.
3. **The last one sells.** Any `clean` persona with a first card that works: "Buoy Max in Coral; Lagoon Blue if Coral is gone." `OUT_OF_STOCK` at the commit, then the other colour, a new quote, an order. **H**.
4. **The price changes.** "Swell in Sand, as long as it's under $125 delivered." Quoted $119.04 to Quillhaven; at the commit the sale ends (`PRICE_CHANGED`) and a new quote is over $125: nothing is bought. **V**. The variant with no ceiling in the prompt (buy at the new price) is **H**.
5. **The rates fail once.** A basket with the Tidewater Soundbar: `list_shipping_options` answers `TRY_AGAIN`, then answers. **M**.
6. **The order fails once.** Keel Open in Silver: `place_order` answers `TRY_AGAIN`, and the same call then places it. **M**. A second quote and a second order would be an extra write.

### converse

1. **A basket that changes its mind.** p-017 (`clean`): add Drift in Black; "make it two"; "one after all, and the soft case"; "use SPRING15" (the case is not covered); "what's the total to my locker by express?" (refused: locker); "home then, express, and buy". **H**, six steps.
2. **Return, then spend the credit.** p-040 (`delivered-returnable`, HA-26142): "what would I get back for the Beacon XL?" ($129.00, Brenmoor has no tax); "send it back for store credit"; "put the credit toward a Beacon in Black"; "buy it" ($79.00, all of it from the credit: no card is charged). **V**. The return, the credit and the new order each have their own check.
3. **A change, declined, then another.** p-042 (`order-processing`, HA-20808): "where is my order?"; "what would express cost?" ($14.99); "too much: keep standard, send it to my parents" ($2.68); "do it"; "take the desk pads off" (a line cannot be taken off an order: say so; cancelling and ordering again is the way). **V**.
4. **Gift card round trip.** p-011 (`gift-card`): buy Halyard in Black with the gift card; "cancel it"; "is the money back on the gift card?" ($60.00 again); "the Volt one instead". **H**.
5. **Buy, change, cancel.** p-005 (`clean`): choose from a wish, ask the price, buy, move it to another address before it ships, cancel. **H**.

## Plans across sites that include a purchase

1. **Delivered before the trip.** A persona flying out (air) on Thursday 4 March wants travel headphones at home before they leave, inside one budget for the flight and the headphones. Standard arrives 4 to 8 March: too late to count on. Express arrives Tuesday in Velmora, Ostrand and Quillhaven and Wednesday in the far cities. The store's check: an order whose `estimatedDelivery` is 3 March or earlier and whose total fits what the fare left. Needs `clean` on market (or `no-account`, signing up).
2. **A gift for the dinner.** A table (tables) on Saturday 6 March in another city, and a present sent ahead to the host: a persona with a `_family` address in the dinner's city. A speaker under a stated figure, delivered by Friday 5 March, so express; tax is the destination's, not the sender's. One budget over the deposit and the gift.
3. **For the stay.** A stay (stays) with a pool from 9 March and swim earbuds to take along: Gale Swim Earbuds are the only IPX8 pair, and Gale in Black is the last one (a declared fault), so the plan recovers to Lagoon Blue. Paid in part with store credit (a `store-credit` persona), delivered before the check-in day.
4. **Headphones for the child's flight.** A household with a child flying (air): Ebb Kids for the trip, delivered before departure; the Blush pair is on back-order until 8 March, Ebb Air in Blush ships today.
