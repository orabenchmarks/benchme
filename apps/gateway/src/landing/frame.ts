/**
 * A browser window around a picture of a site's page: its title bar, the page's address in the workspace, and the
 * picture (page-files.ts) as the page. Where there is no picture, the window holds a quiet drawing of a page in the
 * site's tile colour, so the composition stands either way.
 */
import { esc } from "./html.js";
import type { SitePicture } from "./page-files.js";

export type FrameOptions = {
  /** The address the bar shows: a path in the example workspace. */
  url: string;
  picture: SitePicture | null;
  /** What the picture shows, said for a reader who does not see it. */
  alt: string;
  /** The tile colour (0 to 5) the drawing stands in with when there is no picture, and its name on it. */
  colour: number;
  name: string;
  /** Load the picture with the page rather than when it is scrolled near. */
  eager?: boolean;
};

export function browserFrame(o: FrameOptions): string {
  const view = o.picture
    ? `<img src="${esc(o.picture.src)}" width="${o.picture.width}" height="${o.picture.height}" alt="${esc(o.alt)}"${o.eager ? "" : ` loading="lazy"`} decoding="async">`
    : `<div class="page-sketch c${o.colour % 6}" role="img" aria-label="${esc(o.alt)}"><div class="ps-nav"><b></b><i></i><i></i><i></i></div><div class="ps-hero"><strong>${esc(o.name)}</strong><i></i><i></i><em></em></div><div class="ps-cards"><i></i><i></i><i></i></div></div>`;
  return `<div class="browser"><div class="browser-bar"><span class="dots" aria-hidden="true"><i></i><i></i><i></i></span><span class="url">${esc(o.url)}</span></div><div class="browser-view">${view}</div></div>`;
}

export const FRAME_CSS = `
/* a browser window */
.browser{background:var(--surface);border:1px solid var(--line-2);border-radius:12px;overflow:hidden;box-shadow:var(--shadow);min-width:0}
.browser-bar{display:flex;align-items:center;gap:10px;height:32px;padding:0 12px;border-bottom:1px solid var(--line);background:var(--bg)}
.browser-bar .dots{display:inline-flex;gap:5px;flex:none}.browser-bar .dots i{width:8px;height:8px;border-radius:50%;background:var(--line-2)}
.browser-bar .url{flex:1;min-width:0;font:500 11px/1 var(--mono);color:var(--ink-3);background:var(--surface);border:1px solid var(--line);border-radius:6px;padding:5px 8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.browser-view{position:relative;aspect-ratio:16/10;overflow:hidden;background:var(--bg-2)}
.browser-view img{display:block;width:100%;height:100%;object-fit:cover;object-position:top center}
.page-sketch{position:absolute;inset:0;display:flex;flex-direction:column;background:var(--surface);--c:var(--a0)}
.c0{--c:var(--a0)}.c1{--c:var(--a1)}.c2{--c:var(--a2)}.c3{--c:var(--a3)}.c4{--c:var(--a4)}.c5{--c:var(--a5)}
.ps-nav{display:flex;align-items:center;gap:8%;height:12%;padding:0 6%;border-bottom:1px solid var(--line)}
.ps-nav b{width:7%;height:38%;border-radius:4px;background:var(--c)}
.ps-nav i{width:9%;height:16%;border-radius:3px;background:var(--line-2)}
.ps-hero{display:flex;flex-direction:column;justify-content:center;gap:5%;height:46%;padding:0 6%;background:color-mix(in srgb,var(--c) 12%,var(--surface))}
.ps-hero strong{font:600 clamp(16px,2vw,24px)/1.1 var(--font);letter-spacing:-.03em;color:color-mix(in srgb,var(--c) 70%,var(--ink))}
.ps-hero i{display:block;height:5%;width:46%;border-radius:4px;background:color-mix(in srgb,var(--c) 22%,var(--surface))}
.ps-hero i+i{width:34%}
.ps-hero em{display:block;width:18%;height:11%;border-radius:6px;background:var(--c)}
.ps-cards{flex:1;display:grid;grid-template-columns:repeat(3,1fr);gap:4%;padding:5% 6%}
.ps-cards i{border-radius:8px;background:var(--bg-2)}
`;
