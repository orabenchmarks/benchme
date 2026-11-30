/**
 * The story stage's small drawings: each in a 24-unit box, stroked in the colour of the text around it (the stage's
 * style sets the stroke). A door's drawing is what tells it from the others at a glance:
 * a browser window, the braces of a JSON API, a plug, and a page with a tool of its own.
 */
import type { Door } from "@benchme/core";

export const GLYPHS = {
  page: `<rect x="2.5" y="4" width="19" height="16" rx="3"/><path d="M2.5 9h19"/><path d="M5.6 6.5h.01M8.1 6.5h.01M10.6 6.5h.01"/>`,
  rest: `<path d="M8.6 4.5c-2 0-3 1-3 3v2.3c0 1.4-.9 2.2-2.4 2.2 1.5 0 2.4.8 2.4 2.2v2.3c0 2 1 3 3 3"/><path d="M15.4 4.5c2 0 3 1 3 3v2.3c0 1.4.9 2.2 2.4 2.2-1.5 0-2.4.8-2.4 2.2v2.3c0 2-1 3-3 3"/>`,
  mcp: `<path d="M9 3.5v4.4M15 3.5v4.4"/><path d="M6.4 7.9h11.2v3.4a5.6 5.6 0 0 1-11.2 0z"/><path d="M12 16.9v3.6"/>`,
  webmcp: `<path d="M13.5 3H6.6A1.6 1.6 0 0 0 5 4.6v14.8A1.6 1.6 0 0 0 6.6 21H11"/><path d="M13.5 3 18 7.5v2.6M13.5 3v4.5H18"/><path d="M8 11h5M8 14.5h3"/><circle cx="17.5" cy="17" r="3.6"/><path d="M17.5 15.4v3.2M15.9 17h3.2"/>`,
  inbox: `<rect x="3" y="5.5" width="18" height="13" rx="2.2"/><path d="m3.6 7.2 8.4 6 8.4-6"/>`,
  lock: `<rect x="5" y="10.5" width="14" height="10" rx="2.2"/><path d="M8.4 10.5V8.2a3.6 3.6 0 0 1 7.2 0v2.3"/>`,
  check: `<circle cx="12" cy="12" r="9"/><path d="m8 12.4 2.7 2.7L16.2 9.6"/>`,
  ledger: `<rect x="4.5" y="3" width="15" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>`,
} as const;

export type GlyphName = keyof typeof GLYPHS;

/** A drawing at (x, y), `size` units square. */
export const glyph = (name: GlyphName, x: number, y: number, size: number, cls = "glyph"): string =>
  `<g class="${cls}" transform="translate(${x} ${y}) scale(${(size / 24).toFixed(4)})">${GLYPHS[name]}</g>`;

/**
 * How the scene names each door: its name, a few words on what goes through it (a long form where there is room,
 * a short one on a phone), and its drawing. The MCP door's words never say "MCP" twice, and the WebMCP door's never
 * say it alone: a deployment with one of them closed shows the other without naming the closed one.
 */
export const DOOR_ART: Readonly<Record<Door, { name: string; sub: string; short: string; glyph: GlyphName }>> = {
  page: { name: "Browser", sub: "the pages a person sees", short: "pages", glyph: "page" },
  rest: { name: "REST API", sub: "JSON over HTTP", short: "JSON", glyph: "rest" },
  mcp: { name: "MCP", sub: "the site's own tools", short: "tools", glyph: "mcp" },
  webmcp: { name: "WebMCP", sub: "tools a page registers", short: "page tools", glyph: "webmcp" },
};
