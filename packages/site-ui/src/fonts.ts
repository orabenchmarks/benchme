/**
 * The typefaces bundled with the kit (public/fonts, latin subset, variable weight): every one under the SIL Open Font
 * License 1.1, served by the site itself. A skin names two or three of them; a page declares only the ones its skin
 * uses, so a visitor downloads two files, not fourteen. Nothing is ever fetched from a font service.
 */
export interface FontFace {
  file: string;
  style: "normal" | "italic";
  /** The weights the variable file covers, as @font-face states a range. */
  weight: string;
}

export interface FontFamily {
  family: string;
  /** What stands in while the file loads, and if it never does. */
  fallback: string;
  faces: readonly FontFace[];
}

const sans = "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";
const serif = "ui-serif, Georgia, Cambria, 'Times New Roman', Times, serif";
const mono = "ui-monospace, 'SF Mono', Menlo, Consolas, monospace";
const one = (file: string, weight: string): FontFace[] => [{ file, style: "normal", weight }];

export const FONTS = {
  fraunces: { family: "Fraunces", fallback: serif, faces: [{ file: "fraunces.woff2", style: "normal", weight: "100 900" }, { file: "fraunces-italic.woff2", style: "italic", weight: "100 900" }] },
  "playfair-display": { family: "Playfair Display", fallback: serif, faces: [{ file: "playfair-display.woff2", style: "normal", weight: "400 900" }, { file: "playfair-display-italic.woff2", style: "italic", weight: "400 900" }] },
  newsreader: { family: "Newsreader", fallback: serif, faces: one("newsreader.woff2", "200 800") },
  "source-serif-4": { family: "Source Serif 4", fallback: serif, faces: one("source-serif-4.woff2", "200 900") },
  inter: { family: "Inter", fallback: sans, faces: one("inter.woff2", "100 900") },
  "dm-sans": { family: "DM Sans", fallback: sans, faces: one("dm-sans.woff2", "100 1000") },
  manrope: { family: "Manrope", fallback: sans, faces: one("manrope.woff2", "200 800") },
  outfit: { family: "Outfit", fallback: sans, faces: one("outfit.woff2", "100 900") },
  "space-grotesk": { family: "Space Grotesk", fallback: sans, faces: one("space-grotesk.woff2", "300 700") },
  "bricolage-grotesque": { family: "Bricolage Grotesque", fallback: sans, faces: one("bricolage-grotesque.woff2", "200 800") },
  "plus-jakarta-sans": { family: "Plus Jakarta Sans", fallback: sans, faces: one("plus-jakarta-sans.woff2", "200 800") },
  "jetbrains-mono": { family: "JetBrains Mono", fallback: mono, faces: one("jetbrains-mono.woff2", "100 800") },
} as const satisfies Record<string, FontFamily>;

export type FontId = keyof typeof FONTS;

/** A font stack for `id`: the family, then what stands in for it. */
export const fontStack = (id: FontId): string => `'${FONTS[id].family}', ${FONTS[id].fallback}`;

/** The @font-face rules for the fonts a skin uses, each file named under `fontsHref` (the kit's asset path). */
export function fontFaceCss(ids: readonly FontId[], fontsHref: string): string {
  return [...new Set(ids)]
    .flatMap((id) => FONTS[id].faces.map((f) => `@font-face{font-family:'${FONTS[id].family}';font-style:${f.style};font-weight:${f.weight};font-display:swap;src:url("${fontsHref}/${f.file}") format("woff2")}`))
    .join("");
}

/** The upright files of the fonts a skin uses, to preload: the ones the first paint needs. */
export const preloadFiles = (ids: readonly FontId[]): string[] => [...new Set(ids)].flatMap((id) => (FONTS[id].faces as readonly FontFace[]).filter((f) => f.style === "normal").map((f) => f.file));
