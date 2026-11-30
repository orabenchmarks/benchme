import type { air } from "@benchme/scenarios";
import { attrs, esc, flowLayout, href, icon, notice, panel, type Html, type PageCtx } from "@benchme/site-ui";
import { EXTRAS, hiddenFields, slotKind, slotLabel, type Draft } from "../draft.js";
import { EXTRA_ICON, usd, type Places } from "../parts.js";
import { bookSteps, mobileTotal, stepHref, tripRail, type Priced } from "./flow.js";

/** What an option adds to the trip's price, as the rules priced it: an amount, included in the fare, or why it cannot be had. */
export type OptionPrice = { amount: number; quantity?: number | undefined } | { refused: string };

export interface ExtrasData {
  places: Places;
  draft: Draft & { fare: air.FareFamilyId };
  preview: Priced;
  /** What 0, 1, 2 and 3 checked bags each way come to for one passenger, for the whole trip. */
  bags: OptionPrice[];
  extras: Record<air.ExtraId, OptionPrice & { name: string }>;
  error?: string | undefined;
}

const EXTRA_TEXT: Readonly<Record<air.ExtraId, string>> = {
  priority: "Board first, with your cabin bag in the locker above your seat.",
  lounge: "Quiet, food and drink before you fly, at the airport you leave from.",
  insurance: "Cover for cancellation, medical costs and lost bags. Sold with the booking only.",
};

function bagSelect(d: Draft, i: number, bags: readonly OptionPrice[], round: boolean): Html {
  const t = d.travellers[i];
  if (!t) return "";
  const options = bags
    .map((o, n) => {
      const words = n === 0 ? "No checked bag" : `${n} checked bag${n > 1 ? "s" : ""}`;
      const cost = "refused" in o ? "" : n === 0 ? "" : o.amount === 0 ? " · included" : ` · +${usd(o.amount)}`;
      return `<option${attrs({ value: String(n), selected: t.bags === n, disabled: "refused" in o })}>${esc(words + cost)}</option>`;
    })
    .join("");
  return `<div class="tm-bag"><label class="tm-bag__who" for="f-p${i + 1}bags">${esc(t.name || slotLabel(d, i))}<span>${esc(round ? "Each way, 23 kg each" : "23 kg each")}</span></label><select id="f-p${i + 1}bags" name="p${i + 1}bags">${options}</select></div>`;
}

function extraCheck(id: air.ExtraId, o: ExtrasData["extras"][air.ExtraId], checked: boolean): Html {
  const included = !("refused" in o) && o.amount === 0;
  const off = "refused" in o || included;
  const aside = "refused" in o ? "Not available" : included ? "Included" : `+${usd(o.amount)}`;
  const detail = "refused" in o ? `${o.refused[0]?.toUpperCase() ?? ""}${o.refused.slice(1)}.` : included ? "Your fare already includes it." : EXTRA_TEXT[id];
  return `<label class="check tm-extra${off ? " check--disabled" : ""}"><input${attrs({ type: "checkbox", name: "extras", value: id, checked: checked && !off, disabled: off })}><span class="check__body"><span class="check__label">${esc(o.name)}</span><span class="check__detail">${esc(detail)}</span></span><span class="check__aside">${esc(aside)}</span></label>`;
}

export function extrasPage(ctx: PageCtx, x: ExtrasData): Html {
  const d = x.draft;
  const round = d.back !== null;
  const seated = d.travellers.map((_, i) => i).filter((i) => slotKind(d, i) !== "infant");
  const keep = hiddenFields(d, (key) => key === "extras" || /^p\d+bags$/.test(key));
  const bags = panel({
    title: "Checked bags",
    intro: `Up to 3 each, 23 kg a bag${round ? ", the same both ways" : ""}. Cheaper now than after booking. Everyone with a seat brings a cabin bag of up to 8 kg free.`,
    body: `<div class="tm-bags">${seated.map((i) => bagSelect(d, i, x.bags, round)).join("")}</div>`,
  });
  const extras = panel({
    title: "Make the trip easier",
    intro: "Optional, and for everyone on the booking. Nothing is added unless you tick it.",
    body: `<div class="tm-extras">${EXTRAS.map((id) => `<div class="tm-extra-row">${icon(EXTRA_ICON[id], "icon tm-extra-row__icon")}${extraCheck(id, x.extras[id], d.extras.includes(id))}</div>`).join("")}</div>`,
  });
  const main = `${mobileTotal(x.preview)}${x.error ? notice({ tone: "error", title: "That could not be added", body: `<p>${esc(x.error)}</p>` }) : ""}<form method="get" action="${esc(href(ctx.prefix, "/book/review"))}" class="tm-extrasform">${keep}${bags}${extras}
<div class="tm-step-actions"><button class="btn btn--lg tm-btn-sun" type="submit"><span>Review the trip</span>${icon("arrow-right", "icon icon--sm")}</button><a class="link" href="${esc(stepHref(ctx, "Seats", d))}">Back to seats</a></div></form>`;
  return `<div class="tm-flow">${flowLayout({ stepper: bookSteps(ctx, "Extras", d), title: "Bags and extras", intro: "Add what you will need now, while it costs less.", main, rail: tripRail(ctx, x.places, x.preview, { named: true }) })}</div>`;
}
