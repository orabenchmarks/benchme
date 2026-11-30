import { esc } from "@benchme/site-kit";
import { drawArt } from "./poster-art.js";
import { lettering } from "./poster-lettering.js";
import { type Plan, plan } from "./poster-plan.js";
import { luminance, mix } from "./poster-rng.js";

/**
 * Orrowen's posters: drawn art (an SVG with no text in it) under real HTML lettering. Each event gets its own design,
 * decided by poster-plan from its kind, genre, id and title: one of the art layouts (poster-layouts-*), one of the
 * palettes (poster-palettes), one of the type treatments (poster-type, styled in public/css/posters.css), and a motif
 * its title names (poster-motifs-*). The same event always gets the same poster; posterArtSvg and poster agree because
 * both start from the same plan.
 */

export interface PosterSubject {
  id: string;
  kind: string /* "film" | "concert" | "theatre" | "comedy" | "family" */;
  genre: string;
  title: string;
  tagline?: string;
  people?: readonly { role: string; name: string }[];
}

export type ArtShape = "poster" | "backdrop";

/**
 * The drawn art as an SVG document (served as image/svg+xml, shown with <img>). "poster" is 400×600 and leaves its
 * lettering zones calm; "backdrop" is 1600×900, the same idea and palette composed wide, its subject in the right
 * two-thirds and the left third dark for the page's text.
 */
export function posterArtSvg(p: { kind: string; genre: string; id: string; title: string }, shape: ArtShape): string {
  return drawArt(plan(p), shape === "backdrop");
}

/** The custom properties a poster's lettering is inked with. */
function inkStyle(pl: Plan): string {
  const { inks, palette: p } = pl;
  const vars: [string, string][] = [
    ["ink", inks.ink],
    ["ink2", inks.ink2],
    ["accent", inks.accent],
    ["ground", inks.ground],
    ["top", inks.top],
    ["bot", inks.bottom],
  ];
  if (pl.type.id === "t8") vars.push(["shadow", inks.lightInk ? mix(p.accent, p.deep, 0.25) : mix(p.accent, p.bg, 0.15)]);
  if (pl.type.id === "t9") {
    vars[0] = ["ink", luminance(p.hi) > 0.45 ? p.hi : p.inkLight];
    vars.push(["stroke", mix(p.deep, "#000000", 0.25)]);
  }
  return vars.map(([k, v]) => `--poster-${k}:${v}`).join(";");
}

/**
 * The whole poster as HTML: a 2:3 box holding the art and the lettering over it. `src` is the URL of this subject's
 * posterArtSvg(…, "poster"). The box is role="img" named "Poster: <title>"; the lettering is aria-hidden.
 */
export function poster(e: PosterSubject, o: { src: string; eager?: boolean; cls?: string }): string {
  const pl = plan(e);
  const l = lettering(e);
  const title = `<span class="poster__title poster__title--s${pl.title.cls}"><span>${esc(pl.head)}</span></span>`;
  const sub = pl.sub && pl.subFit ? `<span class="poster__sub poster__sub--s${pl.subFit.cls}"><span>${esc(pl.sub)}</span></span>` : "";
  const { head, foot } = pl.type.compose(l, title, sub);
  const headHtml = `<span class="poster__head">${head.join("")}</span>`;
  const footHtml = foot.length ? `<span class="poster__foot">${foot.join("")}</span>` : `<span class="poster__foot"></span>`;
  const groups = pl.at === "top" ? headHtml + footHtml : footHtml + headHtml;
  const cls = ["poster", `poster--${pl.type.id}`, `poster--${pl.at}`, `poster--${pl.inks.lightInk ? "dark" : "light"}`, `poster--l-${pl.layout.id}`, `poster--p-${pl.palette.id}`, o.cls ?? ""].filter(Boolean).join(" ");
  const img = `<img class="poster__art" src="${esc(o.src)}" alt="" loading="${o.eager ? "eager" : "lazy"}" decoding="async" width="400" height="600">`;
  return `<span class="${esc(cls)}" role="img" aria-label="${esc(`Poster: ${e.title}`)}" style="${esc(inkStyle(pl))}">${img}<span class="poster__type" aria-hidden="true">${groups}</span></span>`;
}
