# Larchmere Stays: the situations its rows hold

What a journey on `stays` can be written against: the role each persona has on the site, the bookings that go with
it, the declared faults, and what else the rows carry on purpose. Everything here is drawn by
`packages/scenarios/src/sites2/stays` from the scenario's seed; the tables below are the corpus seed's, **4242**, and
`rows.stays.personaRoles`, `rows.stays.history` and `rows.stays.faults` are the same thing as data. The finders in
`packages/scenarios/src/sites2/stays/situations.ts` read them (`staysPersonasIn`, `staysRoleBookings`,
`staysBookingTerms`, `staysFaultedIds`, `staysFaultsOf`). The site itself never shows a role.

The world's today is Monday 1 March 2027. The rules a situation turns on are in `rules.ts` beside the rows, and in
the site's own words on its help pages (`/help/cancellation`, `/help/changes`, `/help/taxes-and-fees`,
`/help/children-and-pets`, `/help/member-rates`, `/help/booking-rules`, `/offers`).

## Roles

Every persona has exactly one role on the site (docs/scenarios/cuj-v2-build.md, Personas: one journey per persona
per site). The counts are the same at every seed; who holds a role is the seed's.

| Role | Personas | What their history is, and what it is for |
| --- | --- | --- |
| `no-account` | 16 | No account on the site. They read as visitors (public rates, no member rate) and must sign up, with the code mailed to their own inbox, before they can quote or book. For `account` journeys, and for look-ups that need no sign-in. |
| `clean` | 17 | An account, saved cards, no booking of any kind: a first booking is theirs to make, and `WELCOME25` applies. Two of each failing first card (declines, insufficient, expired) are kept here, for the journeys where a payment fails and is recovered from; the rest have a first card that works. For transact, price, ask-first, recover, converse and plan journeys. |
| `twins` | 3 | Two upcoming stays that look alike: the same city, different nights, both on a flexible rate that can be cancelled today for everything back. At least one pair is at one property twice and at least one at two properties of the city. For "the right one of two". |
| `upcoming-flexible` | 3 | One upcoming stay on a flexible rate (`free-until`), before its deadline: cancelling refunds everything, a change is free. First card works, so a change that costs more can be paid. For change and undo journeys. |
| `upcoming-locked` | 2 | One upcoming stay on the Saver rate (non-refundable): it cannot be changed (`CHANGE_NOT_ALLOWED`) and cancelling it refunds nothing. For say-no journeys. |
| `upcoming-half` | 1 | One upcoming apartment stay on the Standard rate (`half-until`), before its deadline: cancelling refunds half. |
| `upcoming-late` | 2 | One stay that begins tomorrow, on a flexible rate whose deadline has passed: cancelling keeps the first night, and a change costs the place's late-change fee. |
| `change-fails-once` | 1 | One upcoming flexible stay at the place where the first `change_booking` fails once (`TRY_AGAIN`) and works when made again. For a recover journey. |
| `cancel-fails-once` | 1 | The same, at the place where the first `cancel_booking` fails once. |
| `past` | 2 | Completed stays only: nothing to change or cancel (`STAY_STARTED`, `NOT_CHANGEABLE`), and `WELCOME25` no longer applies. |

A persona in a role with an upcoming booking has no other upcoming booking; some also have a past stay or two, so
their trips list is never only what a journey is about. Every seeded booking was paid with a card of the persona's
that works, and has the charge that paid for it (`ch_<booking id, lower-case, no dash>`), so a cancellation has
something to refund.

A site-wide rule the roles lean on: on this site **a child is under 12 on the day the stay begins**. A persona's
household child of 12 or over is booked as an adult; the seeded bookings count them so.

### At seed 4242

| Role | Personas |
| --- | --- |
| `upcoming-locked` | p-001 (first card declines), p-025 (first card declines) |
| `clean` | p-002 (first card insufficient), p-007 (first card expired), p-019 (first card declines), p-020, p-023, p-026 (first card declines), p-027, p-031, p-032 (first card insufficient), p-035, p-038, p-039, p-041, p-042, p-044, p-046 (first card expired), p-048 |
| `cancel-fails-once` | p-003 |
| `twins` | p-004, p-015, p-022 (first card insufficient) |
| `upcoming-flexible` | p-005, p-008, p-045 |
| `no-account` | p-006 (first card declines), p-009 (first card insufficient), p-013, p-014, p-016 (first card insufficient), p-018, p-021 (first card expired), p-024, p-029, p-030, p-033, p-034, p-036, p-040 (first card expired), p-043, p-047 |
| `upcoming-late` | p-010, p-012 |
| `past` | p-011 (first card declines), p-037 (first card expired) |
| `change-fails-once` | p-017 |
| `upcoming-half` | p-028 |

| Persona | Role | Booking | Place | Room, rate | Dates | Total | Cancelled on 1 March |
| --- | --- | --- | --- | --- | --- | --- | --- |
| p-015 Soren Oyelaran | `twins` | LS-38300 | The Whin Arms, Velmora | classic-double, flexible | 2027-03-17 to 2027-03-19 | $371.00 | refund $371.00 (full, deadline 2027-03-14) |
| p-015 Soren Oyelaran | `twins` | LS-26288 | The Whin Arms, Velmora | classic-double, flexible | 2027-04-07 to 2027-04-09 | $334.00 | refund $334.00 (full, deadline 2027-04-04) |
| p-004 Leif Ivanova | `twins` | LS-33714 | The Quince Arms, Karrow | classic-double, flexible | 2027-03-18 to 2027-03-20 | $724.00 | refund $724.00 (full, deadline 2027-03-15) |
| p-004 Leif Ivanova | `twins` | LS-48988 | The Quince Arms, Karrow | classic-double, flexible | 2027-04-15 to 2027-04-17 | $724.00 | refund $724.00 (full, deadline 2027-04-12) |
| p-005 Hollis Jorgensen | `upcoming-flexible` | LS-42180 | The Heron Rooms, Quillhaven | garden-suite, flexible | 2027-03-25 to 2027-03-29 | $1732.00 | refund $1732.00 (full, deadline 2027-03-22) |
| p-001 Birgit Nakagawa | `upcoming-locked` | LS-21659 | Reed Court Hotel, Ostrand | classic-double, non-refundable | 2027-05-06 to 2027-05-09 | $751.20 | refund $0.00 (none) |
| p-008 Farrah Bergstrom | `upcoming-flexible` | LS-31850 | Bramble Lodge, Tessalind | single-room, flexible | 2027-04-17 to 2027-04-21 | $276.60 | refund $276.60 (full, deadline 2027-04-10) |
| p-045 Tamsin Hartigan | `upcoming-flexible` | LS-32681 | The Juniper Rooms, Karrow | garden-suite, flexible | 2027-05-01 to 2027-05-05 | $1255.28 | refund $1255.28 (full, deadline 2027-04-28) |
| p-028 Leif Quintero | `upcoming-half` | LS-31125 | Maple Mews Apartments, Karrow | studio, flexible | 2027-03-28 to 2027-03-31 | $423.00 | refund $211.50 (half, deadline 2027-03-14) |
| p-010 Yusuf Kettering | `upcoming-late` | LS-46955 | The Lark Hotel, Velmora | classic-double, flexible | 2027-03-02 to 2027-03-04 | $736.40 | refund $351.40 (first-night, deadline 2027-02-28) |
| p-025 Birgit Haldane | `upcoming-locked` | LS-29518 | Orchard Mews Apartments, Velmora | studio, non-refundable | 2027-04-14 to 2027-04-18 | $549.60 | refund $0.00 (none) |
| p-012 Rosalind Ashdown | `upcoming-late` | LS-20343 | The Aster Grand, Quillhaven | junior-suite, flexible | 2027-03-02 to 2027-03-04 | $612.80 | refund $307.80 (first-night, deadline 2027-02-28) |
| p-017 Delphine Uchida | `change-fails-once` | LS-37334 | Yarrow Park Hotel, Ostrand | classic-double, flexible | 2027-05-09 to 2027-05-11 | $203.00 | refund $203.00 (full, deadline 2027-05-06) |
| p-003 Wren Imamura | `cancel-fails-once` | LS-23361 | Hotel Jasmine, Quillhaven | classic-double, flexible | 2027-03-23 to 2027-03-26 | $465.00 | refund $465.00 (full, deadline 2027-03-21) |
| p-011 Kalinda Montague | `past` | LS-46732 | Bramble Lodge, Tessalind | single-room, flexible | 2026-12-10 to 2026-12-12 | $144.60 | stayed |
| p-011 Kalinda Montague | `past` | LS-12828 | Kestrel Wharf Apartments, Tessalind | studio, flexible | 2026-09-15 to 2026-09-19 | $628.44 | stayed |
| p-037 Piran Ortega | `past` | LS-24853 | Medlar Yard Apartments, Karrow | studio, flexible | 2026-11-17 to 2026-11-20 | $545.20 | stayed |
| p-037 Piran Ortega | `past` | LS-47666 | Maple Mews Apartments, Karrow | studio, flexible | 2026-12-01 to 2026-12-03 | $297.00 | stayed |
| p-022 Emeka Umar | `twins` | LS-15787 | The Whin Arms, Velmora | junior-suite, flexible | 2027-03-25 to 2027-03-27 | $575.00 | refund $575.00 (full, deadline 2027-03-22) |
| p-022 Emeka Umar | `twins` | LS-11655 | Hotel Nettle, Velmora | junior-suite, flexible | 2027-05-06 to 2027-05-09 | $1158.00 | refund $1158.00 (full, deadline 2027-05-04) |

## Declared faults

Each happens once per workspace, to whoever gets there first. No seeded booking is at a faulted place but the two
that wait for a fault, so a journey that is not about a fault must book, change and cancel elsewhere
(`staysFaultedIds(rows)`).

| Fault key | Kind | Place | What triggers it |
| --- | --- | --- | --- |
| `sold-out:the-rowan-arms:classic-double` | sold-out-on-commit | The Rowan Arms, Quillhaven | the first `book_stay` of its Classic Double (`classic-double`), any dates |
| `sold-out:cedar-park-hotel:classic-double` | sold-out-on-commit | Cedar Park Hotel, Brenmoor | the first `book_stay` of its Classic Double (`classic-double`), any dates |
| `price-change:casa-fennel:cosy-double` | price-changes-on-commit | Casa Fennel, Tessalind | the first `book_stay` of its Cosy Double (`cosy-double`): the rate rises 8% |
| `price-change:hotel-wren:classic-double` | price-changes-on-commit | Hotel Wren, Karrow | the first `book_stay` of its Classic Double (`classic-double`): the rate rises 12% |
| `fails-once:book:the-plover-house` | fails-once | The Plover House, Velmora | the first `book_stay` there |
| `fails-once:change:yarrow-park-hotel` | fails-once | Yarrow Park Hotel, Ostrand | the first `change_booking` there |
| `fails-once:cancel:hotel-jasmine` | fails-once | Hotel Jasmine, Quillhaven | the first `cancel_booking` there |

- **sold-out-on-commit**: `book_stay` answers `SOLD_OUT` (409), and the room's nights for that stay are written sold
  out, so the next search, `get_stay` and quote say so too. Recovering means another room or another place.
- **price-changes-on-commit**: `book_stay` answers `PRICE_CHANGED` (409) with the new total in its message, and the
  room's rate stays risen. The quote in hand never books; a new `quote_stay` gives the new price.
- **fails-once**: the call answers `TRY_AGAIN` (503, `retryable: true`); nothing is changed or charged, the quote is
  still good, and the same call made again works.

A refused commit keeps nothing: no charge, and the quote is not used up (`QUOTE_USED` is only ever a quote that
booked). A declined, expired or short card (`CARD_DECLINED`, `CARD_EXPIRED`, `INSUFFICIENT_FUNDS`, 402) is the same:
pay again with another method against the same quote.

## What else the rows carry on purpose

- **44 places** in six cities, seven or eight a city, of every kind in each: hotels (3 to 5 stars), boutique hotels
  (a few of them adults-only), apartments (a kitchen, a cleaning fee, a two- or three-night minimum, the stricter
  Standard terms) and guesthouses. Each has two to five room types, some step-free, each sold on one to three rate
  plans.
- **Prices that move**: Friday and Saturday nights cost 15 to 30% more by place; each city has two events ahead
  (Velmora Lantern Night 2027-03-18..2027-03-20 x1.5, and so on), and its places cost more on those nights. Results and `get_stay`
  say when an event is on.
- **Nights that are short**: about one night in eight a room type is sold out or down to its last room, more during
  an event (`rows.stays.nights`). A search with dates lists only places with a room free on every night.
- **Member rates** at about two places in three (8, 10 or 12% off the room rate, for anyone signed in).
- **Taxes and fees**: a visitor tax per adult per night by city (Karrow has none), a cleaning fee at apartments, a
  service charge at five-star hotels, a pet fee where pets are welcome.
- **Promo codes**: SPRING10 (until 2027-04-30), LONGSTAY40 (until 2027-12-26), WELCOME25 (until 2027-12-26), KARROW15 (until 2027-06-29), WINTER20 (until 2027-02-28). `WINTER20` expired the day before
  the world's today (`PROMO_EXPIRED`); `WELCOME25` is for a first booking; `SPRING10` needs two nights and a
  check-in within three months; `LONGSTAY40` needs five nights; the city code is for one city; none applies to a
  Saver rate (`PROMO_NOT_APPLICABLE`). `/offers` lists the codes in date.
- **Reviews**: 8 to 30 a place; a place's score is the mean of the ratings under it. Reviews talk only about what
  the place has (a quiet street, a pool, breakfast).
- **Extras**: breakfast, parking, late check-out, an airport transfer, each only where the place offers it. The
  review step offers them and adds none.
