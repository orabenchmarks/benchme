import { formatMoney } from "./money.js";
import { MARKET_MAX_QTY } from "./orders.js";
import { MARKET_TAX_BP } from "./pricing.js";
import { MARKET_RETURNS } from "./returns.js";
import { MARKET_DELIVERY_CITIES, MARKET_NEAR_CITIES, MARKET_SHIPPING, MARKET_WAREHOUSE_CITY } from "./shipping.js";
import type { MarketPolicy, MarketProduct, MarketPromo, MarketStore } from "./types.js";

export const MARKET_STORE: MarketStore = {
  name: "Halden Audio",
  tagline: "Tuned by ear. Proven on the bench.",
  announcement: `Free standard shipping on orders of ${formatMoney(MARKET_SHIPPING.freeStandardOver).replace(".00", "")} or more · ${MARKET_RETURNS.windowDays}-day returns`,
  supportEmail: "support@haldenaudio.example",
  supportPhone: "555-0147",
  warehouseCity: MARKET_WAREHOUSE_CITY,
  currency: "USD",
};

const and = (words: readonly string[]): string => `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
const far = MARKET_DELIVERY_CITIES.filter((c) => !MARKET_NEAR_CITIES.includes(c));
const S = MARKET_SHIPPING;

const shipping = `We ship every order from our warehouse in ${MARKET_WAREHOUSE_CITY} to addresses in ${and(MARKET_DELIVERY_CITIES)}. We do not deliver anywhere else, and we cannot redirect a parcel to another city once it has left.

## Shipping options

Standard shipping costs ${formatMoney(S.standardFee)} and arrives in 3 to 5 business days. It is free when the items in your basket come to ${formatMoney(S.freeStandardOver)} or more, measured before any promo code and before tax.

Express shipping costs ${formatMoney(S.expressFee)} on every order. It arrives the next business day in ${and(MARKET_NEAR_CITIES)}, and in two business days in ${and(far)}.

Next-day delivery costs ${formatMoney(S.nextDayFee)} and arrives on the business day after your order leaves us.

## Cut-off times

An order placed on a business day by ${S.dispatchCutoff} leaves the warehouse that day; a later one leaves on the next business day. Next-day delivery has an earlier cut-off: ${S.nextDayCutoffNear} for ${and(MARKET_NEAR_CITIES)}, and ${S.nextDayCutoffFar} for ${and(far)}, whose parcels travel on the morning lorry. A next-day order placed after its cut-off leaves on the next business day and arrives the business day after that.

Business days are Monday to Friday. The checkout shows the delivery date for each option before you pay.

## Parcel lockers and large items

Standard shipping delivers to parcel lockers. Express shipping and next-day delivery do not: they need a street address.

Our bookshelf speakers, subwoofer, soundbar and speaker stands are too large for a parcel locker and for next-day delivery. They ship by standard or express to a street address.

## Back-orders

An item on back-order shows the day it ships. An order ships whole: if anything in it is on back-order, everything leaves on that day.

## Sales tax

We charge the sales tax of the city an order ships to, on the items after any discount and not on shipping: ${Object.entries(MARKET_TAX_BP).map(([city, bp]) => `${city} ${bp === 0 ? "none" : `${bp / 100}%`}`).join(", ")}.

## Tracking

When your order ships we email a tracking number, and it appears on the order in your account.`;

const returns = `If something is not right, send it back within ${MARKET_RETURNS.windowDays} days of the day it was delivered. The return label is on us.

## What can come back

Unopened items can come back. Opened items can too: listen, pair, take a call. Two exceptions:

Clearance items are sold as final sale and cannot be returned, opened or not. If one is faulty, it is covered by its warranty.

Earbuds, ear tips and anything else worn in the ear cannot come back once opened, for hygiene, unless they are faulty. Unopened, they can.

## Refunds

A refund goes back to the card you paid with. If part of the order was paid with a gift card or store credit, that part comes back as store credit. You can also choose to take the whole refund as store credit.

You get back what you paid for the item: its price, less its share of any promo code used on the order, plus the tax charged on it. Shipping charges are not refunded on a return.

## Exchanges

You can exchange an item for another colour or size of the same product at the same price, if it is in stock. One item per exchange. For anything else, return it for a refund and place a new order.

## How it works

Start a return from the order in your account. We issue a prepaid label straight away; it is good for ${MARKET_RETURNS.labelDays} days. Part of an order can be returned, and a line of several units can be returned a unit at a time.

## After ${MARKET_RETURNS.windowDays} days

The return window is closed, whatever the reason. A fault is then a warranty matter.`;

const warranty = (products: readonly MarketProduct[]): string => {
  const longer = products.filter((p) => p.warrantyMonths > 12).map((p) => p.name);
  return `Every Halden product is covered against defects in materials and workmanship for 12 months from the day it is delivered. ${and(longer)} are covered for 24 months.

## Making a claim

Open a warranty claim from the order in your account and say what is wrong. We repair or replace the product at no cost, shipping included. A warranty claim is not a refund.

## What it covers

Faults: a battery that will not charge, a driver that crackles, a hinge that fails. It does not cover loss, theft, accidental damage or ordinary wear of cushions and tips. Clearance items carry the same warranty as any other.

## When it ends

The warranty ends 12 (or 24) months after the delivery day, to the day. One claim can be open for an item at a time.`;
};

const promotions = (promos: readonly MarketPromo[], today: string): string => {
  const live = promos.filter((p) => p.validFrom <= today && today <= p.validTo && !p.firstOrderOnly);
  return `## Using a promo code

Enter a code in your basket. One code per order: codes cannot be combined, and to use a different one you remove the first.

A code applies to the items it names and never to clearance items, shipping or tax. A code with a minimum spend needs its eligible items to reach that amount before the discount. A code for free shipping makes standard shipping free; it does not reduce express or next-day delivery.

A code cannot be added to an order after it is placed.

## Current offers

${live.map((p) => `${p.code}: ${p.description}.`).join("\n\n")}

New customers get a code for 10% off their first order by email when they sign up.

## Sale prices

A sale price is the price while the sale lasts. A promo code applies on top of a sale price, but not to clearance.`;
};

const giftCards = `## Gift cards

A gift card is a code. Enter it at checkout and it pays as much of the order as it can; anything left on the card stays there for next time, and anything the card does not cover goes on your card. Whoever has the code can spend it, so keep it to yourself. A gift card never expires.

One gift card per order. A gift card pays after any promo code has been taken off.

## Store credit

Store credit is a balance on your account, from a return you chose to take as credit or from the gift-card part of a refund. Choose to use it at checkout and it pays after any gift card, before your card.

## Cancellations

If you cancel an order, each part of what you paid goes back to where it came from: the card, the gift card, the store credit.`;

const orders = `## Cancelling an order

You can cancel an order while it is still processing, and it is refunded in full. Once an order has shipped it cannot be cancelled: wait for it to arrive and return it.

## Changing an order

While an order is still processing you can change where it is going (to another of your saved addresses), how it ships, or the colour or size of an item. We show you what the change costs or gives back before you confirm it. If it costs more, the difference is charged to a card; if less, it goes back to the card you paid with.

Once an order has shipped, nothing about it can be changed.

## Order status

Processing: we have it and it has not left the warehouse. Shipped: it is with the carrier, and has a tracking number. Delivered: it arrived, on the date shown.

## Quantity limits

A basket line holds up to ${MARKET_MAX_QTY} units. A few products in short supply are limited per customer, counted over all your orders; the product page says so.`;

const priceMatch = `We do not match other shops' prices, and we do not refund the difference if one of our own prices drops after you buy. The price you pay is the price on the day you order.

If something you bought is now cheaper here and it is still inside its return window, you may return it and buy it again; the usual return rules apply.`;

const stock = `## What the stock labels mean

In stock: ready to ship. Low stock: five or fewer left. Back-order: none on hand, but you can order it and it ships on the day shown. Out of stock: it cannot be ordered until we have more.

Stock is counted per colour and size. A product can be out of stock in one colour and in stock in another.

A basket does not hold stock for you: the last one goes to whoever places their order first.`;

/** The models an accessory fits, by name, grouped by kind of accessory: the store's "what fits what" page. */
const compatibility = (products: readonly MarketProduct[]): string => {
  const named = (id: string) => products.find((p) => p.id === id)?.name ?? id;
  const accessories = products.filter((p) => p.category === "accessories");
  const kinds = [...new Set(accessories.map((a) => a.kind))];
  const sections = kinds.map((kind) => `## ${KIND_TITLES[kind] ?? kind}\n\n${accessories.filter((a) => a.kind === kind).map((a) => `${a.name} fits: ${a.fits.map(named).join("; ")}.`).join("\n\n")}`);
  return `Accessories are made for particular models. Two models with similar names do not always take the same part: check the model on this page before you order.\n\n${sections.join("\n\n")}`;
};
const KIND_TITLES: Readonly<Record<string, string>> = { case: "Cases", cable: "Audio cables", "charging-cable": "Charging cables", charger: "Chargers", "ear-cushions": "Ear cushions", "ear-tips": "Ear tips and wing tips", microphone: "Microphones", adapter: "Adapters", stand: "Stands and pads" };

/** The store's help pages, written from the numbers its rules use: a page and a rule cannot say different things. */
export function marketPolicies(products: readonly MarketProduct[], promos: readonly MarketPromo[], today: string): MarketPolicy[] {
  return [
    { topic: "shipping", title: "Shipping and delivery", summary: "Where we deliver, what each option costs, cut-off times and delivery dates.", body: shipping },
    { topic: "returns", title: "Returns and exchanges", summary: "What can come back, by when, and how a refund is worked out.", body: returns },
    { topic: "warranty", title: "Warranty", summary: "How long each product is covered and how to make a claim.", body: warranty(products) },
    { topic: "promotions", title: "Promo codes and offers", summary: "How promo codes work and which offers are running.", body: promotions(promos, today) },
    { topic: "gift-cards", title: "Gift cards and store credit", summary: "How gift cards and store credit pay for an order.", body: giftCards },
    { topic: "orders", title: "Your order", summary: "Cancelling or changing an order, order status and quantity limits.", body: orders },
    { topic: "price-match", title: "Price matching", summary: "Whether we match another shop's price or a later price of our own.", body: priceMatch },
    { topic: "stock", title: "Stock and back-orders", summary: "What in stock, low stock, back-order and out of stock mean.", body: stock },
    { topic: "compatibility", title: "What fits what", summary: "Which cases, cables, cushions and tips fit which models.", body: compatibility(products) },
  ];
}
