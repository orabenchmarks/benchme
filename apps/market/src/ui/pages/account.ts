import type { MarketAddress, MarketOrder } from "@benchme/scenarios";
import type { Account } from "@benchme/site-kit";
import { accountLayout, badge, button, date, definitions, esc, field, href, icon, notice, panel, type Html, type PageCtx } from "@benchme/site-ui";
import type { GiftCardView } from "../../db/account-repo.js";
import { ADDRESS_KIND, addressLines, helpHref, hidden, sum } from "../parts.js";
import { addressFields } from "./checkout.js";
import { orderHref, statusBadge } from "./orders.js";

const NAV = [
  { label: "Overview", href: "/account", icon: "user" },
  { label: "Orders", href: "/orders", icon: "box" },
  { label: "Returns", href: "/returns", icon: "return" },
  { label: "Addresses", href: "/account/addresses", icon: "pin" },
  { label: "Payment methods", href: "/account/payment-methods", icon: "card" },
  { label: "Gift cards and credit", href: "/account/wallet", icon: "gift" },
] as const;

/** Any page of the account in its frame: the account's sections down the side, the page beside them. `main` and `aside` are markup. */
export function accountFrame(ctx: PageCtx, o: { title: string; intro?: string; current: string; main: Html; aside?: Html }): Html {
  return accountLayout({ title: o.title, ...(o.intro ? { intro: o.intro } : {}), nav: NAV.map((n) => ({ ...n, href: href(ctx.prefix, n.href) })), current: href(ctx.prefix, o.current), main: o.main, ...(o.aside ? { aside: o.aside } : {}) });
}

export function overviewPage(ctx: PageCtx, d: { account: Account; orders: readonly MarketOrder[]; addresses: readonly MarketAddress[] }): Html {
  const a = d.account;
  const home = d.addresses.find((x) => x.isDefault) ?? d.addresses[0];
  const recent = d.orders.slice(0, 3);
  const orders = recent.length
    ? `<ul class="hd-recent">${recent.map((o) => `<li><a href="${esc(orderHref(ctx, o.id))}"><span class="hd-recent__id">${esc(o.id)}</span><span class="hd-recent__meta">${esc(date(o.placedOn, "short"))} · ${esc(sum(o.total))}</span></a>${statusBadge(o.status)}</li>`).join("")}</ul><p><a class="link" href="${esc(href(ctx.prefix, "/orders"))}">All your orders</a></p>`
    : `<p class="hd-muted">No orders yet.</p><p>${button({ label: "Shop the range", href: href(ctx.prefix, "/collections/all"), variant: "secondary", size: "sm" })}</p>`;
  return `<div class="hd-account-grid">${panel({
    title: "Your details",
    body: definitions([
      { label: "Name", value: a.name },
      { label: "Email", value: a.email },
      { label: "Phone", value: a.phone ?? "Not given" },
      ...(a.address ? [{ label: "Home", value: `${a.address.line1}, ${a.address.city} ${a.address.postcode}` }] : []),
    ]),
  })}
${panel({ title: "Recent orders", body: orders })}
${panel({ title: "Default delivery address", aside: `<a class="link" href="${esc(href(ctx.prefix, "/account/addresses"))}">Manage</a>`, body: home ? `<p class="hd-address__lines">${addressLines(home).map(esc).join("<br>")}</p>` : '<p class="hd-muted">No saved address yet. Add one and checkout is two clicks shorter.</p>' })}
${panel({ title: "Need a hand?", body: `<ul class="hd-linklist"><li><a href="${esc(helpHref(ctx, "orders"))}">Cancelling or changing an order</a></li><li><a href="${esc(helpHref(ctx, "returns"))}">Returns and exchanges</a></li><li><a href="${esc(helpHref(ctx, "warranty"))}">Warranty</a></li><li><a href="${esc(helpHref(ctx, "contact"))}">Contact us</a></li></ul>` })}</div>`;
}

export interface AddressesData {
  addresses: readonly MarketAddress[];
  /** The address being edited, when one is. */
  editing?: MarketAddress | undefined;
  typed?: Record<string, string | undefined> | undefined;
  error?: string | undefined;
  /** The reason code of the refusal, beside its words. */
  errorCode?: string | undefined;
  did?: string | undefined;
}

export function addressesPage(ctx: PageCtx, d: AddressesData): Html {
  const at = (path: string) => href(ctx.prefix, `/account/addresses${path}`);
  const card = (a: MarketAddress) => `<li class="hd-address" data-address-id="${esc(a.id)}"><div class="hd-address__head"><h3 class="hd-address__label">${icon(a.kind === "locker" ? "box" : a.kind === "work" ? "suitcase" : "home", "icon icon--sm")}${esc(a.label)}</h3>${a.isDefault ? badge("Default", "accent") : ""}</div>
<p class="hd-address__lines">${addressLines(a).map(esc).join("<br>")}</p><p class="hd-address__kind">${esc(ADDRESS_KIND[a.kind] ?? a.kind)}</p>
<div class="hd-address__actions"><a class="hd-linkbtn" href="${esc(at(`/${encodeURIComponent(a.id)}`))}">${icon("edit", "icon icon--sm")}<span>Edit</span></a>${a.isDefault ? "" : `<form method="post" action="${esc(at(`/${encodeURIComponent(a.id)}/default`))}"><button class="hd-linkbtn" type="submit">Make default</button></form>`}<form method="post" action="${esc(at(`/${encodeURIComponent(a.id)}/remove`))}"><button class="hd-linkbtn" type="submit" aria-label="Remove ${esc(a.label)}">${icon("trash", "icon icon--sm")}<span>Remove</span></button></form></div></li>`;
  const e = d.editing;
  const values = d.typed ?? (e ? { label: e.label, recipient: e.recipient, line1: e.line1, city: e.city, postcode: e.postcode, kind: e.kind } : {});
  const form = `<form class="form form--grid" method="post" action="${esc(e ? at(`/${encodeURIComponent(e.id)}`) : at(""))}">${addressFields(values)}
<label class="check"><input type="checkbox" name="makeDefault" value="1"${e?.isDefault ? " checked" : ""}><span class="check__body"><span class="check__label">Make this my default address</span></span></label>
<div class="hd-step__actions">${button({ label: e ? "Save changes" : "Add address" })}${e ? `<a class="link" href="${esc(at(""))}">Cancel</a>` : ""}</div></form>`;
  return `${d.did ? notice({ tone: "ok", body: `<p>${esc(d.did)}</p>` }) : ""}${d.error ? `<div data-refused="${esc(d.errorCode ?? "")}">${notice({ tone: "error", title: "That address was not saved", body: `<p>${esc(d.error)}</p>` })}</div>` : ""}
${d.addresses.length ? `<ul class="hd-addresses">${d.addresses.map(card).join("")}</ul>` : '<p class="hd-muted">You have no saved addresses.</p>'}
${panel({ title: e ? `Edit ${e.label}` : "Add an address", id: "address-form", intro: "We deliver to six cities. Express and next-day delivery need a street address, not a parcel locker.", body: form })}`;
}

export function walletPage(ctx: PageCtx, d: { cards: readonly GiftCardView[]; credit: number; checked?: { code: string; card: GiftCardView | null } | undefined }): Html {
  const cards = d.cards.length
    ? `<ul class="hd-giftcards">${d.cards.map((c) => `<li class="hd-giftcard-item${c.balance === 0 ? " hd-giftcard-item--spent" : ""}" data-gift-card="${esc(c.code)}"><span class="hd-giftcard-item__mark">${icon("gift")}</span><span class="hd-giftcard-item__text"><span class="hd-code">${esc(c.code)}</span><span>${c.balance === 0 ? "Spent" : `${esc(sum(c.balance))} left`} of ${esc(sum(c.initialBalance))}</span></span></li>`).join("")}</ul>`
    : '<p class="hd-muted">No gift cards have been sent to this account.</p>';
  const looked = d.checked ? (d.checked.card ? notice({ tone: d.checked.card.balance > 0 ? "ok" : "warn", body: `<p><strong>${esc(d.checked.card.code)}</strong> has ${esc(sum(d.checked.card.balance))} left of ${esc(sum(d.checked.card.initialBalance))}.</p>` }) : notice({ tone: "error", body: `<p>${esc(d.checked.code)} is not one of our gift card codes.</p>` })) : "";
  return `<div class="hd-account-grid">${panel({ title: "Store credit", body: `<p class="hd-balance" data-store-credit="${d.credit.toFixed(2)}">${esc(sum(d.credit))}</p><p class="hd-muted">${d.credit > 0 ? "Choose to use it at checkout: it pays after a gift card and before your card." : "Credit appears here when you take a return as store credit."}</p>` })}
${panel({ title: "Your gift cards", body: `${cards}<p class="hd-muted">A gift card is its code: enter it at checkout. Whoever has the code can spend it.</p>` })}
${panel({ title: "Check a gift card", body: `<form class="hd-giftcard" method="get" action="${esc(href(ctx.prefix, "/account/wallet"))}">${field({ label: "Gift card code", name: "code", value: d.checked?.code, placeholder: "HALD-XXXX-XXXX", required: true, attrs: { autocapitalize: "characters", autocomplete: "off" } })}${hidden("check", "1")}${button({ label: "Check balance", variant: "secondary" })}</form>${looked}` })}
${panel({ title: "How they pay", body: `<p class="hd-muted">One gift card per order. It pays after any promo code; store credit pays next; your card pays the rest. If an order is cancelled, each part goes back to where it came from.</p><p><a class="link" href="${esc(helpHref(ctx, "gift-cards"))}">Gift cards and store credit</a></p>` })}</div>`;
}
