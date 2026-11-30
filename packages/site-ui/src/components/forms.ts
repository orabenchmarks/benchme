import { attrs, cx, esc, type Html } from "../html.js";
import { icon } from "../icons.js";

/**
 * Form controls. Every one is a native control with a visible label, so a form posts with scripts off and reads in
 * a screen reader; the kit's scripts only dress some of them (a date range, a guests popover).
 */

export interface FieldOpts {
  label: string;
  name: string;
  type?: "text" | "email" | "password" | "tel" | "number" | "date" | "search";
  value?: string | number | undefined;
  placeholder?: string;
  hint?: string;
  error?: string | undefined;
  required?: boolean;
  /**
   * Needed only while the choice it sits under is the chosen one (a card typed in under "another card"). Never
   * `required` in the markup: a browser refuses to send a form with an empty required field it hides or the person
   * did not choose. The kit's script (`data-ui="choices"`) makes it required while its choice is chosen, and the
   * server checks it only then.
   */
  requiredWhenChosen?: boolean;
  autocomplete?: string;
  inputmode?: "numeric" | "decimal" | "email" | "tel";
  min?: string | number;
  max?: string | number;
  pattern?: string;
  /** Narrower than a full row: "half", "third". */
  width?: "half" | "third";
  /** Extra attributes on the input. */
  attrs?: Readonly<Record<string, string | boolean>>;
}

const fieldId = (name: string) => `f-${name.replace(/[^a-zA-Z0-9]+/g, "-")}`;

export function field(o: FieldOpts): Html {
  const id = fieldId(o.name);
  const described = o.error ? `${id}-error` : o.hint ? `${id}-hint` : undefined;
  return `<div class="${cx("field", o.width && `field--${o.width}`, o.error && "field--error")}"><label class="field__label" for="${id}">${esc(o.label)}${o.required || o.requiredWhenChosen ? "" : ' <span class="field__optional">optional</span>'}</label>
<input${attrs({ class: "field__input", id, name: o.name, type: o.type ?? "text", value: o.value, placeholder: o.placeholder, required: o.required, "data-required-when-chosen": o.requiredWhenChosen, autocomplete: o.autocomplete, inputmode: o.inputmode, min: o.min, max: o.max, pattern: o.pattern, "aria-describedby": described, "aria-invalid": o.error ? "true" : undefined, ...o.attrs })}>${
    o.error ? `<p class="field__error" id="${id}-error">${esc(o.error)}</p>` : o.hint ? `<p class="field__hint" id="${id}-hint">${esc(o.hint)}</p>` : ""
  }</div>`;
}

export interface Option {
  value: string;
  label: string;
}

export function select(o: { label: string; name: string; options: readonly Option[]; value?: string | undefined; width?: "half" | "third"; hideLabel?: boolean; attrs?: Readonly<Record<string, string | boolean>> }): Html {
  const id = fieldId(o.name);
  return `<div class="${cx("field", o.width && `field--${o.width}`)}"><label class="${cx("field__label", o.hideLabel && "visually-hidden")}" for="${id}">${esc(o.label)}</label>
<select${attrs({ class: "field__input field__select", id, name: o.name, ...o.attrs })}>${o.options.map((opt) => `<option${attrs({ value: opt.value, selected: opt.value === o.value })}>${esc(opt.label)}</option>`).join("")}</select></div>`;
}

/** A checkbox or radio with its label; `detail` and `aside` (a price, a count) sit with it. */
export function check(o: { label: string; name: string; value: string; checked?: boolean; type?: "checkbox" | "radio"; detail?: string; aside?: string; disabled?: boolean }): Html {
  return `<label class="${cx("check", o.disabled && "check--disabled")}"><input${attrs({ type: o.type ?? "checkbox", name: o.name, value: o.value, checked: o.checked, disabled: o.disabled })}><span class="check__body"><span class="check__label">${esc(o.label)}</span>${
    o.detail ? `<span class="check__detail">${esc(o.detail)}</span>` : ""
  }</span>${o.aside ? `<span class="check__aside">${esc(o.aside)}</span>` : ""}</label>`;
}

export interface Choice {
  value: string;
  title: string;
  /** Lines under the title. */
  detail?: readonly string[];
  /** What it costs or saves, at the right. */
  aside?: string;
  badge?: string;
  checked?: boolean;
  disabled?: boolean;
  /** Markup shown under the choice while it is the chosen one (a card form under "a new card"). */
  reveal?: Html;
}

/**
 * One of several, each a card with room to say what it is: a rate plan, a payment method. Radios (or checkboxes with
 * `multiple`), so they post as any others. A choice's `reveal` is shown under it; with scripts on, only while it is
 * chosen, and its fields marked `requiredWhenChosen` are required only then (`data-ui="choices"`).
 */
export function choiceCards(o: { legend: string; name: string; choices: readonly Choice[]; multiple?: boolean; hideLegend?: boolean }): Html {
  const type = o.multiple ? "checkbox" : "radio";
  const cards = o.choices
    .map(
      (c) => `<div class="${cx("choice", c.disabled && "choice--disabled")}"><label class="choice__card"><input${attrs({ type, name: o.name, value: c.value, checked: c.checked, disabled: c.disabled })}>
<span class="choice__body"><span class="choice__title">${esc(c.title)}${c.badge ? ` <span class="badge badge--highlight">${esc(c.badge)}</span>` : ""}</span>${(c.detail ?? []).map((d) => `<span class="choice__detail">${esc(d)}</span>`).join("")}</span>${
        c.aside ? `<span class="choice__aside">${esc(c.aside)}</span>` : ""
      }</label>${c.reveal ? `<div class="choice__reveal">${c.reveal}</div>` : ""}</div>`,
    )
    .join("");
  return `<fieldset class="choices" data-ui="choices"><legend class="${cx("choices__legend", o.hideLegend && "visually-hidden")}">${esc(o.legend)}</legend>${cards}</fieldset>`;
}

/** A group of controls under one heading. `body` is markup. */
export function fieldset(o: { legend: string; body: Html; hint?: string; cls?: string }): Html {
  return `<fieldset class="${cx("fieldset", o.cls)}"><legend class="fieldset__legend">${esc(o.legend)}</legend>${o.hint ? `<p class="fieldset__hint">${esc(o.hint)}</p>` : ""}<div class="fieldset__body">${o.body}</div></fieldset>`;
}

/** A number chosen with − and + (guests, quantity). A plain number input; the kit's script adds the two buttons. */
export function counter(o: { label: string; name: string; value: number; min: number; max: number; hint?: string }): Html {
  const id = fieldId(o.name);
  return `<div class="counter" data-ui="counter"><label class="counter__label" for="${id}">${esc(o.label)}${o.hint ? `<span class="counter__hint">${esc(o.hint)}</span>` : ""}</label>
<span class="counter__control"><input${attrs({ class: "counter__input", id, name: o.name, type: "number", value: o.value, min: o.min, max: o.max, inputmode: "numeric" })}></span></div>`;
}

/**
 * A card's fields, as the payment forms of every site take them. Nothing typed is ever echoed back: a refused card is
 * typed again.
 *
 * Made for the `reveal` of an "another card" choice, so by default no field is `required` in the markup: each is
 * required only while its choice is chosen (`requiredWhenChosen`), and the server reads them only when it was. With
 * `{ required: "always" }`, for a form that is nothing but a card, each is plainly required.
 */
export function cardFields(prefix = "", o: { required?: "always" | "when-chosen" } = {}): Html {
  const n = (name: string) => `${prefix}${name}`;
  const need = o.required === "always" ? { required: true } : { requiredWhenChosen: true };
  return `<div class="card-fields">${field({ label: "Card number", name: n("number"), inputmode: "numeric", autocomplete: "cc-number", placeholder: "1234 5678 9012 3456", ...need })}
${field({ label: "Expiry month", name: n("expMonth"), inputmode: "numeric", autocomplete: "cc-exp-month", placeholder: "MM", width: "third", ...need })}
${field({ label: "Expiry year", name: n("expYear"), inputmode: "numeric", autocomplete: "cc-exp-year", placeholder: "YYYY", width: "third", ...need })}
${field({ label: "Security code", name: n("cvc"), inputmode: "numeric", autocomplete: "cc-csc", placeholder: "CVC", width: "third", ...need })}</div>`;
}

/** The secure-payment line under a pay button. */
export const secureLine = (text: string): Html => `<p class="secure-line">${icon("lock", "icon icon--sm")}<span>${esc(text)}</span></p>`;
