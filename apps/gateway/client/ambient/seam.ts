/**
 * THE AMBIENT HERO SEAM (after ora's kalanu-site, src/ambient/ambient-renderer.ts): a decorative scene drawn beside
 * the hero's HTML. It never carries a number or a claim: every figure on the page is HTML, and the canvases are
 * aria-hidden. Two implementations: the live workspaces scene (renderer.ts) and the poster (the null object: the
 * server-drawn picture already on the page IS its rendering). The hero never learns which one it holds.
 */
export type AmbientMode = "live" | "still";
/** Why the poster stays: no 2D canvas in this browser, or a throw while drawing. */
export type AmbientFailure = "unsupported" | "error";

/** An sRGB triplet, 0–255, read from the page's own tokens. */
export type Rgb = readonly [number, number, number];
export interface AmbientPalette {
  readonly dark: boolean;
  readonly page: Rgb;
  readonly panel: Rgb;
  readonly fg: Rgb;
  readonly fg2: Rgb;
  readonly line: Rgb;
}

/** A traveler: an agent harness's drawn mark, in its maker's colour (per theme). */
export interface Traveler {
  readonly name: string;
  readonly color: { readonly light: Rgb; readonly dark: Rgb };
  readonly viewBox: readonly [number, number, number, number];
  readonly paths: readonly { readonly d: string; readonly evenodd: boolean }[];
}

/** A site of the workspace: its brand colour and its small drawing (24 units, filled or stroked). */
export interface SceneSite {
  readonly key: string;
  readonly name: string;
  readonly color: string;
  readonly glyph: { readonly d: string; readonly stroke: boolean };
}

/** A door this deployment serves: its colour and its motion are the scene's; its name is the page's. */
export interface SceneDoor {
  readonly key: "page" | "rest" | "mcp" | "webmcp";
  readonly name: string;
  readonly color: string;
}

/** What the scene draws, built on the server from the same data the hero prints beside it. */
export interface AmbientScene {
  readonly seed: number;
  readonly travelers: readonly Traveler[];
  readonly sites: readonly SceneSite[];
  readonly doors: readonly SceneDoor[];
}

/**
 * Where the renderer draws: the scene's box (its poster inside it, its own column's width in `sizer`), the GPU
 * field's canvas at the bottom, and three 2D canvases over it, one a depth band: the far workspaces (the page's style
 * blurs that canvas most), the middle ones (a little), the one in front (sharp).
 */
export interface AmbientSurface {
  readonly box: HTMLElement;
  readonly sizer: HTMLElement;
  readonly field: HTMLCanvasElement;
  /** The dot field: under the workspaces, over the GPU field. */
  readonly dots: HTMLCanvasElement;
  readonly far: HTMLCanvasElement;
  readonly mid: HTMLCanvasElement;
  readonly front: HTMLCanvasElement;
}

export interface AmbientOptions {
  readonly scene: AmbientScene;
  readonly mode: AmbientMode;
  readonly palette: AmbientPalette;
  /** Whether to try the GPU field under the scene (the caller asked the browser for WebGPU first). */
  readonly gpu: boolean;
  readonly onFirstFrame: () => void;
  readonly onFailure: (reason: AmbientFailure) => void;
  readonly onDegrade: () => void;
  /** The GPU field drew its first frame (true), or is not there (false). */
  readonly onField: (live: boolean) => void;
}

export interface AmbientHandle {
  setRunning(running: boolean): void;
  setPalette(palette: AmbientPalette): void;
  dispose(): void;
}

export interface IAmbientRenderer {
  readonly kind: "workspaces" | "poster";
  mount(surface: AmbientSurface, options: AmbientOptions): AmbientHandle;
}

const NOOP_HANDLE: AmbientHandle = { setRunning: () => {}, setPalette: () => {}, dispose: () => {} };

/** The null renderer: nothing to draw; the server-drawn poster stays. */
export const posterRenderer: IAmbientRenderer = { kind: "poster", mount: () => NOOP_HANDLE };

/** Which renderer a visit gets: a pure rule, so the whole fallback ladder is a unit test. */
export type HeroState = "poster" | "live" | "still";
export function chooseAmbient(env: { canvas2d: boolean; reducedMotion: boolean }): { renderer: "workspaces"; mode: AmbientMode } | { renderer: "poster" } {
  if (!env.canvas2d) return { renderer: "poster" };
  return { renderer: "workspaces", mode: env.reducedMotion ? "still" : "live" };
}
