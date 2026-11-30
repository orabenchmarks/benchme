import { attrs, cx, esc, type Html } from "../html.js";
import { icon } from "../icons.js";
import { money } from "../format.js";
import { picture, type Picture } from "./basics.js";

/** What a paid flow is made of: the steps across the top, the price as lines that add up, the summary beside the form. */

export interface PriceLine {
  label: string;
  /** Dollars; negative for a discount. */
  amount: number;
  /** A second line under the label: "2 adults × 2 nights". */
  note?: string;
  kind?: "charge" | "discount" | "tax" | "fee";
}

/** The sum of a breakdown's lines, to the cent: what its total must be. */
export function sumLines(lines: readonly Pick<PriceLine, "amount">[]): number {
  return Math.round(lines.reduce((sum, l) => sum + Math.round(l.amount * 100), 0)) / 100;
}

/**
 * A price as lines and their total. The total it prints is the one it is given; it refuses to print one that is not
 * the sum of the lines above it, so a page can never show a breakdown that does not add up.
 */
export function priceBreakdown(o: { lines: readonly PriceLine[]; total: { label: string; amount: number }; footnote?: string; due?: { label: string; amount: number } }): Html {
  if (Math.abs(sumLines(o.lines) - o.total.amount) > 0.005) throw new Error(`price breakdown does not add up: lines come to ${sumLines(o.lines)}, total says ${o.total.amount}`);
  const rows = o.lines
    .map((l) => `<div class="${cx("price-line", l.kind && `price-line--${l.kind}`)}"><dt>${esc(l.label)}${l.note ? `<span class="price-line__note">${esc(l.note)}</span>` : ""}</dt><dd>${esc(money(l.amount, { cents: true }))}</dd></div>`)
    .join("");
  return `<dl class="price">${rows}<div class="price-line price-line--total"><dt>${esc(o.total.label)}</dt><dd>${esc(money(o.total.amount, { cents: true }))}</dd></div>${
    o.due ? `<div class="price-line price-line--due"><dt>${esc(o.due.label)}</dt><dd>${esc(money(o.due.amount, { cents: true }))}</dd></div>` : ""
  }</dl>${o.footnote ? `<p class="price__footnote">${esc(o.footnote)}</p>` : ""}`;
}

/** Where the visitor is in a flow: the steps, the ones behind them linked back, the current one marked. */
export function stepper(o: { steps: readonly { label: string; href?: string }[]; current: number; label?: string }): Html {
  const items = o.steps
    .map((s, i) => {
      const state = i < o.current ? "done" : i === o.current ? "current" : "todo";
      const mark = `<span class="stepper__mark">${state === "done" ? icon("check", "icon icon--xs") : i + 1}</span>`;
      const body = s.href && state === "done" ? `<a href="${esc(s.href)}">${mark}<span>${esc(s.label)}</span></a>` : `<span>${mark}<span>${esc(s.label)}</span></span>`;
      return `<li${attrs({ class: `stepper__step stepper__step--${state}`, "aria-current": state === "current" ? "step" : undefined })}>${body}</li>`;
    })
    .join("");
  return `<nav class="stepper" aria-label="${esc(o.label ?? "Progress")}"><ol>${items}</ol></nav>`;
}

/** What is being bought, kept beside every step of a flow. `body` and `footer` are markup (the price lines, the terms). */
export function summaryRail(o: { title: string; image?: Picture; heading?: string; lines?: readonly string[]; rows?: readonly { label: string; value: string }[]; body?: Html; footer?: Html }): Html {
  return `<aside class="summary" aria-label="${esc(o.title)}"><h2 class="summary__title">${esc(o.title)}</h2>${
    o.image || o.heading ? `<div class="summary__item">${o.image ? `<div class="summary__media">${picture(o.image)}</div>` : ""}<div>${o.heading ? `<p class="summary__heading">${esc(o.heading)}</p>` : ""}${(o.lines ?? []).map((l) => `<p class="summary__line">${esc(l)}</p>`).join("")}</div></div>` : ""
  }${o.rows?.length ? `<dl class="summary__rows">${o.rows.map((r) => `<div><dt>${esc(r.label)}</dt><dd>${esc(r.value)}</dd></div>`).join("")}</dl>` : ""}${o.body ? `<div class="summary__body">${o.body}</div>` : ""}${o.footer ? `<div class="summary__footer">${o.footer}</div>` : ""}</aside>`;
}

/** A flow step's page: the steps, a title, the form on the left and the summary on the right (under it on a phone). All but the title are markup. */
export function flowLayout(o: { stepper?: Html; title: string; intro?: string; main: Html; rail: Html }): Html {
  return `<div class="container flow">${o.stepper ?? ""}<header class="flow__head"><h1 class="flow__title">${esc(o.title)}</h1>${o.intro ? `<p class="flow__intro">${esc(o.intro)}</p>` : ""}</header>
<div class="flow__grid"><div class="flow__main">${o.main}</div><div class="flow__rail">${o.rail}</div></div></div>`;
}

/** A block of a flow's form, numbered or not: guest details, extras, payment. `body` is markup. */
export function panel(o: { title: string; body: Html; intro?: string; id?: string; aside?: Html }): Html {
  return `<section${attrs({ class: "panel", id: o.id })}><header class="panel__head"><h2 class="panel__title">${esc(o.title)}</h2>${o.aside ?? ""}</header>${o.intro ? `<p class="panel__intro">${esc(o.intro)}</p>` : ""}<div class="panel__body">${o.body}</div></section>`;
}
