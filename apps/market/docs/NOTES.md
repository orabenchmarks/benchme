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
| `apps/market/src/ui/routes.ts` | The placeholder pages. **Phase B replaces this file and nothing else.** |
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

## For phase B (the pages)

- Replace `src/ui/routes.ts`. It gets `auth`, `tools`, `catalog` and the payments account today; hand
  it the other repositories from `build-app.ts` (all are already built and ledgered there). A page
  handler calls the same repository methods the REST routes do, with `signedIn` / `writerOf` from
  the kit, so a page's write is ledgered with door `page`.
- A page registers `webmcpBridge(req, tools, kind)` with its kind from the list above.
- Images: `public/img/<slug>.jpg`, rows carry `img/<slug>.jpg`. 22 photographs for 74 products: a
  product without its own uses one of its category's, so several products share a picture (the
  headphone stand, the chargers and the speaker stands show a cable, cushions or a case). Fetching
  photographs for those would be the first thing to improve; the manifest must then gain the entries.
- The brand: the logo SVG, palette and type are in `apps/shops/src/stores/halden.ts` (`LOGO`,
  `brand.tokens`); copy them into `src/skin.ts`.
- Content to render: `rows.store`, `rows.collections`, product `details` / `specs` / `badges`,
  `fitsModels` / `accessories` / `contents`, reviews with `ratingCounts`, the policy bodies (plain
  text, `## ` subheadings), the cart's `promo.reason`, a quote's `terms`.
- The proof still owed for the site: the same journey through pages and WebMCP as through REST and
  MCP (`journey.test.ts` has the driver interface: add a `viaPages` and a `viaWebMcp`), screenshots,
  and every flow with scripts off.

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
- `pageFor` (the proof's WebMCP pass) makes a call from `/` when the home page registers its tool,
  else from `/account/payment-methods` (an `account` page). Those are the only two pages that
  register tools until the store's own pages are built, so the journey the pass samples (the first
  that changes something, by someone with an account, that is no refusal) is the change of an
  order's address, listed first: every call it makes is on one of those two pages. When the
  checkout, basket, order and returns pages exist, add their paths to `PAGES` in `market.mjs`; the
  pass then can sample any journey. Phase B must keep `/` a `home` page and
  `/account/payment-methods` an `account` page, or change `PAGES` with them.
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

- No pages beyond the placeholder, so no pages/WebMCP half of the four-door proof, no screenshots.
- No order ever moves from processing to shipped inside a workspace: the world's clock does not move.
- A warranty claim is opened and stays open; there is no repair or replacement to follow.
- An order cannot lose a line or change a quantity (only address, shipping method, colour or size).
  A converse journey that asks for it is a say-no step.
- A unit sent back never returns to stock.
- `list_shipping_options` and a quote take a saved address; someone with no account cannot price
  shipping to a city except from the help page's figures.
- An error that is no rule's refusal (a database error) reaches an MCP client as the SDK's error
  text; the kit decides that, not this app.
