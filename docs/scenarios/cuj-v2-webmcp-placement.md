# cuj-v2: where each page offers its tools

A cuj-v2 site registers its WebMCP tools page by page. This file is the review
of that placement for the six sites, done for release 0.16.0: what every kind
of page lets a person do, the tools it registered before, what was wrong, and
the tools it registers now.

## The rule

**A page registers a tool for each thing a person can do on that page, and no
other.**

A browser that implements WebMCP shows whatever drives it the tools of the
page it is on. If the payment page is the only page with a "Pay and book"
button, it is the only page that offers `book_stay`. Something that uses the
tools then moves through the site the way a person does: it searches, opens a
place, has it priced, and reaches the payment page before it can pay. A tool
offered on a page with no such control would let it skip the steps a person
cannot skip, and a control with no tool would leave it doing by clicks what
the page could have offered as a call.

How the rule is read, the same way on every site:

- The unit is the **kind of page** (`<body data-page="…">`). Pages of one kind
  count together: a booking's own page, its change form and its cancel form
  are all `booking` on the stays site, so the kind offers what any of them
  does.
- A tool that **does** something belongs where the form or button that does
  it is: the tool that books on the page that books, the tool that prices or
  holds on the page whose form prices or holds.
- A **get** tool belongs where the page is about that one record: a stay's
  page, an order's page.
- A **list** tool belongs where the page shows those records: as a list, as a
  card that shows the next one, or as the choices of a control that takes one
  (saved addresses to send an order to, the people of an account to book for).
- A **link is not a control** for what the page behind it does. A results page
  that links to each place does not read a place. A list of orders that links
  to each order does not read an order.
- A record that only lends a field to another page is not shown there: a
  plan's name beside a price is not the plan's coverage.
- **Site-wide tools stay site-wide**: the search (every page has the search in
  its header), signing in and out, the account and its saved cards, and each
  site's help or policy lists. They were not reviewed.

MCP and REST have no pages. Both offer every tool, as before. Only what a page
registers through WebMCP changed, and no tool's name, description, input,
output or error codes did.

The placement is held three ways: each site's own tests (`pages.test.ts`,
`tools.test.ts`, `doors.test.ts`, `store.test.ts`), the tool catalogs
(`compose/specs/tools/<site>.json`, checked against the code in CI), and the
native proof (`tools/sites-e2e/webmcp-native.spec.ts`), which opens a page of
every kind in a browser and compares the browser's own list with the catalog.

## What changed, in short

| Site | Tools taken off pages | Tools put on pages |
| --- | --- | --- |
| `stays` | `get_stay` off results and review; `book_stay` off review; `list_bookings` off confirmation, booking and account; `get_booking` off bookings and account | none |
| `market` | `get_product`, `list_product_reviews`, `add_to_cart` off home, collection and search (and `get_product` off basket); the four basket tools off checkout; `check_gift_card` off basket; `list_orders` off order and returns; `get_order` off returns and account; `cancel_order`, `quote_order_change`, `change_order`, `list_returns` off account; `start_return`, `request_warranty_claim` off returns | `list_addresses` on order |
| `air` | `get_itinerary` off results and review; `get_seat_map` off itinerary and trip; `get_flight_status` off trips and trip; `book_trip` off review; `list_trips` off account; `get_trip` off account and trips; `quote_trip_change` off trip; `get_membership` off review; `list_travel_credits` off review and payment | none |
| `tables` | `find_tables` off home, results and reservation; `get_restaurant` off results; `get_reservation` off account; `change_reservation` off payment | `get_reservation` and `hold_table` on review |
| `tickets` | `get_event` off listing; `list_showtimes` off home; `get_venue` off event and seats; `get_help_topic` off event, seats, review, payment and order; `list_orders` off order; `get_order` off account; `get_membership` off review and payment | `list_showtimes` on order |
| `care` | `get_provider` off results and review; `list_clinics` off results; `get_clinic` off provider; `list_insurance_plans` off account and review; `list_prescriptions` off account; `get_coverage` off provider and review; `list_appointments` off appointment; `get_appointment` off account | `list_insurance_plans` on home and results; `list_prescriptions` on home; `list_dependants` on home and results |

The tables below give only each site's own tools. "Site-wide only" means the
kind registers nothing beyond the site-wide ones.

## stays (Larchmere Stays)

Site-wide: `search_stays` and the kit's nine (`sign_up`, `verify_email`,
`sign_in`, `sign_out`, `whoami`, `get_account`, `list_payment_methods`,
`add_payment_method`, `remove_payment_method`).

| Page kind | Where | What a person can do there | Tools before | Tools now | Gap found |
| --- | --- | --- | --- | --- | --- |
| `home` | `/`, `/destinations` | Search; follow links to cities and picked places | site-wide only | site-wide only | none |
| `results` | `/search` | Search again, filter, sort; cards link to each place | `get_stay` | site-wide only | The cards only link to a place |
| `stay` | `/stays/:id` | Read the place, its rooms and rates; with dates, see each rate priced in full and what is left; read its reviews, paged; "Reserve" leads on | `get_stay`, `list_stay_reviews`, `quote_stay` | unchanged | none |
| `review` | `/book` | Choose extras and a promo code and have the stay priced ("Update price"); "Continue to payment" makes the quote | `get_stay`, `quote_stay`, `book_stay` | `quote_stay` | Nothing here books; the page is about the request, not the place |
| `payment` | `/book/pay` | Choose a saved card or type one; "Pay and book" | `book_stay` | unchanged | none |
| `confirmation` | `/bookings/:id/confirmed` | Read the booking just made | `list_bookings`, `get_booking` | `get_booking` | No list on the page |
| `bookings` | `/bookings` | See the list of trips; each links to its booking | `list_bookings`, `get_booking` | `list_bookings` | The rows only link to a booking |
| `booking` | `/bookings/:id`, `…/change`, `…/change/confirm`, `…/cancel` | Read the booking; price a change of dates or room; confirm and pay the change; cancel | `list_bookings`, `get_booking`, `quote_booking_change`, `change_booking`, `cancel_booking` | `get_booking`, `quote_booking_change`, `change_booking`, `cancel_booking` | No list on these pages |
| `account` | `/account`, `/account/payment-methods` | Read the profile; create an API token; manage saved cards | `list_bookings`, `get_booking` | site-wide only | Trips are only a link in the account's menu |
| `help` | `/help`, `/help/:topic`, `/offers`, every page not found | Read help and offers | site-wide only | site-wide only | none |
| `auth` | `/login`, `/signup`, `/verify` | Sign in, sign up, verify | site-wide only | site-wide only | none |

Controls no tool does: the newsletter form, the cookie notice, "Create a
token" on the profile. The offers page lists promo codes that no tool lists.

## market (Halden Audio)

Site-wide: `search_products`, `list_policies`, `get_policy`, `get_cart` and
the kit's nine.

| Page kind | Where | What a person can do there | Tools before | Tools now | Gap found |
| --- | --- | --- | --- | --- | --- |
| `home` | `/` | Follow links to collections and products; read three picked review quotes; search | `get_product`, `list_product_reviews`, `add_to_cart` | site-wide only | No product is shown or added here |
| `collection` | `/collections/:slug` | Filter, sort and page a list; cards are links | `get_product`, `list_product_reviews`, `add_to_cart` | site-wide only | Same |
| `search` | `/search` | The same list, with the search box | `get_product`, `list_product_reviews`, `add_to_cart` | site-wide only | Same |
| `product` | `/products/:slug` | Read the product, its variants and stock; read its reviews, paged; "Add to basket" | `get_product`, `list_product_reviews`, `add_to_cart` | unchanged | none |
| `basket` | `/basket` | Change a line's quantity; remove a line; apply or remove a promo code; add a suggested accessory | `get_product`, `add_to_cart`, `update_cart_item`, `remove_from_cart`, `apply_promo_code`, `remove_promo_code`, `check_gift_card` | `add_to_cart`, `update_cart_item`, `remove_from_cart`, `apply_promo_code`, `remove_promo_code` | No product page and no gift card field on the basket |
| `checkout` | `/checkout/address`, `/shipping`, `/gift-card`, `/review`, `/payment` | Choose a saved address or add one; see the ways to ship; check a gift card; see gift cards and store credit; have the order priced; pay and place it | the four basket tools, `list_shipping_options`, `quote_order`, `place_order`, `list_addresses`, `add_address`, `check_gift_card`, `list_gift_cards`, `get_store_credit` | the same without the four basket tools | The checkout only links back to the basket |
| `order` | `/orders/:id`, `…/confirmed`, `…/cancel`, `…/change`, `…/change/confirm`, `…/return`, `…/warranty` | Read the order with its returns; cancel; change it (choosing among the saved addresses) and confirm; start a return; open a warranty claim | `list_orders`, `get_order`, `cancel_order`, `quote_order_change`, `change_order`, `start_return`, `list_returns`, `request_warranty_claim` | `get_order`, `cancel_order`, `quote_order_change`, `change_order`, `start_return`, `list_returns`, `request_warranty_claim`, `list_addresses` | No orders list here; the change form shows the saved addresses and had no tool for them |
| `returns` | `/returns`, `/returns/:id` | See the returns and one return with its label | `list_orders`, `get_order`, `start_return`, `list_returns`, `request_warranty_claim` | `list_returns` | Returns and claims are started on an order's pages |
| `account` | `/account`, `/orders`, `/account/addresses`, `/account/wallet`, `/account/payment-methods` | See the orders list; add, edit, remove an address; see gift cards and credit; check a gift card; saved cards | `list_orders`, `get_order`, `cancel_order`, `quote_order_change`, `change_order`, `list_returns`, `list_addresses`, `add_address`, `update_address`, `remove_address`, `check_gift_card`, `list_gift_cards`, `get_store_credit` | `list_orders`, `list_addresses`, `add_address`, `update_address`, `remove_address`, `check_gift_card`, `list_gift_cards`, `get_store_credit` | What is done to an order is done on the order's pages |
| `help` | `/help`, `/help/:topic`, every page not found | Read help | site-wide only | site-wide only | none |
| `auth` | `/login`, `/signup`, `/verify` | Sign in, sign up, verify | site-wide only | site-wide only | none |

Controls no tool does: the newsletter form, the cookie notice. An order's page
lists its warranty claims and no tool reads them; a held quote is shown again
on the review and payment steps and no tool reads one. Worth a look later: the
orders list (`/orders`) is an `account` page while the returns list has a kind
of its own, so `list_orders` is also offered on the addresses and wallet pages.

## air (Tallowmere Air)

Site-wide: `search_flights`, `list_policies`, `get_policy` and the kit's nine.

| Page kind | Where | What a person can do there | Tools before | Tools now | Gap found |
| --- | --- | --- | --- | --- | --- |
| `home` | `/`, `/destinations` | Search; look up a flight's status by number and date | `get_flight_status` | unchanged | none |
| `results` | `/flights` | Read a day's itineraries, filter, sort; fare buttons link to the fare page | `get_itinerary` | site-wide only | The page lists; it does not show one itinerary |
| `itinerary` | `/book/fare`, `/book/passengers` | Read the itinerary with every fare; choose a fare; name travellers; see the trip priced | `get_itinerary`, `get_seat_map`, `quote_trip` | `get_itinerary`, `quote_trip` | No seat map on either page |
| `seats` | `/book/seats`, `/book/extras` | Read the seat map, pick seats, choose bags and extras, each repriced | `get_seat_map`, `quote_trip` | unchanged | none |
| `review` | `/book/review` | See the whole trip priced; reprice with travel credit; "Continue to payment" makes the quote | `get_itinerary`, `quote_trip`, `book_trip`, `get_membership`, `list_travel_credits` | `quote_trip` | Nothing here books; the page shows a saving and a balance, not the membership or the credits |
| `payment` | `/book/pay` | Choose a saved card or type one; "Pay and book" | `book_trip`, `list_travel_credits` | `book_trip` | Only the quote's own credit line is shown |
| `confirmation` | `/trips/:id/confirmed` | Read the booked trip | `get_trip` | unchanged | none |
| `trips` | `/trips` | List the trips; each links to its trip | `get_flight_status`, `list_trips`, `get_trip` | `list_trips` | A list with links; no status lookup |
| `trip` | `/trips/:id`, `/trips/:id/cancel` | Read the trip; cancel it; the changes are links to the change pages | `get_seat_map`, `get_flight_status`, `get_trip`, `quote_trip_change`, `cancel_trip` | `get_trip`, `cancel_trip` | No seat map, no status lookup, and a change is priced on a page of another kind |
| `change` | `/trips/:id/change`, `/bags`, `/name`, `/seats`, `/change/confirm` | See the trip's parts; price a change; read the seat map; pay or confirm the change | `get_seat_map`, `get_trip`, `quote_trip_change`, `change_trip` | unchanged | none |
| `status` | `/status` | One flight's status; a route's board | `get_flight_status` | unchanged | none |
| `account` | `/account`, `/account/payment-methods` | Read membership and travel credits; profile; saved cards | `list_trips`, `get_trip`, `get_membership`, `list_travel_credits` | `get_membership`, `list_travel_credits` | Trips are only a link |
| `help` | `/help`, `/help/:id`, `/fares`, `/tailwind`, every page not found | Read policies | site-wide only | site-wide only | none |
| `auth` | `/login`, `/signup`, `/verify` | Sign in, sign up, verify | site-wide only | site-wide only | none |

Controls no tool does: the fare alerts form, the cookie notice, "Create a
token", and the status board of a whole route (`get_flight_status` takes one
flight). Worth a look later: `/destinations` is a `home` page with no status
form; the passengers step shares `itinerary` and the extras step shares
`seats`, so each offers one tool its own page has no control for.

## tables (Thistlecombe Tables)

Site-wide: `search_restaurants`, `list_reservations` and the kit's nine.

| Page kind | Where | What a person can do there | Tools before | Tools now | Gap found |
| --- | --- | --- | --- | --- | --- |
| `home` | `/` | Search; follow links to cities, cuisines and restaurants; see their next table | `find_tables` | site-wide only | No restaurant's day is shown; the times on cards are the search's own |
| `results` | `/restaurants`, `/collections/:slug` | Search again, filter, sort; cards and time buttons link to the restaurant | `get_restaurant`, `find_tables` | site-wide only | A list that links to each restaurant |
| `restaurant` | `/restaurants/:id` | Read the restaurant, its menu, its free tables for a day and a party; hold a table; join the waitlist; ask for private dining | `get_restaurant`, `list_menu`, `find_tables`, `hold_table`, `join_waitlist`, `request_private_dining` | unchanged | none |
| `review` | `/hold/:id`, `/reservations/:id/change/review` | Read the held table; confirm it; add the drinks pairing (a new hold); on a change, see the reservation as it is beside the new table and confirm | `get_hold`, `book_table`, `change_reservation` | `get_reservation`, `hold_table`, `get_hold`, `book_table`, `change_reservation` | The reservation shown and the pairing form had no tool |
| `payment` | `/hold/:id/pay` | See what is due; choose a card; "Pay and book" | `get_hold`, `book_table`, `change_reservation` | `get_hold`, `book_table` | Nothing here changes a reservation |
| `reservation` | `/reservations/:id`, `…/confirmed`, `…/change`, `…/cancel` | Read the reservation; pick a new date, time or party and hold the new table; cancel | `find_tables`, `get_reservation`, `hold_table`, `change_reservation`, `cancel_reservation` | `get_reservation`, `hold_table`, `change_reservation`, `cancel_reservation` | The change form lists seating times from the opening hours, not the free tables |
| `account` | `/reservations`, `/reservations/waitlist`, `/account`, `/account/payment-methods` | The reservations list; places in line, and leaving one; private dining requests; profile; saved cards | `get_reservation`, `list_waitlist_entries`, `list_private_dining_requests`, `cancel_waitlist_entry` | `list_waitlist_entries`, `list_private_dining_requests`, `cancel_waitlist_entry` | The list only links to each reservation |
| `help` | `/help`, `/help/:topic`, every page not found | Read help | site-wide only | site-wide only | none |
| `auth` | `/login`, `/signup`, `/verify` | Sign in, sign up, verify | site-wide only | site-wide only | none |

Controls no tool does: the newsletter form, the cookie notice, "Create a
token", and the results' seating and rating filters (`search_restaurants` has
no input for either).

## tickets (Orrowen)

Site-wide: `search_events`, `list_help_topics` and the kit's nine.

| Page kind | Where | What a person can do there | Tools before | Tools now | Gap found |
| --- | --- | --- | --- | --- | --- |
| `home` | `/` | See featured events and six venue cards; search | `list_showtimes`, `list_venues` | `list_venues` | No list of showtimes on the page |
| `listing` | `/whats-on` | Filter and sort events (by venue among others); see each event's showtimes for the day | `get_event`, `list_showtimes`, `list_venues` | `list_showtimes`, `list_venues` | The rows only link to an event |
| `event` | `/events/:id` | Read the event; its showtimes by city, day and venue; for a live event, each night's prices and what is sold out | `get_event`, `list_showtimes`, `get_seat_map`, `get_venue`, `get_help_topic` | `get_event`, `list_showtimes`, `get_seat_map` | The venue and the help are links |
| `venue` | `/venues`, `/venues/:id` | List the venues; read one; what is on there | `list_showtimes`, `list_venues`, `get_venue` | unchanged | none |
| `seats` | `/showtimes/:id/seats` | See the seat map and prices; choose tickets, seats, fare, extras; hold them | `get_seat_map`, `get_venue`, `get_help_topic`, `hold_seats` | `get_seat_map`, `hold_seats` | No venue and no help topic shown |
| `review` | `/holds/:id` | Read the hold | `get_help_topic`, `get_hold`, `get_membership` | `get_hold` | The terms and the member saving are the hold's own |
| `payment` | `/holds/:id/pay` | Choose a card; pay, or confirm an exchange | `get_help_topic`, `get_hold`, `buy_tickets`, `exchange_tickets`, `get_membership` | `get_hold`, `buy_tickets`, `exchange_tickets` | Help is a link |
| `order` | `/orders/:id`, `…/confirmed`, `…/exchange`, `…/refund` | Read the order; refund it; on the exchange page, pick another showtime and see the member's free exchanges left | `get_help_topic`, `list_orders`, `get_order`, `refund_order`, `get_membership` | `list_showtimes`, `get_order`, `refund_order`, `get_membership` | The exchange page lists showtimes and had no tool for them; no orders list here |
| `account` | `/account/orders`, `/account/membership`, `/account`, `/account/payment-methods` | List orders; read the membership; profile; saved cards | `list_orders`, `get_order`, `get_membership` | `list_orders`, `get_membership` | The list only links to each order |
| `help` | `/help`, `/help/:slug`, `/reel-club`, every page not found | List and read help topics | `get_help_topic` | unchanged | none |
| `auth` | `/login`, `/signup`, `/verify` | Sign in, sign up, verify | site-wide only | site-wide only | none |

Controls no tool does: the newsletter form, the cookie notice, "Create a
token", and the listing's "anything live" choice (`search_events` has no word
for it).

## care (Calvenor Health)

Site-wide: `search_providers`, `list_help_topics`, `get_help_topic` and the
kit's nine.

| Page kind | Where | What a person can do there | Tools before | Tools now | Gap found |
| --- | --- | --- | --- | --- | --- |
| `home` | `/` | Search for care, choosing who it is for; signed in, see the next appointment and what can be refilled; read every clinic and the plans accepted | `list_clinics`, `list_appointments` | `list_clinics`, `list_insurance_plans`, `list_appointments`, `list_prescriptions`, `list_dependants` | The plans, the refills card and the "who is it for" choices had no tool |
| `results` | `/find` | Search, filter (by plan, by who the visit is for), sort; cards link to profiles | `get_provider`, `list_clinics` | `list_insurance_plans`, `list_dependants` | The cards only link; the two filters' choices had no tool |
| `provider` | `/clinicians/:id` | Read the profile; choose a kind of visit and who it is for; see the free times by week; choose a time and have it priced; see the referral on file | `get_provider`, `list_appointment_slots`, `get_clinic`, `estimate_visit_cost`, `list_dependants`, `get_coverage`, `list_referrals` | `get_provider`, `list_appointment_slots`, `estimate_visit_cost`, `list_dependants`, `list_referrals` | Clinics are linked; only the plan's name is shown beside a price |
| `clinic` | `/clinics`, `/clinics/:id` | Read every clinic, or one | `list_clinics`, `get_clinic` | unchanged | none |
| `review` | `/book` | See the estimate; change who the visit is for, which estimates again; confirm a visit paid at the clinic | `get_provider`, `list_insurance_plans`, `estimate_visit_cost`, `book_appointment`, `list_dependants`, `get_coverage` | `estimate_visit_cost`, `book_appointment`, `list_dependants` | Nothing of the clinician's record, the plans or the coverage is on the page |
| `payment` | `/book/pay` | Choose a card; pay and book | `book_appointment` | unchanged | none |
| `appointment` | `/appointments/:id`, `…/reschedule`, `…/cancel`, `…/booked` | Read the appointment; move it to another free time; cancel it | `list_appointment_slots`, `list_appointments`, `get_appointment`, `reschedule_appointment`, `cancel_appointment` | `list_appointment_slots`, `get_appointment`, `reschedule_appointment`, `cancel_appointment` | No list on these pages |
| `prescriptions` | `/prescriptions` | Read prescriptions; ask for a refill, choosing a pharmacy; read refill requests | `list_pharmacies`, `list_prescriptions`, `request_refill`, `list_refill_requests`, `list_dependants` | unchanged | none |
| `account` | `/appointments`, `/coverage`, `/family`, `/account`, `/account/payment-methods`, `/login`, `/signup`, `/verify` | The appointments list; coverage and referrals; add and remove children; profile; saved cards | `list_insurance_plans`, `list_appointments`, `get_appointment`, `list_prescriptions`, `list_dependants`, `add_dependant`, `remove_dependant`, `get_coverage`, `list_referrals` | `list_appointments`, `list_dependants`, `add_dependant`, `remove_dependant`, `get_coverage`, `list_referrals` | The list only links to each appointment; plans and prescriptions are behind links |
| `help` | `/help`, `/help/:id`, `/insurance`, `/pharmacies`, every page not found | Read help; the plans with their prices; the pharmacies | `list_pharmacies`, `list_insurance_plans` | unchanged | none |

Controls no tool does: the newsletter form, the cookie notice, "Create a
token". Worth a look later: the sign-in pages are `account` pages on this
site, so a visitor who is not signed in is offered the account's tools there
(each refuses until they sign in).

## Left as it is, on every site

- A page that says something is not there is a `help` page, so it offers what
  the help pages offer.
- A page that refuses (a price no longer held, a showing that was cancelled)
  keeps its kind without its form, and still offers the kind's tools; a call
  then gets the same refusal the form would.
- Tools are placed by the kind of page, not by its state: a cancelled
  booking's page still offers `cancel_booking`, which answers that it is
  already cancelled. The registration takes an abort signal
  (`window.__benchmeWebmcpUnregister()`), so a page can take its tools back
  when its state changes; no page does yet.
