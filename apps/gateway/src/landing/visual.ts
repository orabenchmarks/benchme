/**
 * The hero's live figure: workspaces as lit clusters of their sites, each in its own brand colours, and the agents'
 * marks flying in to their doors along arcs (in their makers' colours), acting on the sites, the ledger ticking a row
 * per action and the verdict landing; several agents in several workspaces at once, none reaching into another's.
 *
 * Here, on the server: the poster (the same picture, still, as SVG: what shows with scripts off, under a browser that
 * hands out no canvas, and until the first frame is drawn), the canvases the client draws on, the scene's data, and
 * the client bundle the gateway serves (apps/gateway/client, built by scripts/build-client.mjs). The canvases are
 * decoration: aria-hidden, no number, no claim; the figure says what it shows in words.
 */
import { DOORS, type Door } from "@benchme/core";
import { appInfo, cujV2 } from "@benchme/scenarios";
import { esc } from "./html.js";
import { heroScene, sceneJson, scenePoster } from "./hero-scene.js";

export type VisualApp = { key: string; name: string };

/** The example workspace's id: the shape every id has (`ws_` and twelve hex digits), and none a deployment mints on purpose. */
export const EXAMPLE_ID = "ws_3f9c2a71b0d4";

/** The workspace the figure shows as the reader's: the example's id and seed. */
export type VisualWorkspace = { id: string; seed: number | null };

/** The client bundle as the page names it: its address on this gateway, and its integrity. */
export type ClientBundle = { readonly src: string; readonly integrity: string };

let bundle: ClientBundle | null = null;

/**
 * The bundle this gateway serves, set once as it starts (build-app.ts, from the build's manifest). None: the figure is
 * its poster alone, which is the whole picture still.
 */
export function useClientBundle(next: ClientBundle | null): void {
  bundle = next;
}
export const clientBundle = (): ClientBundle | null => bundle;

/** The page's names of the doors, back to the doors (the figure is given the names). */
const DOOR_OF_NAME: Readonly<Record<string, Door>> = { Pages: "page", REST: "rest", MCP: "mcp", WebMCP: "webmcp" };

/** The figure said in words, naming only the doors it is given. */
export function heroStageLabel(doorNames: readonly string[]): string {
  const ways = doorNames.length ? `, through ${doorNames.length > 1 ? `${doorNames.slice(0, -1).join(", ")} and ${doorNames.at(-1)}` : doorNames[0]}` : "";
  return `Agents arrive at workspaces of their own${ways}. Each acts on its own workspace's sites, every action lands as a row of its ledger, and a verdict lands when the run is checked. No agent reaches into another's workspace.`;
}

/** The current benchmark's sites and inbox, in the order its scenario names them: the workspaces the figure draws. */
export const FIGURE_APPS: readonly VisualApp[] = (cujV2.apps ?? []).map((key) => ({ key, name: appInfo(key).name }));

/**
 * The hero's figure: its poster, its canvases, its data and the bundle that plays it. Its workspaces hold the current
 * benchmark's sites (cuj-v2, FIGURE_APPS), else the example's; its doors are the ones open to the example here, and
 * no other.
 */
export function heroStage(apps: readonly VisualApp[], doorNames: readonly string[], ws: VisualWorkspace): string {
  const doors = DOORS.filter((d) => doorNames.some((name) => DOOR_OF_NAME[name] === d));
  const scene = heroScene(FIGURE_APPS.length ? FIGURE_APPS : apps, doors);
  const script = bundle ? `<script type="module" src="${esc(bundle.src)}" integrity="${esc(bundle.integrity)}"></script>` : "";
  return `<style>${HERO_STAGE_CSS}</style><div class="hs" data-hero-scene data-hero-state="poster" data-workspace="${esc(ws.id)}" role="img" aria-label="${esc(heroStageLabel(doorNames))}">
<div class="hs-wash" aria-hidden="true"></div>
${scenePoster(scene)}
<canvas class="hs-field" data-field aria-hidden="true"></canvas>
<canvas class="hs-front" data-front aria-hidden="true"></canvas>
</div><script type="application/json" id="hero-scene-data">${sceneJson(scene)}</script>${script}`;
}

/** The figure's style: the page's own tokens, nothing of its own but the poster's verdict green. */
export const HERO_STAGE_CSS = `
.hs{position:relative;width:100%;aspect-ratio:640/560;border-radius:20px;overflow:hidden;isolation:isolate;--hs-inbox:color-mix(in srgb,var(--surface) 90%,var(--ink))}
.hs-wash{position:absolute;inset:0;z-index:0;background:
radial-gradient(48% 42% at 47% 56%,color-mix(in srgb,var(--surface) 85%,transparent),transparent 72%),
radial-gradient(30% 26% at 84% 19%,color-mix(in srgb,var(--surface) 70%,transparent),transparent 72%),
radial-gradient(32% 28% at 88% 86%,color-mix(in srgb,var(--surface) 70%,transparent),transparent 72%)}
.hs-wash::after{content:"";position:absolute;inset:0;background:radial-gradient(circle,color-mix(in srgb,var(--ink) 16%,transparent) 1px,transparent 1.3px) 0 0/22px 22px;
-webkit-mask-image:radial-gradient(70% 70% at 60% 50%,#000 20%,transparent 85%);mask-image:radial-gradient(70% 70% at 60% 50%,#000 20%,transparent 85%)}
.hero-poster,.hs-field,.hs-front{position:absolute;inset:0;width:100%;height:100%;display:block}
.hero-poster{z-index:1;transition:opacity .45s ease}
.hs-field{z-index:2;opacity:0;transition:opacity 1s ease}
.hs-front{z-index:3}
.hs[data-hero-field=gpu] .hs-field{opacity:1}
.hs[data-hero-state=live] .hero-poster,.hs[data-hero-state=still] .hero-poster{opacity:0}
.hs-ws{fill:var(--surface);stroke:color-mix(in srgb,var(--ink) 12%,transparent);stroke-width:1}
.hs-label{font:600 9.5px var(--mono);fill:var(--ink-3)}
.hs-ok{fill:#22c55e}
@media (prefers-reduced-motion:reduce){.hero-poster,.hs-field{transition:none}}
`;
