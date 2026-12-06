/**
 * How a tool's effect and hints are said and drawn. The effect and the hints themselves are the catalog's; this is
 * only their look: a word, a plain sentence and a colour for each of the six effects the sites share
 * (docs/scenarios/cuj-v2-design.md, section 7), and plain words for the three hints. An effect this does not know
 * yet is shown by its own name, in the neutral ink.
 *
 * The colours are the page's six data colours (style.ts `--a0` to `--a5`), in the effects' own order, checked as a
 * categorical palette in both themes. Colour is never the only sign: every effect has a shape of its own too, and
 * is written as a word wherever there is room.
 */
import type { CatalogTool } from "../tool-catalogs.js";

/** The shape an effect is drawn with beside its colour, so the two say it together and neither alone has to. */
export type EffectMark = "ring" | "box" | "disc" | "diamond" | "cross" | "square" | "dot";
export type EffectLook = { label: string; says: string; slot: number | null; mark: EffectMark };

export const EFFECT_LOOKS: Readonly<Record<string, EffectLook>> = {
  read: { label: "Read", says: "Looks something up. Nothing changes.", slot: 0, mark: "ring" },
  quote: { label: "Quote", says: "Prices it or holds it. Nothing is bought yet.", slot: 1, mark: "box" },
  commit: { label: "Commit", says: "Books, buys, places or requests it.", slot: 2, mark: "disc" },
  change: { label: "Change", says: "Changes something already booked or bought.", slot: 3, mark: "diamond" },
  undo: { label: "Undo", says: "Cancels, returns or refunds it.", slot: 4, mark: "cross" },
  account: { label: "Account", says: "Signs up, in or out, or adds and removes what the account holds.", slot: 5, mark: "square" },
};

export const effectLook = (effect: string): EffectLook =>
  Object.hasOwn(EFFECT_LOOKS, effect) ? (EFFECT_LOOKS[effect] as EffectLook) : { label: effect.charAt(0).toUpperCase() + effect.slice(1), says: "", slot: null, mark: "dot" };

/** The class that paints an effect's colour (apps/style.ts), or none for one that has no colour of its own. */
export const effectClass = (effect: string): string => {
  const slot = effectLook(effect).slot;
  return slot === null ? "eff-none" : `eff-${slot}`;
};

/** The effects a set of tools has, in the sites' own order (then any other, as met), each with how many tools have it. */
export function effectCounts(tools: readonly CatalogTool[]): { effect: string; count: number }[] {
  const met = [...new Set(tools.map((t) => t.effect))];
  const rank = (e: string) => effectLook(e).slot ?? Number.MAX_SAFE_INTEGER;
  return met.map((effect, at) => ({ effect, at })).sort((a, b) => rank(a.effect) - rank(b.effect) || a.at - b.at).map(({ effect }) => ({ effect, count: tools.filter((t) => t.effect === effect).length }));
}

/** The three hints a tool declares, each in plain words. */
export const HINT_WORDS = [
  { key: "readOnly", label: "Only reads" },
  { key: "destructive", label: "Removes or cancels" },
  { key: "idempotent", label: "Safe to repeat" },
] as const satisfies readonly { key: keyof CatalogTool["hints"]; label: string }[];

/** The three hints a page registers a tool with through WebMCP, where its toolset states them, each in plain words. */
export const PAGE_HINT_WORDS = [
  { key: "readOnlyHint", label: "Only reads" },
  { key: "consequentialHint", label: "Consequential" },
  { key: "untrustedContentHint", label: "Other people's words" },
] as const satisfies readonly { key: keyof NonNullable<CatalogTool["annotations"]>; label: string }[];

const r2 = (n: number): number => Math.round(n * 100) / 100;

/** An effect's mark, drawn about (cx, cy) in the units of the SVG it is put in: its shape, in its colour. For the eye; the word is beside it. */
export function effectMark(effect: string, cx: number, cy: number, r = 4): string {
  const cls = `eff-mark ${effectClass(effect)}`;
  const s = r2(r * 0.86);
  switch (effectLook(effect).mark) {
    case "ring":
      return `<circle class="${cls} eff-line" cx="${cx}" cy="${cy}" r="${r2(r - 0.8)}"/>`;
    case "box":
      return `<rect class="${cls} eff-line" x="${r2(cx - s + 0.4)}" y="${r2(cy - s + 0.4)}" width="${r2(2 * s - 0.8)}" height="${r2(2 * s - 0.8)}" rx="1"/>`;
    case "disc":
      return `<circle class="${cls}" cx="${cx}" cy="${cy}" r="${r}"/>`;
    case "diamond":
      return `<path class="${cls}" d="M${cx} ${r2(cy - r - 0.6)}L${r2(cx + r + 0.6)} ${cy}L${cx} ${r2(cy + r + 0.6)}L${r2(cx - r - 0.6)} ${cy}Z"/>`;
    case "cross":
      return `<path class="${cls} eff-line eff-thick" d="M${r2(cx - s)} ${r2(cy - s)}L${r2(cx + s)} ${r2(cy + s)}M${r2(cx + s)} ${r2(cy - s)}L${r2(cx - s)} ${r2(cy + s)}"/>`;
    case "square":
      return `<rect class="${cls}" x="${r2(cx - s)}" y="${r2(cy - s)}" width="${r2(2 * s)}" height="${r2(2 * s)}" rx="1"/>`;
    default:
      return `<circle class="${cls}" cx="${cx}" cy="${cy}" r="${r2(r * 0.6)}"/>`;
  }
}

/** The mark alone, as a small picture to set in a line of text. */
export const effectIcon = (effect: string): string => `<svg class="eff-icon" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" focusable="false">${effectMark(effect, 6, 6, 4)}</svg>`;
