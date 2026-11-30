import { attrs, cx, esc, type Html } from "../html.js";
import { icon } from "../icons.js";
import { button, picture, type Picture } from "./basics.js";
import type { Option } from "./forms.js";

/**
 * The search bar and the hero it usually sits in. The bar is one GET form of native controls: a select or a text
 * box for where, two date inputs for when, number inputs for who. With scripts on, the kit turns the two dates into
 * one range picker and the numbers into a popover of − and + (public/js); with scripts off it is the same form.
 */
export type SearchField =
  | { kind: "select"; name: string; label: string; icon?: string; value?: string | undefined; options: readonly Option[]; placeholder?: string }
  | { kind: "text"; name: string; label: string; icon?: string; value?: string | undefined; placeholder?: string }
  | { kind: "date-range"; label: string; icon?: string; from: { name: string; label: string; value?: string | undefined }; to: { name: string; label: string; value?: string | undefined }; min: string; max?: string; unit?: string }
  | { kind: "counters"; label: string; icon?: string; counters: readonly { name: string; label: string; hint?: string; value: number; min: number; max: number; noun: readonly [one: string, many: string] }[] };

function searchField(f: SearchField): Html {
  const lead = f.icon ? icon(f.icon, "icon search-bar__icon") : "";
  if (f.kind === "select") {
    const placeholder = f.placeholder ? `<option value="">${esc(f.placeholder)}</option>` : "";
    return `<div class="search-bar__field">${lead}<label><span class="search-bar__label">${esc(f.label)}</span><select name="${esc(f.name)}">${placeholder}${f.options.map((o) => `<option${attrs({ value: o.value, selected: o.value === f.value })}>${esc(o.label)}</option>`).join("")}</select></label></div>`;
  }
  if (f.kind === "text") {
    return `<div class="search-bar__field">${lead}<label><span class="search-bar__label">${esc(f.label)}</span><input${attrs({ type: "search", name: f.name, value: f.value, placeholder: f.placeholder })}></label></div>`;
  }
  if (f.kind === "date-range") {
    const input = (d: { name: string; label: string; value?: string | undefined }, role: string) => `<label><span class="search-bar__label">${esc(d.label)}</span><input${attrs({ type: "date", name: d.name, value: d.value, min: f.min, max: f.max, "data-role": role })}></label>`;
    return `<div class="search-bar__field search-bar__field--dates" data-ui="date-range" data-label="${esc(f.label)}" data-unit="${esc(f.unit ?? "night")}">${lead}${input(f.from, "from")}${input(f.to, "to")}</div>`;
  }
  const inputs = f.counters
    .map((c) => `<label class="search-bar__counter"><span class="search-bar__label">${esc(c.label)}${c.hint ? ` <span class="search-bar__hint">${esc(c.hint)}</span>` : ""}</span><input${attrs({ type: "number", name: c.name, value: c.value, min: c.min, max: c.max, inputmode: "numeric", "data-one": c.noun[0], "data-many": c.noun[1] })}></label>`)
    .join("");
  return `<div class="search-bar__field search-bar__field--counters" data-ui="counters" data-label="${esc(f.label)}">${lead}${inputs}</div>`;
}

export function searchBar(o: { action: string; fields: readonly SearchField[]; submit: string; hidden?: Readonly<Record<string, string>>; cls?: string; label?: string }): Html {
  const hidden = Object.entries(o.hidden ?? {}).map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`).join("");
  return `<form class="${cx("search-bar", o.cls)}" method="get" action="${esc(o.action)}" role="search" aria-label="${esc(o.label ?? "Search")}">${hidden}${o.fields.map(searchField).join("")}<div class="search-bar__submit">${button({ label: o.submit, icon: "search", size: "lg" })}</div></form>`;
}

/**
 * A page's opening. "image": a photograph edge to edge with the words over it; "split": words beside a framed
 * photograph; "plain": words alone. `body` is markup placed under the words (a search bar); `actions` are buttons.
 */
export function hero(o: { variant?: "image" | "split" | "plain"; eyebrow?: string; title: string; text?: string; image?: Picture; body?: Html; actions?: Html; cls?: string }): Html {
  const variant = o.image ? (o.variant ?? "image") : "plain";
  const media = o.image ? `<div class="hero__media">${picture(o.image, { eager: true, sizes: "100vw" })}</div>` : "";
  return `<section class="${cx("hero", `hero--${variant}`, o.cls)}" data-section="hero">${media}<div class="container hero__inner"><div class="hero__copy">${o.eyebrow ? `<p class="eyebrow">${esc(o.eyebrow)}</p>` : ""}<h1 class="hero__title">${esc(o.title)}</h1>${
    o.text ? `<p class="hero__text">${esc(o.text)}</p>` : ""
  }${o.actions ? `<div class="hero__actions">${o.actions}</div>` : ""}</div>${o.body ? `<div class="hero__body">${o.body}</div>` : ""}</div></section>`;
}
