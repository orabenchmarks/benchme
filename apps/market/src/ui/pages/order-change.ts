import { MARKET_SHIPPING, MARKET_SHIPPING_IDS, MARKET_SHIPPING_LABELS, type MarketAddress, type MarketOrder, type MarketShippingId } from "@benchme/scenarios";
import type { PaymentMethod } from "@benchme/site-kit";
import { button, cardFields, choiceCards, date, definitions, esc, href, notice, panel, secureLine, type Choice, type Html, type PageCtx } from "@benchme/site-ui";
import type { VariantView } from "../../db/catalog-repo.js";
import type { OrderChangeQuoteView } from "../../db/orders-repo.js";
import { ADDRESS_KIND, addressLines, helpHref, hidden, img, lineRow, price, stockWords, sum, totals, variantWords } from "../parts.js";
import { orderHref } from "./orders.js";

export interface ChangeFormData {
  order: MarketOrder;
  addresses: readonly MarketAddress[];
  /** Every variant of the products in the order, to choose another colour or size from. */
  variants: readonly VariantView[];
  /** What the form held when it was refused, to show again. */
  picked?: { address?: string | undefined; shipping?: string | undefined; swaps?: Readonly<Record<number, string>> } | undefined;
  error?: string | undefined;
  /** The reason code of the refusal, beside its words. */
  errorCode?: string | undefined;
}

const FEES: Readonly<Record<MarketShippingId, string>> = {
  standard: `${sum(MARKET_SHIPPING.standardFee)}, free on orders of ${price(MARKET_SHIPPING.freeStandardOver)} or more · 3 to 5 business days`,
  express: `${sum(MARKET_SHIPPING.expressFee)} · next business day, or two to the far cities`,
  "next-day": `${sum(MARKET_SHIPPING.nextDayFee)} · the business day after it leaves us`,
};

/** The form that asks what to change about an order still processing: where it goes, how it ships, which colour or size. */
export function changeForm(ctx: PageCtx, d: ChangeFormData): Html {
  const o = d.order;
  const address = d.picked?.address ?? o.address.id;
  const shipping = d.picked?.shipping ?? o.shippingMethod;
  const addresses: Choice[] = d.addresses.map((a) => ({ value: a.id, title: a.label, detail: [addressLines(a).join(", "), ADDRESS_KIND[a.kind] ?? a.kind], checked: a.id === address, ...(a.id === o.address.id ? { badge: "Now" } : {}) }));
  const methods: Choice[] = MARKET_SHIPPING_IDS.map((id) => ({ value: id, title: MARKET_SHIPPING_LABELS[id], detail: [FEES[id]], checked: id === shipping, ...(id === o.shippingMethod ? { badge: "Now" } : {}) }));
  const lines = o.lines
    .map((l) => {
      const options = d.variants.filter((v) => v.productId === l.productId);
      const chosen = d.picked?.swaps?.[l.lineNo] ?? l.variantId;
      const control =
        options.length > 1
          ? `<label class="visually-hidden" for="swap-${l.lineNo}">Colour or size of ${esc(l.name)}</label><select class="field__input field__select" id="swap-${l.lineNo}" name="swap_${l.lineNo}">${options
              .map((v) => `<option value="${esc(v.id)}"${v.id === chosen ? " selected" : ""}${v.availability === "out" && v.id !== l.variantId ? " disabled" : ""}>${esc(variantWords(v))}${v.id === l.variantId ? " (now)" : ` · ${esc(stockWords(v))}${v.price !== l.unitPrice ? ` · ${esc(price(v.price))}` : ""}`}</option>`)
              .join("")}</select>`
          : '<span class="hd-swap__only">Comes in one option</span>';
      return `<li class="hd-swap"><span class="hd-line__media">${img(ctx, d.variants.find((v) => v.id === l.variantId)?.image ?? "", "")}</span><span class="hd-swap__text"><span class="hd-line__name">${esc(l.name)}</span><span class="hd-line__meta">${esc([variantWords(l), `Qty ${l.qty}`].filter(Boolean).join(" · "))}</span></span><span class="hd-swap__control">${control}</span></li>`;
    })
    .join("");
  return `<div class="hd-change" data-order-id="${esc(o.id)}">${d.error ? `<div data-refused="${esc(d.errorCode ?? "")}">${notice({ tone: "error", title: "That change cannot be made", body: `<p>${esc(d.error)}</p>` })}</div>` : ""}
<form class="hd-step" method="post" action="${esc(orderHref(ctx, o.id, "/change"))}">
${panel({ title: "Where it is going", intro: "One of your saved addresses.", aside: `<a class="link" href="${esc(href(ctx.prefix, "/account/addresses"))}">Manage addresses</a>`, body: choiceCards({ legend: "Delivery address", name: "address", choices: addresses, hideLegend: true }) })}
${panel({ title: "How it ships", body: choiceCards({ legend: "Shipping", name: "shipping", choices: methods, hideLegend: true }) })}
${panel({ title: "Colour or size", intro: "Swap an item for another colour or size of the same product. An order cannot gain or lose items: for that, cancel it and order again.", body: `<ul class="hd-swaps">${lines}</ul>` })}
<div class="hd-step__actions">${button({ label: "See what the change costs", size: "lg" })}<a class="link" href="${esc(orderHref(ctx, o.id))}">Keep the order as it is</a></div>
<p class="hd-step__hint">Nothing changes until you confirm on the next page. <a href="${esc(helpHref(ctx, "orders"))}">Changing an order</a></p></form></div>`;
}

/** A change's quote, to confirm: what the order would be, what it comes to, and the difference to pay or to get back. */
export function changeConfirm(ctx: PageCtx, d: { order: MarketOrder; quote: OrderChangeQuoteView; methods: readonly PaymentMethod[]; images: ReadonlyMap<string, VariantView>; error?: string | undefined; errorCode?: string | undefined; chosenMethod?: string | undefined }): Html {
  const q = d.quote;
  const o = d.order;
  const more = q.difference > 0;
  const picked = d.chosenMethod ?? o.paymentMethodId ?? d.methods[0]?.id ?? "new";
  const choices: Choice[] = [
    ...d.methods.map((m) => ({ value: m.id, title: m.label, detail: [`Expires ${String(m.expMonth).padStart(2, "0")}/${m.expYear}`], checked: picked === m.id, ...(m.id === o.paymentMethodId ? { badge: "Paid for this order" } : {}) })),
    { value: "new", title: "Another card", detail: ["Typed in for this change only. It is not saved."], checked: picked === "new" || !d.methods.some((m) => m.id === picked), reveal: d.methods.length ? cardFields().replace(/ required/g, "") : cardFields() },
  ];
  const outcome = more
    ? notice({ tone: "info", title: `This change costs ${sum(q.difference)} more`, body: "<p>The difference is charged to a card when you confirm.</p>" })
    : q.difference < 0
      ? notice({ tone: "ok", title: `This change gives ${sum(-q.difference)} back`, body: "<p>The difference goes back to where it was paid from when you confirm.</p>" })
      : notice({ tone: "info", title: "This change costs nothing", body: "<p>The order's total stays as it is.</p>" });
  const lines = [
    { label: "Items", amount: q.subtotal },
    ...(q.discount > 0 ? [{ label: "Discount", amount: -q.discount, kind: "discount" as const }] : []),
    { label: q.shippingLabel, amount: q.shipping, ...(q.shipping === 0 ? { words: "Free" } : {}) },
    { label: `Sales tax, ${q.address.city}`, amount: q.tax },
  ];
  return `<div class="hd-change" data-order-id="${esc(o.id)}" data-quote-id="${esc(q.quoteId)}" data-difference="${q.difference.toFixed(2)}">${d.error ? `<div data-refused="${esc(d.errorCode ?? "")}">${notice({ tone: "error", title: "The change was not made", body: `<p>${esc(d.error)}</p>` })}</div>` : ""}
${outcome}
<form class="hd-step" method="post" action="${esc(orderHref(ctx, o.id, "/change/confirm"))}">${hidden("quote", q.quoteId)}
${panel({ title: "The order after the change", body: `${definitions([{ label: "Deliver to", value: addressLines(q.address).join(", ") }, { label: "Shipping", value: q.shippingLabel }, { label: "Arrives by", value: date(q.estimatedDelivery, "full") }])}<ul class="hd-lines hd-lines--wide">${q.items.map((l) => lineRow(ctx, l, { image: d.images.get(l.variantId)?.image, note: `${sum(l.unitPrice)} each` })).join("")}</ul>` })}
${panel({ title: "What it comes to", body: `${totals({ lines, total: { label: "New order total", amount: q.newTotal } })}<dl class="price hd-totals hd-totals--after"><div class="price-line"><dt>Order total now</dt><dd>${esc(sum(q.currentTotal))}</dd></div><div class="price-line price-line--due"><dt>${more ? "To pay now" : q.difference < 0 ? "Back to you" : "Difference"}</dt><dd>${esc(sum(Math.abs(q.difference)))}</dd></div></dl>` })}
${more ? panel({ title: "Pay the difference with", body: choiceCards({ legend: "Pay with", name: "method", choices, hideLegend: true }) }) : ""}
<div class="hd-step__actions">${button({ label: more ? `Pay ${sum(q.difference)} and confirm` : "Confirm the change", size: "lg" })}<a class="link" href="${esc(orderHref(ctx, o.id, "/change"))}">Back</a></div>
${more ? secureLine("Payments are encrypted. The price is held for 15 minutes.") : ""}</form></div>`;
}
