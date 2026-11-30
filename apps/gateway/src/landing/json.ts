import { esc } from "./html.js";

/** The JSON of an answer, coloured as a terminal would: keys, strings, numbers, and dimmed where it is elided ("…", "… 8 more"). Escaped first. */
export function colourJson(json: string): string {
  return esc(json).replace(/(&quot;(?:[^&]|&(?!quot;))*?&quot;)(\s*:)?|(-?\d+(?:\.\d+)?)|(…(?: \d+ more)?)/g, (_m, str: string | undefined, colon: string | undefined, num: string | undefined, more: string | undefined) => {
    if (str) return colon ? `<span class="k">${str}</span>${colon}` : `<span class="s">${str}</span>`;
    if (num) return `<span class="n">${num}</span>`;
    return `<span class="d">${more}</span>`;
  });
}
