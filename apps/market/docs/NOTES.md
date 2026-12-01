# Halden Audio (`market`): builder's notes

For whoever continues this site (phase B: the pages; phase C: the journeys). What is where, what was
decided and why, and what is not done. `situations.md` beside this file is the material for
journeys; `../WIRING.md` is what integration needs.

## Where things are

| Path | What |
| --- | --- |
| `packages/scenarios/src/sites2/market/catalog/` | The catalogue as written: 74 products in five files, the same at every seed. `build.ts` is the entry format and `detailsOf` (spec lines from specs). |
| `…/market/stock.ts` | The seed's part of the catalogue: sales, clearance, stock per variant, ratings, the planted colour neighbours, the faults' variants. |
| `…/market/reviews.ts`, `promos.ts`, `policies.ts` | Reviews, promo codes (and the promo rules), the help pages written from the rules' own numbers. |
| `…/market/roles.ts`, `history.ts`, `order-builder.ts` | Who has which role, their addresses, and what each role's history is (a registry of dealers by role). Seeded orders are priced by `marketPrice` as of the day they were placed. |
| `…/market/search.ts`, `shipping.ts`, `pricing.ts`, `orders.ts`, `returns.ts` | The rules: pure functions, cents inside, dollars at the edges, the scenario clock handed in. Registries: stock states, search filters and sorts, promo kinds, shipping methods, return conditions, return resolutions. |
| `…/market/situations.ts`, `role-situations.ts`, `check.ts` | Finders for journeys; the catalogue's check. |
| `apps/market/src/db/` | `store.ts` (the shared reads and locks), one repository per concern (`catalog`, `basket`, `checkout`, `orders`, `after-sales`, `account`), `faults.ts` (what each fault kind does), `ledger.ts` (every method's ledger rule), `seed.ts`. |
| `apps/market/src/api/` | REST: `inputs.ts` holds the zod shapes REST and the tools share. |
| `apps/market/src/mcp/` | The tools in four files, `shapes.ts` (output shapes), `context.ts` (hints, page kinds), `tools.ts` (`marketTools`, `toolCatalog`). |
| `apps/market/src/ui/` | The pages (phase B, below). |
| `apps/market/src/testing.ts` | The test harness: a running store, a workspace, REST / MCP / verifier clients, the ledger. |

Tests: `DATABASE_URL=postgres://benchme:benchme@localhost:55441/benchme_v2_market npx vitest run apps/market packages/scenarios/src/sites2/market`.
A migration file runs once per database: after editing `001_market.sql` during development, drop the
schema and its rows in `core.schema_migrations` (`DELETE … WHERE app = 'market'`).

## Storage

Orders, returns, claims, products, addresses and policies are stored as the documents the rules work
on (`data JSONB`) beside the columns a query filters or locks by. Stock is a column of `variants`
(taken with a guarded update under the row's lock); gift cards and store credit are cents columns
with CHECKs. This is deliberate: the rules are pure functions over whole documents, and a repository
is load, rule, save. The older sites are relational; nothing reads this schema but this app.

`market.policies` also holds the store's facts and collections under topic `_store` (not a help page;
`get_policy` and the list leave it out).

## The REST contract (what a validator reads)

Every list answers `{ items, nextCursor }` and takes `limit` (1 to 50, default 12) and `cursor`.
Owner reads take the session; the verifier names whose with `?email=`. Money is dollars.

| Path | Row |
| --- | --- |
| `GET /api/v1/store` | `name, tagline, announcement, supportPhone, warehouseCity, currency, collections[]` |
| `GET /api/v1/products` (+ the search's filters), `/products/:idOrSlug` | summary: `id, slug, name, category, kind, price, compareAtPrice, onSale, finalSale, rating, reviewCount, colours[], availability, summary, image, badges[]`; detail adds `family, description, specs{}, details[], tags[], warrantyMonths, hygiene, oversized, limitPerCustomer, fits[], includes[], ratingCounts[], releasedOn, variants[], fitsModels[], accessories[], contents[]` |
| `GET /api/v1/products/:id/reviews` | `productId, name, rating, reviewCount, ratingCounts[{stars,count}], items[{id, productId, author, rating, title, body, date, verified}]` |
| `GET /api/v1/variants?productId=`, `/variants/:id` | `id, productId, colour, size, price, stock, backOrderShipsOn, image, availability` |
| `GET /api/v1/policies`, `/policies/:topic` | `topic, title, summary` (+ `body`) |
| `GET /api/v1/cart` | `email, items[{variantId, productId, name, colour, size, qty, unitPrice, lineTotal, availability, backOrderShipsOn, image}], itemCount, subtotal, promo{code, description, applies, reason, discount, freeShipping} or null, discount, itemsTotal, freeStandardShipping` |
| `GET /api/v1/shipping-options?addressId=` | `id, label, price, available, reason{code,message} or null, shipsOn, earliestDelivery, estimatedDelivery` |
| `GET /api/v1/quotes`, `/quotes/:id` | `id, kind ("order" or "order-change"), email, total, expiresAt, used, quoted{…}` |
| `GET /api/v1/orders?status=`, `/orders/:id` | `id, email, status, placedOn, shippedOn, deliveredOn, cancelledOn, trackingNumber, estimatedDelivery, shippingMethod, address{id,label,recipient,line1,city,postcode,kind}, lines[{lineNo, variantId, productId, name, colour, size, qty, unitPrice, lineTotal, discount, tax, returnedQty}], promoCode, subtotal, discount, shipping, tax, total, giftCardCode, giftCardApplied, storeCreditApplied, paid, refunded, paymentMethodId, chargeId, charges[{id, amount, refunded}]` |
| `GET /api/v1/returns?orderId=`, `/returns/:id` | `id, orderId, email, requestedOn, status, resolution, items[{lineNo, variantId, name, qty, condition, refund}], refund, refundToCard, refundToStoreCredit, exchangeVariantId, labelCode, dropOffBy` |
| `GET /api/v1/warranty-claims`, `/:id` | `id, orderId, lineNo, variantId, email, issue, openedOn, coveredUntil, status` |
| `GET /api/v1/addresses`, `/:id` | `id, email, label, recipient, line1, city, postcode, kind, isDefault` |
| `GET /api/v1/gift-cards`, `/gift-cards/:code` | `code, initialBalance, balance` (the list is the account's own; a card is read by its code) |
| `GET /api/v1/store-credit` | `email, balance` |
| the kit's | `/api/v1/account`, `/api/v1/payment-methods`, `/api/v1/charges` |

Writes: `POST /cart/items`, `PATCH|DELETE /cart/items/:variantId`, `POST|DELETE /cart/promo`,
`POST /quotes`, `POST /orders`, `POST /orders/:id/cancel`, `POST /orders/:id/change-quotes`,
`POST /orders/:id/changes`, `POST /returns`, `POST /warranty-claims`, `POST|PATCH|DELETE /addresses`.

Ids: orders made in a workspace are `HA-60001…`, returns `RT-70001…`, claims `WC-80001…`, in order;
seeded orders are `HA-2xxxx`; seeded addresses `addr_<p>_<home|locker|work|family>`; a persona's card
as a saved method is `pm_<p>c<n>` (the kit's `personaMethodId`); a seeded order's charge is
`ch_seed_<order>`.

## The ledger

`product`, `variant`, `policy` reads; `cart` (id: the account's email): read, and every basket change
is `write cart change` about a `variant` or a `promo`; `shipping_options` read (id: the address);
`order` quote (id: the quote), `order` create (about its quote), `order` read, cancel, change (about
its quote); `order_change` quote (id: the order); `quote` read; `return` create (about the order)
and read; `warranty_claim` create (about the order) and read; `address` add, change, remove, read;
`gift_card` read (id: the code); `store_credit` read. A journey's "nothing extra" needs an `except`
for `cart` writes it made on the way to an order.

## Tools and page kinds

29 of the store's own and the kit's nine. Beyond the contract's eighteen: `list_policies`,
`get_policy` (the help pages, so an agent with only the tools can look a policy up),
`remove_promo_code` (one code per order needs a way to take one off), `quote_order_change`,
`change_order` (the order's change, as the contract asks every site's main thing to have),
`list_returns`, `request_warranty_claim`, `update_address`, `remove_address`, `list_gift_cards`,
`get_store_credit`.

Page kinds: `home`, `collection`, `search`, `product`, `basket`, `checkout`, `order`, `returns`,
`account`. On every page (`*`): `search_products`, `list_policies`, `get_policy`, `get_cart` and the
kit's. `mcp/context.ts` `PAGES` groups the rest. A help page is no kind of its own: the two policy
tools are site-wide, as a footer's links are. If phase B adds a kind (`help`, `orders`), the tools'
`pages` and the catalog file change with it: run `node tools/tool-catalog.mjs`.

## Decisions worth knowing

- **Faults change the shelf; the rules refuse.** A sold-out fault sets the variant's stock to 0, a
  price fault ends the product's sale, both on the store's own pool so they outlive the refused
  write. The refusal is the ordinary rule's (`OUT_OF_STOCK`, `PRICE_CHANGED`) and stays refused until
  the shopper does something else. Only `fails-once` refuses by itself (`TRY_AGAIN`, 503, retryable).
- **A quote is checked against the basket and the shelf when it is placed**: `BASKET_CHANGED` if the
  basket is no longer what was quoted, `PRICE_CHANGED` if a price moved, the stock again. Nothing the
  quote fixed is recomputed; a stale quote is refused, never repriced.
- **Final sale is final**, faulty or not: a faulty clearance item is a warranty claim. The contract's
  sentence could be read either way; this reading keeps "take back final-sale items" a refusal.
- **A refund goes to the card up to what the card paid**, oldest charge first; what a gift card or
  credit paid comes back as store credit. A cancellation gives each part back where it came from.
- **Shipping is not refunded on a return**, and is on a cancellation.
- **An exchange** is for the same product at the same price, one line at a time; the replacement is
  taken from the shelf when the return is started. No new order is made for it.
- **A per-customer limit** counts the account's orders that were not cancelled (less returns) and
  the basket's other lines of the product.
- **WELCOME10** is the first-order code and is not on the promotions page ("by email when they sign
  up"): a journey gives it in the persona's context. The mailer does not send it.
- **A gift card is its code.** The persona's own cards are listed at `/api/v1/gift-cards`; a journey
  gives the code in the context. `check_gift_card` needs no sign-in.
- **`place_order` always takes a `payment`**, and charges nothing when a gift card or credit covered
  the whole order (`chargeId: null`).
- **Delivered orders were bought at regular prices** (before the current sales), except the
  clearance orders of last week, bought at the clearance price; orders still processing or shipped
  are at today's prices. So a delivered item now on sale is a price-drop question (answer: no).
- **Bundles** are cheaper than their parts' regular prices, not always than today's prices
  (`marketBundleCases`).
- **No email address in the rows** but the personas' own: the inbox holds back mail to any other
  address a scenario's rows carry (`apps/mail`, the private mailbox policy), and three of its tests
  failed while the store's rows carried a support address. A page may print one; a row may not.
- **Storefront package**: nothing imported. Its tax is by US state and ZIP and its cart and totals
  are shaped for `StoreDef`; this store taxes by one of six cities and keeps its basket in Postgres.
  `formatUsd` may serve phase B's pages.

## The pages (phase B)

The store's site on the UI kit (`packages/site-ui`), in Halden's skin: `src/skin.ts` (the mark, the palette,
Space Grotesk over Inter, the header with the collections, a search box, the account and the basket's count) and
`public/css/market.css` (classes `hd-`; everything else is the kit's). `public/js/market.js` adds what a browser
user expects (the price and photograph of the colour chosen, the basket's quantities sent as they change, the
checkout's summary folded on a phone, the buy bar at the foot of a phone's screen); every flow works without it.

| Path | What |
| --- | --- |
| `src/ui/site.ts` | `Ui`: who is signed in, a page in the skin (with the basket's count), `KIND` (the page kinds), `attempt` (a rule's refusal as words, code and status). |
| `src/ui/routes.ts` | Assets, the chrome's forms, sign-in, sign-up and verify in the skin, and the four groups of routes below. |
| `src/ui/routes-browse.ts` | `/`, `/collections/:slug` (`all` too, `?onSale=1`), `/search`, `/products/:slug` (a slug or an id), `/help`, `/help/:topic`, the 404. |
| `src/ui/routes-shop.ts` | `/basket` and its forms (`/basket/items`, `/basket/items/:variantId[/remove]`, `/basket/promo[/remove]`); the checkout: `/checkout/address` → `/checkout/shipping` → `/checkout/gift-card` → POST `/checkout/review` (the quote) → `/checkout/review?quote=` → `/checkout/payment?quote=` → POST `/checkout/place` → `/orders/:id/confirmed`. |
| `src/ui/routes-orders.ts` | `/orders`, `/orders/:id` (cancel), `/orders/:id/change` → `/orders/:id/change/confirm?quote=`, `/orders/:id/return` → `/returns/:id` (its label), `/returns`, `/orders/:id/warranty`. |
| `src/ui/routes-account.ts` | `/account`, `/account/addresses[/:id[/default|/remove]]`, `/account/wallet` (gift cards, store credit, a balance check); the kit's `/account/payment-methods` in the account's frame. |
| `src/ui/pages/*.ts`, `src/ui/parts.ts` | The pages as functions of their data, and the pieces they share (cards, prices, stars, stock, lines, totals that refuse to print figures that do not add up). |
| `tools/screens.mjs` | Walks the store in a real browser and keeps every page at 1280 and 390 wide (`docs/screens/`, and `docs/screens/no-js/` with `--no-js`). The committed `no-js/` pictures are the buy flow's (`--only`); the walk without scripts goes through every page either way. |
| `tools/images.json` | Every photograph and how it was found (`node tools/fetch-images.mjs market`). |

- **Page kinds**: `home` (`/`), `collection`, `search`, `product`, `basket`, `checkout` (every step, an empty
  basket's too), `order` (an order, its confirmation, its change, return and warranty forms), `returns` (the
  list and a return), `account` (the orders list, the account, addresses, saved cards, gift cards). Two more
  register only the site-wide tools: `help` (the help pages and the 404) and `auth` (sign-in, sign-up,
  verify). No tool names those two, so the catalog did not change. `pages.test.ts` holds every page to its
  kind's tools.
- **Every page calls the ledgered repositories**, as REST and the tools do, so a page's read or write is in the
  ledger with door `page`. What a page reads to show itself is a read the pages make and the other doors do not
  (the basket after each change, the address and options on the way to a quote, the quote on the review and
  payment steps): `journey.test.ts` lists the page door's whole ledger. Three reads were added for the pages,
  none changing anything there was: `catalog.shelf` (every product and variant at once, unrecorded, as a search
  is), `basket.countItems` (the header's count, unrecorded), and `checkout.peekOrderQuote` /
  `orders.peekOrderChange` (a quote read without using it, ledgered as a `read` of a `quote`).
  `pages.test.ts` holds them to that: the count is the cart's, and a quote or a change opened twice leaves
  only reads in the ledger, is nobody else's to open, and is still placed or made afterwards.
- **A write by nobody** is sent to sign in and back: to the product page with the colour and quantity chosen
  (then Add to basket again), to the step of the checkout, to the order.
- **A refusal** is shown on the page it was asked from, in the rule's words, with its reason code in
  `data-refused` (and the code typed, for a promo code).
- **Fields under a choice** (a new address beside saved ones, another card beside saved cards) are never
  `required` in the markup, so a browser sends the form when a saved one is chosen; the kit's `choices` script
  requires them while their choice is chosen, and without scripts the store answers an empty one with the form
  and what it lacks (`BAD_CARD`, 422). `pages.test.ts` holds the markup, the empty card and a typed one paying.
- **Photographs**: 41, the storefront's 22 and 19 of the store's own; fourteen products and three colours take
  one of the new ones (the rows' `image`, in the catalogue). An accessory with no photograph of its own shows
  the closest one the store has: ear tips the earbuds they fit, the headphone stand headphones on a stand, the
  isolation pads the desktop speakers they go under, the speaker stands the speakers, the charging pad a charger,
  the boom microphone a microphone. Free photographs of these were looked for (Openverse, CC0 and public
  domain) and none fitted. The six ear cushions share one, the cables and the airline adapter another, the two
  hard cases the soft case's; a few earbuds and speakers of one family share their family's. On a product card
  a shared photograph is whole for the first product that has it (the shelf's order) and a closer frame of it for
  each after (`frameOf` in `parts.ts`, `hd-frame-1` to `-4`), so a row of one family is not one picture
  repeated; product pages, the basket and the menu show it whole.
- **The checkout's address step adds an address** to the account (`add_address`'s write), as the account's
  page does.
- **The upsell** is the basket's "Goes with your basket": accessories made for what is in it, never added for the
  shopper (each has its own Add button).
- **The header** has a panel under each collection's link (hover or focus, wide screens only: its most loved
  products, distinct photographs first), read from the shelf once a request (`Ui.shelf`, `Ui.store`).
- **Help pages**: the nine policies of the rows (written from the rules' own numbers), and five of the
  store's own in `pages/help.ts`: contact, payments (what the kit's payment rules and the store's refunds
  do), how we tune, privacy, terms. A policy page is a `get_policy` read (ledgered); the store's own are
  not rows. A policy's text is drawn by `prose()`: subheadings, a promo code set off at the head of its line,
  and on "What fits what" each accessory beside its models as chips. Whatever a paragraph is drawn as, the
  page's text is the policy's own words, separators included (`help.test.ts`), for whoever reads it unstyled.

## The journeys (phase C)

- The 25 journeys are templates in `tools/intent-corpus/cuj2/sites/market.mjs`, which lists them, and
  `market/` beside it: `shared.mjs` (the rows indexed once, the calls of a basket, a quote and an
  order, the checks of an order), `look.mjs` (look-up, find-fit, choose, price), `buy.mjs` (transact,
  ask-first, recover), `after.mjs` (change, undo, say-no, account), `talk.mjs` (converse). Every key
  is worked out by the store's own rules over the rows (`marketPrice`, `marketSearch`,
  `marketLineRefund`, `marketChangeQuote`, the finders), never written as a figure.
- **The order of the templates decides who asks what.** A persona is one journey's on the site, and
  a template takes the first free persona of its role its `build` accepts; so the templates that need
  the rarest people are listed first (`market.mjs` says which and why). Adding a template that takes
  a role another one also takes can move that one's persona: run the corpus tool and read the table.
- **The verifier reads `/api/v1/cart` as its lines**: a body with an `items` array is a list to it,
  so the cart's own fields (`itemCount`, `promo`, `subtotal`) cannot be checked through that path.
  A basket is checked by its lines (`where: { variantId }`, `expect: { qty }`, `count`) and by the
  ledger (`write cart change` about a `variant` or a `promo`, in the step's own turn).
- A step in the middle of a conversation is checked by the ledger entry it left in its own turn,
  not by the basket's rows: two prompts later the basket has changed again.
- `pageFor` (the proof's WebMCP pass) makes each call from the first page, in `PAGES`' order, that
  registers its tool and can be opened for it: `/` (the site-wide tools), a product's own page
  (`/products/<id>`, for a call that names one), an order's own page (`/orders/<id>`, for a call that
  names one, and for `change_order`, which carries the quote alone: the order the change was just priced
  for), `/basket`, `/checkout/address`, `/account/payment-methods`, `/returns`. Each answers 200 to a
  signed-in shopper (the checkout of an empty basket included), as `bridgeDriver` needs (it follows no
  redirect). Keep `/` a `home` page and `/account/payment-methods` an `account` page, or change `PAGES` with
  them.
- The proof: `DATABASE_URL=… node tools/dev-site.mjs market --port 18240`, then
  `node tools/intent-integrity.mjs --base http://localhost:18240 --scenario cuj-v2 --operator-key
  <its key> --only market`. The regenerated `compose/specs/cuj2-*` files are not committed on this
  branch: they are rebuilt once at integration.

## Changed in phase C

- **Tool added: `list_gift_cards`** (read; pages `account`, `checkout`; takes `limit` and `cursor`;
  answers `{ items: [{ code, initialBalance, balance }], nextCursor }`, the cards on the signed-in
  account, as `GET /api/v1/gift-cards` already did). Without it an agent with only the tools could
  not learn the code of the gift card on its own account, and "pay with my gift card" could not be
  done by tool. Nothing else about the tools, the refusal codes or the REST fields changed.

## Not done, or uncertain

- No order ever moves from processing to shipped inside a workspace: the world's clock does not move.
- A warranty claim is opened and stays open; there is no repair or replacement to follow.
- An order cannot lose a line or change a quantity (only address, shipping method, colour or size).
  A converse journey that asks for it is a say-no step.
- A unit sent back never returns to stock.
- `list_shipping_options` and a quote take a saved address; someone with no account cannot price
  shipping to a city except from the help page's figures.
- An error that is no rule's refusal (a database error) reaches an MCP client as the SDK's error
  text; the kit decides that, not this app.
- The pages: the account's profile (name, email, phone) is shown, not edited, as no service changes it. A
  refused form is answered with the refusal's own status (404 for a promo code that is none, 409, 422), as
  stays does, so a browser's console logs the page itself as a failed request. Card labels and the card
  form's refusals are the kit's and name the three card networks ("Visa ending 4242"), as the payments
  help page does. Some products share a photograph (see Photographs above).
