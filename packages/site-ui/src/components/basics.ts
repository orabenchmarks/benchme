import { attrs, cx, esc, type Html } from "../html.js";
import { icon } from "../icons.js";

/** The small pieces every page is made of. Each returns HTML; every value handed in is escaped unless its name says it is markup. */

export type Tone = "neutral" | "accent" | "ok" | "warn" | "error" | "highlight";

export interface ButtonOpts {
  label: string;
  /** A link when given, a submit button otherwise. */
  href?: string;
  variant?: "primary" | "secondary" | "ghost" | "light" | "link";
  size?: "sm" | "md" | "lg";
  icon?: string;
  block?: boolean;
  /** For a submit button: its name and value in the form. */
  name?: string;
  value?: string;
  disabled?: boolean;
  /** Extra attributes (data-*, form, formaction …). */
  attrs?: Readonly<Record<string, string | boolean>>;
}

export function button(o: ButtonOpts): Html {
  const cls = cx("btn", `btn--${o.variant ?? "primary"}`, o.size && o.size !== "md" && `btn--${o.size}`, o.block && "btn--block");
  const inner = `${o.icon ? icon(o.icon, "icon icon--sm") : ""}<span>${esc(o.label)}</span>`;
  if (o.href !== undefined) return `<a${attrs({ class: cls, href: o.href, ...o.attrs })}>${inner}</a>`;
  return `<button${attrs({ class: cls, type: "submit", name: o.name, value: o.value, disabled: o.disabled, ...o.attrs })}>${inner}</button>`;
}

export const badge = (label: string, tone: Tone = "neutral"): Html => `<span class="badge badge--${tone}">${esc(label)}</span>`;

export const chips = (labels: readonly string[]): Html => (labels.length ? `<ul class="chips">${labels.map((l) => `<li class="chip">${esc(l)}</li>`).join("")}</ul>` : "");

/** A score out of ten as a site prints it: the number in a box, the word for it, how many reviews it is the mean of. */
export function score(o: { value: number; word?: string; count?: number; size?: "sm" | "md" | "lg" }): Html {
  const count = o.count !== undefined ? `<span class="score__count">${o.count.toLocaleString("en-US")} review${o.count === 1 ? "" : "s"}</span>` : "";
  return `<span class="score score--${o.size ?? "md"}"><span class="score__value" aria-label="Rated ${o.value.toFixed(1)} out of 10">${o.value.toFixed(1)}</span>${o.word || count ? `<span class="score__text">${o.word ? `<span class="score__word">${esc(o.word)}</span>` : ""}${count}</span>` : ""}</span>`;
}

/** A star class ("4-star hotel") as stars: decorative, with the words for a screen reader. */
export function stars(n: number, label?: string): Html {
  const whole = Math.max(0, Math.min(5, Math.round(n)));
  return `<span class="stars" role="img" aria-label="${esc(label ?? `${whole} stars`)}">${"★".repeat(whole)}</span>`;
}

export interface Crumb {
  label: string;
  href?: string;
}

export function breadcrumb(items: readonly Crumb[]): Html {
  const li = items.map((c, i) => (c.href && i < items.length - 1 ? `<li><a href="${esc(c.href)}">${esc(c.label)}</a></li>` : `<li aria-current="page">${esc(c.label)}</li>`)).join("");
  return `<nav class="breadcrumb" aria-label="Breadcrumb"><ol>${li}</ol></nav>`;
}

const NOTICE_ICON: Record<string, string> = { info: "info", ok: "check", warn: "alert", error: "alert" };

/** Something the page must tell the reader before they go on: a refusal, a deadline, what just happened. `body` is markup. */
export function notice(o: { tone: "info" | "ok" | "warn" | "error"; title?: string; body: Html; id?: string }): Html {
  return `<div${attrs({ class: `notice notice--${o.tone}`, role: o.tone === "error" ? "alert" : "status", id: o.id })}>${icon(NOTICE_ICON[o.tone] ?? "info")}<div class="notice__body">${o.title ? `<p class="notice__title">${esc(o.title)}</p>` : ""}${o.body}</div></div>`;
}

/** What a list shows when there is nothing in it: what happened, and one thing to do next. `action` is markup (a button). */
export function emptyState(o: { title: string; text: string; action?: Html; icon?: string }): Html {
  return `<div class="empty">${o.icon ? icon(o.icon, "icon empty__icon") : ""}<h2 class="empty__title">${esc(o.title)}</h2><p class="empty__text">${esc(o.text)}</p>${o.action ?? ""}</div>`;
}

/** The head of a section of a page: a small label above, the title, a line under it, and a link to the rest. */
export function sectionHead(o: { eyebrow?: string; title: string; intro?: string; link?: { label: string; href: string }; level?: 1 | 2 | 3 }): Html {
  const h = `h${o.level ?? 2}`;
  return `<div class="section-head"><div class="section-head__copy">${o.eyebrow ? `<p class="eyebrow">${esc(o.eyebrow)}</p>` : ""}<${h} class="section-head__title">${esc(o.title)}</${h}>${o.intro ? `<p class="section-head__intro">${esc(o.intro)}</p>` : ""}</div>${
    o.link ? `<a class="arrow-link" href="${esc(o.link.href)}"><span>${esc(o.link.label)}</span>${icon("arrow-right", "icon icon--sm")}</a>` : ""
  }</div>`;
}

export interface Picture {
  src: string;
  alt: string;
  /** The picture's own size in pixels, when known: the browser reserves the space before it loads. */
  width?: number;
  height?: number;
}

/** A photograph. Lazy unless it is the first thing on the page (`eager`). */
export function picture(p: Picture, o: { cls?: string; eager?: boolean; sizes?: string } = {}): Html {
  return `<img${attrs({ class: o.cls, src: p.src, alt: p.alt, width: p.width, height: p.height, loading: o.eager ? "eager" : "lazy", decoding: "async", fetchpriority: o.eager ? "high" : undefined, sizes: o.sizes })}>`;
}

/** Facts as a definition list: label and value, row by row. `value` is markup when `raw` is set. */
export function definitions(rows: readonly { label: string; value: string; raw?: boolean }[], cls = "definitions"): Html {
  return `<dl class="${esc(cls)}">${rows.map((r) => `<div><dt>${esc(r.label)}</dt><dd>${r.raw ? r.value : esc(r.value)}</dd></div>`).join("")}</dl>`;
}

/** Links that switch between views of one page (upcoming / past): plain links, the current one marked. */
export function tabs(items: readonly { label: string; href: string; current?: boolean; count?: number }[], label: string): Html {
  return `<nav class="tabs" aria-label="${esc(label)}"><ul>${items
    .map((t) => `<li><a${attrs({ class: "tabs__tab", href: t.href, "aria-current": t.current ? "page" : undefined })}>${esc(t.label)}${t.count !== undefined ? `<span class="tabs__count">${t.count}</span>` : ""}</a></li>`)
    .join("")}</ul></nav>`;
}
