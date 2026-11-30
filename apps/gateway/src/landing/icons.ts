/**
 * The few glyphs the pages draw, inline and in the colour of the text around them: an arrow on, an arrow out of the
 * site, an arrow down the page. Drawn rather than typed, so they look the same in every typeface and never need a
 * font of their own. For the eye alone: the words beside each say where it leads.
 */
const PATHS = {
  right: "M3 8h9.5M8.5 4l4 4-4 4",
  out: "M5 11l6-6M6.5 5H11v4.5",
  down: "M8 3v9.5M4 8.5l4 4 4-4",
} as const;

export type IconName = keyof typeof PATHS;

export const icon = (name: IconName, cls = "icon"): string =>
  `<svg class="${cls}" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${PATHS[name]}"/></svg>`;
