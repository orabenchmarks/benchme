import { MARKET_RETURNS, marketLineRefund, marketReturnWindowEnds, marketWarrantyEnds, type MarketOrder, type MarketProduct, type MarketReturn, type MarketReturnCondition, type MarketReturnResolution, type MarketWarrantyClaim } from "@benchme/scenarios";
import { badge, button, choiceCards, date, definitions, emptyState, esc, href, icon, notice, pager, panel, type Choice, type Html, type PageCtx, type PageSlice } from "@benchme/site-ui";
import type { VariantView } from "../../db/catalog-repo.js";
import { helpHref, img, stockWords, sum, variantWords } from "../parts.js";
import { orderHref } from "./orders.js";

const CONDITIONS: readonly { value: MarketReturnCondition; label: string }[] = [
  { value: "unopened", label: "Unopened" },
  { value: "opened", label: "Opened" },
  { value: "faulty", label: "Faulty" },
];
const RESOLUTION: Readonly<Record<MarketReturnResolution, string>> = { refund: "Refund", "store-credit": "Store credit", exchange: "Exchange" };

export interface ReturnFormData {
  order: MarketOrder;
  products: ReadonlyMap<string, MarketProduct>;
  /** Every variant of the products in the order: what an exchange can be for. */
  variants: readonly VariantView[];
  /** What the form held when it was refused, to show again. */
  picked?: { qty: Readonly<Record<number, number>>; condition: Readonly<Record<number, string>>; resolution?: string | undefined; exchange?: string | undefined } | undefined;
  error?: string | undefined;
  /** The reason code of the refusal, beside its words. */
  errorCode?: string | undefined;
}

/** The form that starts a return: which items, how many, in what state, and what is wanted for them. */
export function returnForm(ctx: PageCtx, d: ReturnFormData): Html {
  const o = d.order;
  const ends = o.deliveredOn ? marketReturnWindowEnds(o.deliveredOn) : null;
  if (o.status !== "delivered" || !ends) {
    return `${notice({ tone: "warn", title: "This order cannot be returned yet", body: `<p>Only a delivered order can be returned, and order ${esc(o.id)} is ${esc(o.status)}.</p>` })}<p class="hd-step__actions">${button({ label: "Back to the order", href: orderHref(ctx, o.id), variant: "secondary" })}</p>`;
  }
  const closed = ctx.today > ends;
  const rows = o.lines
    .map((l) => {
      const product = d.products.get(l.productId);
      const left = l.qty - l.returnedQty;
      const image = d.variants.find((v) => v.id === l.variantId)?.image;
      const why = product?.finalSale ? "Clearance, sold as final sale: it cannot be returned. If it is faulty, it is covered by its warranty." : left === 0 ? "Already returned." : "";
      const qty = d.picked?.qty[l.lineNo] ?? 0;
      const condition = d.picked?.condition[l.lineNo] ?? "opened";
      const controls = why
        ? `<p class="hd-return__why">${esc(why)}</p>`
        : `<div class="hd-return__controls"><label><span>Return</span><select class="field__input field__select" name="qty_${l.lineNo}">${Array.from({ length: left + 1 }, (_, n) => `<option value="${n}"${n === qty ? " selected" : ""}>${n === 0 ? "None" : `${n} of ${left}`}</option>`).join("")}</select></label>
<label><span>Condition</span><select class="field__input field__select" name="condition_${l.lineNo}">${CONDITIONS.map((c) => `<option value="${c.value}"${c.value === condition ? " selected" : ""}>${c.label}</option>`).join("")}</select></label></div>`;
      return `<li class="hd-return__line${why ? " hd-return__line--off" : ""}" data-line="${l.lineNo}"><span class="hd-line__media">${image ? img(ctx, image, "") : ""}</span><div class="hd-return__text"><p class="hd-line__name">${esc(l.name)}</p><p class="hd-line__meta">${esc([variantWords(l), `Bought ${l.qty}`, l.returnedQty ? `${l.returnedQty} returned` : ""].filter(Boolean).join(" · "))}</p>${
        why ? "" : `<p class="hd-line__note">Worth ${esc(sum(marketLineRefund(l, 1)))} back${left > 1 ? " each" : ""}${product?.hygiene ? " · worn in the ear: opened only if faulty" : ""}</p>`
      }</div>${controls}</li>`;
    })
    .join("");
  const exchangeable = o.lines.filter((l) => l.qty - l.returnedQty > 0 && !d.products.get(l.productId)?.finalSale);
  const groups = exchangeable
    .map((l) => {
      const others = d.variants.filter((v) => v.productId === l.productId && v.id !== l.variantId);
      return others.length ? `<optgroup label="${esc(l.name)}">${others.map((v) => `<option value="${esc(v.id)}"${d.picked?.exchange === v.id ? " selected" : ""}${v.availability === "out" ? " disabled" : ""}>${esc(variantWords(v))} · ${esc(stockWords(v))}</option>`).join("")}</optgroup>` : "";
    })
    .join("");
  const resolution = d.picked?.resolution ?? "refund";
  const choices: Choice[] = [
    { value: "refund", title: "A refund", detail: ["Back to the card you paid with. What a gift card or store credit paid comes back as store credit."], checked: resolution === "refund" },
    { value: "store-credit", title: "Store credit", detail: ["The whole amount as credit on your account, to spend here."], checked: resolution === "store-credit" },
    {
      value: "exchange",
      title: "An exchange",
      detail: ["One item, for another colour or size of the same product at the same price, if it is in stock."],
      checked: resolution === "exchange",
      disabled: !groups,
      ...(groups ? { reveal: `<div class="field"><label class="field__label" for="exchange">Exchange it for</label><select class="field__input field__select" id="exchange" name="exchange"><option value="">Choose a colour or size</option>${groups}</select></div>` } : {}),
    },
  ];
  const window = closed ? notice({ tone: "warn", title: "The return window is closed", body: `<p>Order ${esc(o.id)} was delivered on ${esc(date(o.deliveredOn ?? ""))}; returns closed on ${esc(date(ends))}. A fault is a warranty matter.</p>` }) : notice({ tone: "info", body: `<p>Delivered ${esc(date(o.deliveredOn ?? ""))}. Items can come back until <strong>${esc(date(ends))}</strong>, ${MARKET_RETURNS.windowDays} days after delivery. Shipping charges are not refunded.</p>` });
  return `<div class="hd-return" data-order-id="${esc(o.id)}">${d.error ? `<div data-refused="${esc(d.errorCode ?? "")}">${notice({ tone: "error", title: "The return was not started", body: `<p>${esc(d.error)}</p>` })}</div>` : ""}${window}
<form class="hd-step" method="post" action="${esc(orderHref(ctx, o.id, "/return"))}">
${panel({ title: "What is coming back?", intro: "Choose how many of each item, and the state it is in.", body: `<ul class="hd-return__lines">${rows}</ul>` })}
${panel({ title: "What would you like for it?", body: choiceCards({ legend: "Resolution", name: "resolution", choices, hideLegend: true }) })}
<div class="hd-step__actions">${button({ label: "Start the return", size: "lg" })}<a class="link" href="${esc(orderHref(ctx, o.id))}">Back to the order</a></div>
<p class="hd-step__hint">We issue a prepaid label straight away, good for ${MARKET_RETURNS.labelDays} days. <a href="${esc(helpHref(ctx, "returns"))}">Returns and exchanges</a></p></form></div>`;
}

const returnHref = (ctx: PageCtx, id: string): string => href(ctx.prefix, `/returns/${encodeURIComponent(id)}`);
const returnStatus = (r: MarketReturn): Html => badge(r.status === "received" ? "Received" : "Label issued", r.status === "received" ? "ok" : "accent");

export function returnsList(ctx: PageCtx, d: { slice: PageSlice<MarketReturn> }): Html {
  if (d.slice.total === 0) {
    return emptyState({ icon: "return", title: "No returns", text: `A return starts from a delivered order, within ${MARKET_RETURNS.windowDays} days of the day it arrived.`, action: button({ label: "Your orders", href: href(ctx.prefix, "/orders") }) });
  }
  const card = (r: MarketReturn) => `<li class="hd-order" data-return-id="${esc(r.id)}"><a class="hd-order__link" href="${esc(returnHref(ctx, r.id))}"><div class="hd-order__head"><p class="hd-order__id">Return ${esc(r.id)}</p>${returnStatus(r)}</div>
<p class="hd-order__meta">Started ${esc(date(r.requestedOn))} · from order ${esc(r.orderId)} · ${esc(RESOLUTION[r.resolution])}${r.refund > 0 ? ` of ${esc(sum(r.refund))}` : ""}</p><p class="hd-order__where">${esc(r.items.map((i) => `${i.qty} × ${i.name}`).join(", "))}</p>
<div class="hd-order__foot"><span class="hd-order__names">Drop off by ${esc(date(r.dropOffBy, "short"))}</span><span class="hd-arrow-link">View return${icon("arrow-right", "icon icon--sm hd-arrow")}</span></div></a></li>`;
  return `<ul class="hd-orders">${d.slice.items.map(card).join("")}</ul>${pager({ page: d.slice.page, pages: d.slice.pages, hrefFor: (n) => href(ctx.prefix, `/returns${n === 1 ? "" : `?page=${n}`}`), label: "Pages of returns" })}`;
}

/** A return's own page: its prepaid label, what is coming back, and where the money goes. */
export function returnPage(ctx: PageCtx, d: { ret: MarketReturn; variants: readonly VariantView[]; started?: boolean | undefined }): Html {
  const r = d.ret;
  const wanted = r.exchangeVariantId ? d.variants.find((v) => v.id === r.exchangeVariantId) : undefined;
  const money =
    r.resolution === "exchange"
      ? [{ label: "In exchange", value: wanted ? `${r.items[0]?.name ?? ""}, ${variantWords(wanted)}: sent when the return arrives` : "Another colour or size of the same product" }]
      : [
          { label: "Total refund", value: sum(r.refund) },
          ...(r.refundToCard > 0 ? [{ label: "To your card", value: sum(r.refundToCard) }] : []),
          ...(r.refundToStoreCredit > 0 ? [{ label: "To store credit", value: sum(r.refundToStoreCredit) }] : []),
        ];
  const items = r.items
    .map((i) => `<li class="hd-line"><span class="hd-line__media">${d.variants.find((v) => v.id === i.variantId) ? img(ctx, d.variants.find((v) => v.id === i.variantId)?.image ?? "", "") : ""}</span><span class="hd-line__text"><span class="hd-line__name">${esc(i.name)}</span><span class="hd-line__meta">Qty ${i.qty} · ${esc(CONDITIONS.find((c) => c.value === i.condition)?.label ?? i.condition)}</span></span><span class="hd-line__total">${r.resolution === "exchange" ? "" : esc(sum(i.refund))}</span></li>`)
    .join("");
  return `<div class="hd-returnpage" data-return-id="${esc(r.id)}" data-refund="${r.refund.toFixed(2)}">${d.started ? notice({ tone: "ok", title: "Your return is started", body: "<p>The label below is ready to use. Nothing more to do until you drop the parcel off.</p>" }) : ""}
<div class="hd-orderpage__grid"><div class="hd-orderpage__main">
<section class="hd-label" aria-label="Prepaid return label"><div class="hd-label__head"><p class="hd-label__brand">Halden Audio · prepaid return</p>${returnStatus(r)}</div>
<p class="hd-label__code" data-label-code>${esc(r.labelCode)}</p><div class="hd-label__bars" aria-hidden="true"></div>
<p class="hd-label__note">Show this code at any drop-off point, or write it on the parcel. Drop it off by <strong>${esc(date(r.dropOffBy, "full"))}</strong>.</p></section>
${panel({ title: "What is coming back", body: `<ul class="hd-lines hd-lines--wide">${items}</ul>` })}</div>
<div class="hd-orderpage__side">${panel({ title: RESOLUTION[r.resolution], body: definitions(money) })}
${panel({ title: "The return", body: definitions([{ label: "From order", value: `<a href="${esc(orderHref(ctx, r.orderId))}">${esc(r.orderId)}</a>`, raw: true }, { label: "Started", value: date(r.requestedOn) }, { label: "Drop off by", value: date(r.dropOffBy) }]) })}
<p class="hd-step__hint"><a href="${esc(helpHref(ctx, "returns"))}">How returns work</a></p></div></div></div>`;
}

export interface WarrantyFormData {
  order: MarketOrder;
  products: ReadonlyMap<string, MarketProduct>;
  claims: readonly MarketWarrantyClaim[];
  variants: readonly VariantView[];
  picked?: { line?: number | undefined; issue?: string | undefined } | undefined;
  error?: string | undefined;
  /** The reason code of the refusal, beside its words. */
  errorCode?: string | undefined;
}

/** The form that opens a warranty claim: which item, and what is wrong with it. */
export function warrantyForm(ctx: PageCtx, d: WarrantyFormData): Html {
  const o = d.order;
  const choices: Choice[] = o.lines.map((l) => {
    const product = d.products.get(l.productId);
    const ends = o.deliveredOn ? marketWarrantyEnds(o.deliveredOn, product?.warrantyMonths ?? 12) : null;
    const open = d.claims.find((c) => c.lineNo === l.lineNo);
    const over = ends !== null && ctx.today > ends;
    return {
      value: String(l.lineNo),
      title: l.name,
      detail: [variantWords(l), open ? `Claim ${open.id} is already open for this item.` : ends ? (over ? `Its ${product?.warrantyMonths ?? 12}-month warranty ended on ${date(ends)}.` : `Covered until ${date(ends)} (${product?.warrantyMonths ?? 12} months from delivery).`) : "The warranty starts when the order is delivered."].filter(Boolean),
      checked: d.picked?.line === l.lineNo || (d.picked?.line === undefined && o.lines.length === 1),
    };
  });
  return `<div class="hd-warranty" data-order-id="${esc(o.id)}">${d.error ? `<div data-refused="${esc(d.errorCode ?? "")}">${notice({ tone: "error", title: "The claim was not opened", body: `<p>${esc(d.error)}</p>` })}</div>` : ""}
<form class="hd-step" method="post" action="${esc(orderHref(ctx, o.id, "/warranty"))}">
${panel({ title: "Which item is faulty?", body: choiceCards({ legend: "Item", name: "line", choices, hideLegend: true }) })}
${panel({ title: "What is wrong with it?", intro: "A sentence or two is enough: what it does, and since when.", body: `<div class="field"><label class="field__label" for="issue">The fault</label><textarea class="field__input hd-textarea" id="issue" name="issue" rows="4" minlength="3" maxlength="500" required>${esc(d.picked?.issue ?? "")}</textarea></div>` })}
<div class="hd-step__actions">${button({ label: "Open the claim", size: "lg" })}<a class="link" href="${esc(orderHref(ctx, o.id))}">Back to the order</a></div>
<p class="hd-step__hint">We repair or replace a faulty product at no cost, shipping included. A warranty claim is not a refund. <a href="${esc(helpHref(ctx, "warranty"))}">Warranty</a></p></form></div>`;
}
