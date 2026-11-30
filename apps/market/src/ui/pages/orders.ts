import { MARKET_ORDER_STATUSES, MARKET_RETURNS, MARKET_SHIPPING_LABELS, marketReturnWindowEnds, marketWarrantyEnds, type MarketOrder, type MarketOrderStatus, type MarketProduct, type MarketReturn, type MarketWarrantyClaim } from "@benchme/scenarios";
import { badge, button, date, definitions, emptyState, esc, href, icon, notice, pager, panel, plural, query, tabs, type Html, type PageCtx, type PageSlice, type Tone } from "@benchme/site-ui";
import type { VariantView } from "../../db/catalog-repo.js";
import { addressLines, helpHref, img, lineRow, productHref, sum, totals, type TotalsLine } from "../parts.js";

type Images = ReadonlyMap<string, VariantView>;

const STATUS: Readonly<Record<MarketOrderStatus, { label: string; tone: Tone }>> = {
  processing: { label: "Processing", tone: "accent" },
  shipped: { label: "Shipped", tone: "highlight" },
  delivered: { label: "Delivered", tone: "ok" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};
export const statusBadge = (s: MarketOrderStatus): Html => `<span data-status="${s}">${badge(STATUS[s].label, STATUS[s].tone)}</span>`;
export const orderHref = (ctx: PageCtx, id: string, rest = ""): string => href(ctx.prefix, `/orders/${encodeURIComponent(id)}${rest}`);

/** What an order is doing, in a line: when it should arrive, when it did, when it was cancelled. */
function whereItIs(o: MarketOrder): string {
  if (o.status === "cancelled") return `Cancelled ${date(o.cancelledOn ?? o.placedOn)}`;
  if (o.status === "delivered") return `Delivered ${date(o.deliveredOn ?? o.estimatedDelivery)}`;
  if (o.status === "shipped") return `On its way: arrives by ${date(o.estimatedDelivery, "short")}`;
  return `Arrives by ${date(o.estimatedDelivery, "short")}`;
}

export interface OrdersData {
  slice: PageSlice<MarketOrder>;
  /** Every order of the account, for the tabs' counts. */
  all: readonly MarketOrder[];
  status?: MarketOrderStatus | undefined;
  images: Images;
}

export function ordersList(ctx: PageCtx, d: OrdersData): Html {
  const at = (status?: string, page?: number) => href(ctx.prefix, `/orders${query({ status, page })}`);
  const nav = tabs(
    [{ label: "All", href: at(), current: d.status === undefined, count: d.all.length }, ...MARKET_ORDER_STATUSES.map((s) => ({ label: STATUS[s].label, href: at(s), current: d.status === s, count: d.all.filter((o) => o.status === s).length }))],
    "Orders by status",
  );
  if (d.all.length === 0) {
    return emptyState({ icon: "box", title: "No orders yet", text: "When you place an order it shows here, with its tracking and everything you can still do with it.", action: button({ label: "Shop the range", href: href(ctx.prefix, "/collections/all") }) });
  }
  const card = (o: MarketOrder) => {
    const units = o.lines.reduce((n, l) => n + l.qty, 0);
    const thumbs = o.lines.slice(0, 4).map((l) => `<span class="hd-order__thumb">${d.images.get(l.variantId) ? img(ctx, d.images.get(l.variantId)?.image ?? "", "") : ""}</span>`).join("");
    return `<li class="hd-order" data-order-id="${esc(o.id)}"><a class="hd-order__link" href="${esc(orderHref(ctx, o.id))}"><div class="hd-order__head"><p class="hd-order__id">Order ${esc(o.id)}</p>${statusBadge(o.status)}</div>
<p class="hd-order__meta">Placed ${esc(date(o.placedOn))} · ${esc(plural(units, "item"))} · ${esc(sum(o.total))}</p><p class="hd-order__where">${esc(whereItIs(o))}</p>
<div class="hd-order__foot"><span class="hd-order__thumbs">${thumbs}</span><span class="hd-order__names">${esc(o.lines.map((l) => l.name).join(", "))}</span><span class="hd-arrow-link">View order${icon("arrow-right", "icon icon--sm hd-arrow")}</span></div></a></li>`;
  };
  const list = d.slice.total === 0 ? `<p class="hd-list-empty">No ${esc(STATUS[d.status as MarketOrderStatus]?.label.toLowerCase() ?? "")} orders.</p>` : `<ul class="hd-orders">${d.slice.items.map(card).join("")}</ul>${pager({ page: d.slice.page, pages: d.slice.pages, hrefFor: (n) => at(d.status, n === 1 ? undefined : n), label: "Pages of orders" })}`;
  return `${nav}${list}`;
}

export interface OrderData {
  order: MarketOrder;
  images: Images;
  products: ReadonlyMap<string, MarketProduct>;
  returns: readonly MarketReturn[];
  claims: readonly MarketWarrantyClaim[];
  /** The saved card that paid, by its label; null when none did or it is no longer saved. */
  paidWith: string | null;
  /** What was just done, to say once: "changed", "cancelled", a claim's id. */
  did?: { kind: "changed" | "cancelled" | "claimed"; id?: string } | undefined;
  error?: string | undefined;
  /** The reason code of the refusal, beside its words. */
  errorCode?: string | undefined;
}

/** Where an order is: a tick for what has happened, a dot for what is happening now, a cross for a cancellation. */
function tracker(o: MarketOrder): Html {
  const MARK = { done: icon("check", "icon icon--xs"), current: `<span class="hd-track__dot"></span>`, todo: "", ended: icon("close", "icon icon--xs") };
  const step = (label: string, when: string | null, state: keyof typeof MARK) => `<li class="hd-track__step hd-track__step--${state === "ended" ? "current" : state}"><span class="hd-track__mark">${MARK[state]}</span><span class="hd-track__label">${esc(label)}</span><span class="hd-track__when">${esc(when ? date(when, "short") : "")}</span></li>`;
  if (o.status === "cancelled") return `<ol class="hd-track hd-track--cancelled">${step("Placed", o.placedOn, "done")}${step("Cancelled", o.cancelledOn, "ended")}</ol>`;
  const at = ["processing", "shipped", "delivered"].indexOf(o.status);
  return `<ol class="hd-track">${step("Placed", o.placedOn, "done")}${step("Shipped", o.shippedOn, at >= 1 ? "done" : "current")}${step("Delivered", o.deliveredOn ?? (at < 2 ? null : o.estimatedDelivery), at >= 2 ? "done" : "todo")}</ol>`;
}

/** What can still be done with an order, by its status: each is a rule of the store, said with its link to the page that states it. */
function actions(ctx: PageCtx, d: OrderData): Html {
  const o = d.order;
  const items: Html[] = [];
  if (o.status === "processing") {
    items.push(`<li class="hd-action"><div><h3 class="hd-action__title">Change this order</h3><p>Send it to another of your addresses, ship it another way, or swap an item's colour or size. We show what the change costs or gives back before you confirm.</p></div>${button({ label: "Change order", href: orderHref(ctx, o.id, "/change"), variant: "secondary" })}</li>`);
    items.push(`<li class="hd-action"><div><h3 class="hd-action__title">Cancel this order</h3><p>It has not left the warehouse, so it can be cancelled and refunded in full: each part of what you paid goes back to where it came from.</p></div><form method="post" action="${esc(orderHref(ctx, o.id, "/cancel"))}">${button({ label: "Cancel order", variant: "secondary", attrs: { "data-action": "cancel" } })}</form></li>`);
  } else if (o.status === "shipped") {
    items.push(`<li class="hd-action"><div><h3 class="hd-action__title">On its way</h3><p>This order is with the carrier, so it can no longer be changed or cancelled. Once it arrives you can return it within ${MARKET_RETURNS.windowDays} days.</p></div><a class="link" href="${esc(helpHref(ctx, "orders"))}">Your order</a></li>`);
  } else if (o.status === "delivered" && o.deliveredOn) {
    const ends = marketReturnWindowEnds(o.deliveredOn);
    const left = o.lines.some((l) => l.qty - l.returnedQty > 0);
    const open = ctx.today <= ends;
    items.push(
      open && left
        ? `<li class="hd-action"><div><h3 class="hd-action__title">Return or exchange</h3><p>Items can come back until <strong>${esc(date(ends))}</strong>. The label is on us; shipping charges are not refunded.</p></div>${button({ label: "Start a return", href: orderHref(ctx, o.id, "/return"), variant: "secondary" })}</li>`
        : `<li class="hd-action"><div><h3 class="hd-action__title">Returns</h3><p>${open ? "Everything in this order has been returned." : `The return window for this order closed on ${esc(date(ends))}. A fault is a warranty matter.`}</p></div><a class="link" href="${esc(helpHref(ctx, "returns"))}">Returns and exchanges</a></li>`,
    );
    const covered = o.lines.map((l) => marketWarrantyEnds(o.deliveredOn as string, d.products.get(l.productId)?.warrantyMonths ?? 12)).sort().at(-1) as string;
    items.push(`<li class="hd-action"><div><h3 class="hd-action__title">Something faulty?</h3><p>${ctx.today <= covered ? `Covered by warranty until <strong>${esc(date(covered))}</strong>. We repair or replace at no cost.` : `The warranty on this order ended on ${esc(date(covered))}.`}</p></div>${ctx.today <= covered ? button({ label: "Open a warranty claim", href: orderHref(ctx, o.id, "/warranty"), variant: "secondary" }) : `<a class="link" href="${esc(helpHref(ctx, "warranty"))}">Warranty</a>`}</li>`);
  } else if (o.status === "cancelled") {
    items.push(`<li class="hd-action"><div><h3 class="hd-action__title">Cancelled</h3><p>This order was cancelled on ${esc(date(o.cancelledOn ?? o.placedOn))}${o.refunded > 0 ? ` and ${esc(sum(o.refunded))} went back to your card` : ""}. Nothing more can be done with it.</p></div><a class="link" href="${esc(helpHref(ctx, "orders"))}">Your order</a></li>`);
  }
  return panel({ title: "What you can do", body: `<ul class="hd-actions">${items.join("")}</ul>` });
}

/** An order's own page: where it is, what is in it, what it came to, and what can still be done with it. */
export function orderPage(ctx: PageCtx, d: OrderData): Html {
  const o = d.order;
  const lines: TotalsLine[] = [
    { label: `Items (${o.lines.reduce((n, l) => n + l.qty, 0)})`, amount: o.subtotal },
    ...(o.discount > 0 ? [{ label: o.promoCode ? `Promo code ${o.promoCode}` : "Discount", amount: -o.discount, kind: "discount" as const }] : []),
    { label: MARKET_SHIPPING_LABELS[o.shippingMethod], amount: o.shipping, ...(o.shipping === 0 ? { words: "Free" } : {}) },
    { label: `Sales tax, ${o.address.city}`, amount: o.tax },
  ];
  const payments: TotalsLine[] = [...(o.giftCardApplied > 0 ? [{ label: `Gift card ${o.giftCardCode ?? ""}`.trim(), amount: -o.giftCardApplied, kind: "payment" as const }] : []), ...(o.storeCreditApplied > 0 ? [{ label: "Store credit", amount: -o.storeCreditApplied, kind: "payment" as const }] : [])];
  const said = d.did
    ? notice({
        tone: "ok",
        body: `<p>${esc(d.did.kind === "changed" ? "Your order was changed. The figures below are the new ones." : d.did.kind === "cancelled" ? "Your order was cancelled and refunded in full." : `Warranty claim ${d.did.id ?? ""} is open. We will be in touch about the repair or replacement.`)}</p>`,
      })
    : "";
  const items = o.lines
    .map((l) => {
      const product = d.products.get(l.productId);
      const note = [`${sum(l.unitPrice)} each`, l.returnedQty > 0 ? `${l.returnedQty} returned` : "", product?.finalSale ? "Final sale" : ""].filter(Boolean).join(" · ");
      return lineRow(ctx, l, { image: d.images.get(l.variantId)?.image, note, href: product ? productHref(ctx, product.slug) : undefined });
    })
    .join("");
  const after = [
    ...d.returns.map((r) => `<li><a href="${esc(href(ctx.prefix, `/returns/${encodeURIComponent(r.id)}`))}">Return ${esc(r.id)}</a><span>${esc(r.items.map((i) => `${i.qty} × ${i.name}`).join(", "))} · started ${esc(date(r.requestedOn, "short"))}</span></li>`),
    ...d.claims.map((c) => `<li data-claim-id="${esc(c.id)}"><strong>Warranty claim ${esc(c.id)}</strong><span>${esc(o.lines.find((l) => l.lineNo === c.lineNo)?.name ?? "")}: “${esc(c.issue)}” · opened ${esc(date(c.openedOn, "short"))} · ${esc(c.status)}</span></li>`),
  ];
  return `<div class="hd-orderpage" data-order-id="${esc(o.id)}" data-order-status="${o.status}" data-total="${o.total.toFixed(2)}">
${said}${d.error ? `<div data-refused="${esc(d.errorCode ?? "")}">${notice({ tone: "error", title: "That was not done", body: `<p>${esc(d.error)}</p>` })}</div>` : ""}
<div class="hd-orderpage__status"><div>${statusBadge(o.status)}<p class="hd-orderpage__where">${esc(whereItIs(o))}</p></div>${tracker(o)}</div>
<div class="hd-orderpage__grid"><div class="hd-orderpage__main">${panel({ title: "Items", body: `<ul class="hd-lines hd-lines--wide">${items}</ul>` })}${actions(ctx, d)}${after.length ? panel({ title: "Returns and claims", body: `<ul class="hd-after">${after.join("")}</ul>` }) : ""}</div>
<div class="hd-orderpage__side">${panel({
    title: "Delivery",
    body: definitions([
      { label: "Deliver to", value: addressLines(o.address).join(", ") },
      { label: "Shipping", value: MARKET_SHIPPING_LABELS[o.shippingMethod] },
      { label: o.status === "delivered" ? "Delivered" : "Arrives by", value: date(o.deliveredOn ?? o.estimatedDelivery, "full") },
      ...(o.trackingNumber ? [{ label: "Tracking", value: `<span class="hd-code" data-tracking>${esc(o.trackingNumber)}</span>`, raw: true }] : [{ label: "Tracking", value: o.status === "processing" ? "A tracking number appears here when it ships." : "None" }]),
    ]),
  })}
${panel({ title: "Payment", body: `${totals({ lines, total: { label: "Order total", amount: o.total }, payments, due: { label: d.paidWith ? `Charged to ${d.paidWith}` : "Charged to your card", amount: o.paid } })}${o.refunded > 0 ? `<p class="hd-refunded">${icon("return", "icon icon--sm")}<span>${esc(sum(o.refunded))} has gone back to your card.</span></p>` : ""}` })}</div></div></div>`;
}

