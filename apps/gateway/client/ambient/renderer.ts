import { drawDots } from "./dots";
import { SceneDrawer, inkOf, type Ink } from "./draw";
import type { FieldFrame, GpuField } from "./field-gpu";
import { FrameLoop, Governor, browserClock } from "./frame-loop";
import { WS_H, WS_W, layoutOf, type DepthBand, type SceneLayout } from "./layout";
import { hexRgb } from "./palette";
import { effectAt, runsAt, verdictStart } from "./schedule";
import type { AmbientFailure, AmbientHandle, AmbientOptions, AmbientPalette, AmbientSurface, IAmbientRenderer } from "./seam";
import { spriteOf, type Sprite } from "./sprites";
import { GOVERNED_DPR, MAX_DPR, STILL_T } from "./tuning";

/**
 * THE WORKSPACES SCENE, mounted (after kalanu-site's globe renderer): workspaces as lit clusters of their sites,
 * agents flying in to their doors, the GPU field under them where the browser has WebGPU. The frame is a pure
 * function of the time, so a reduced-motion still is the frame at STILL_T (drawn once, no loop at all), the live loop
 * starts there (the still never pops into motion), and a paused loop resumes exactly where it stopped. The device
 * ratio is capped; a device that keeps missing the frame budget drops to a lower ratio, then stops on its last frame.
 * Any throw tears it down and hands the hero back to its poster.
 */
export const RENDERER_LABEL = "workspaces-renderer";

const NOOP: AmbientHandle = { setRunning: () => {}, setPalette: () => {}, dispose: () => {} };
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export function mountWorkspaces(surface: AmbientSurface, options: AmbientOptions): AmbientHandle {
  const bands: { band: DepthBand; canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D | null }[] = (["far", "mid", "front"] as const).map((band) => ({ band, canvas: surface[band], ctx: surface[band].getContext("2d") }));
  const dots = surface.dots.getContext("2d");
  if (bands.some((b) => !b.ctx) || !dots) {
    queueMicrotask(() => options.onFailure("unsupported"));
    return NOOP;
  }
  const { scene } = options;
  const drawer = new SceneDrawer(scene);
  let palette: AmbientPalette = options.palette;
  let ink: Ink = inkOf(scene, palette);
  let layout: SceneLayout | null = null;
  let dpr = 1;
  let dprCap = MAX_DPR;
  let sprites: Sprite[] = [];
  let t = STILL_T;
  let mode = options.mode;
  let wanted = mode === "live";
  let disposed = false;
  let failed = false;
  let field: GpuField | null = null;
  const governor = new Governor();

  function buildSprites() {
    if (!layout) return;
    sprites = scene.travelers.map((tr) => spriteOf(tr, palette, layout?.chip ?? 24, dpr));
  }

  /** The scene runs to the window's right edge where its figure sits in a column: the box reaches past the column by that much. */
  function bleed(): void {
    const room = document.documentElement.clientWidth - surface.sizer.getBoundingClientRect().right;
    surface.sizer.style.setProperty("--hs-bleed", `${Math.max(0, Math.floor(room))}px`);
  }

  function measure(): boolean {
    bleed();
    const rect = surface.front.getBoundingClientRect();
    const column = surface.sizer.getBoundingClientRect();
    // Where the scene runs past its column on the left too (the figure is the page's full width), it has no column to
    // keep its front workspace in: the whole scene is its room.
    const inner = rect.left < column.left - 1 ? rect.width : column.width;
    const next = layoutOf({ width: rect.width, height: rect.height, inner });
    const ratio = Math.min(window.devicePixelRatio || 1, dprCap);
    if (layout && layout.w === next.w && layout.h === next.h && layout.inner === next.inner && ratio === dpr) return false;
    const chipChanged = !layout || layout.chip !== next.chip || ratio !== dpr;
    layout = next;
    dpr = ratio;
    for (const c of [...bands.map((b) => b.canvas), surface.dots]) {
      c.width = Math.round(next.w * dpr);
      c.height = Math.round(next.h * dpr);
    }
    if (chipChanged) buildSprites();
    return true;
  }

  function fieldFrame(l: SceneLayout): FieldFrame {
    const counts = { travelers: scene.travelers.length, doors: scene.doors.length, tiles: scene.sites.length, workspaces: l.workspaces.length };
    const doors = scene.doors.map((d) => hexRgb(d.color));
    const ws: [number, number, number, number][] = [];
    const act: [number, number, number, number][] = [];
    const verdict: number[] = [];
    l.workspaces.slice(0, 5).forEach((w, i) => {
      ws.push([w.cx / l.w, w.cy / l.h, (WS_W * w.scale) / l.w, ((WS_H * w.scale) / l.h) * w.depth]);
      const { current, leaving } = runsAt(t, i, scene.seed, counts);
      const u = current ? t - current.t0 : -1;
      const e = current ? effectAt(u) : null;
      if (current && e) {
        const c = doors[current.doors[e.i] ?? 0] ?? [255, 255, 255];
        act.push([c[0] / 255, c[1] / 255, c[2] / 255, Math.sin(Math.PI * clamp01(e.p)) * w.depth]);
      } else act.push([0, 0, 0, 0]);
      const last = leaving ?? current;
      const v = last ? t - last.t0 - verdictStart() : -1;
      verdict.push(v > 0 ? Math.exp(-v / 1.2) * clamp01(v / 0.2) * w.depth : 0);
    });
    while (ws.length < 5) {
      ws.push([0, 0, 0, 0]);
      act.push([0, 0, 0, 0]);
      verdict.push(0);
    }
    return { time: t * 0.035, ws, act, verdict };
  }

  function drawFrame(): number {
    const started = performance.now();
    if (!layout || !dots) return 0;
    drawer.lights = [];
    for (const b of bands) {
      const c = b.ctx as CanvasRenderingContext2D;
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, b.canvas.width, b.canvas.height);
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawer.draw(c, t, layout, ink, sprites, b.band);
    }
    dots.setTransform(1, 0, 0, 1, 0, 0);
    dots.clearRect(0, 0, surface.dots.width, surface.dots.height);
    dots.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawDots(dots, layout.w, layout.h, t, drawer.lights, palette);
    field?.draw(fieldFrame(layout));
    return performance.now() - started;
  }

  function fail(reason: AmbientFailure, cause?: unknown) {
    if (disposed || failed) return;
    failed = true;
    console.warn(`${RENDERER_LABEL}: fell back to the poster:`, reason, cause);
    teardown();
    options.onFailure(reason);
  }

  function safeDraw(): number {
    try {
      return drawFrame();
    } catch (err) {
      fail("error", err);
      return 0;
    }
  }

  const loop = new FrameLoop(browserClock, (step, interval) => {
    t += step;
    const ms = safeDraw();
    if (failed) return;
    const govern = governor.add(ms, interval);
    if (govern === "lower") {
      dprCap = GOVERNED_DPR;
      if (measure()) safeDraw();
    } else if (govern === "stop") {
      mode = "still";
      sync();
      options.onDegrade();
    }
  });

  function sync() {
    if (wanted && mode === "live" && !disposed && !failed) loop.start();
    else loop.stop();
  }

  const resize = new ResizeObserver(() => {
    if (!disposed && !failed && measure()) safeDraw();
  });
  resize.observe(surface.sizer);
  resize.observe(document.documentElement);

  function teardown() {
    loop.stop();
    resize.disconnect();
    field?.dispose();
    field = null;
  }

  const fieldInputs = () => ({
    ink: palette.fg,
    light: (palette.dark ? [255, 196, 140] : [255, 255, 255]) as [number, number, number],
    ok: (palette.dark ? [74, 222, 128] : [34, 197, 94]) as [number, number, number],
    dark: palette.dark,
    seed: (scene.seed % 97) / 97,
  });

  try {
    measure();
    drawFrame();
  } catch (err) {
    fail("error", err);
    return NOOP;
  }
  options.onFirstFrame();
  sync();

  if (options.gpu) {
    import("./field-gpu")
      .then((m) => m.startField(surface.field, fieldInputs(), () => {
        field?.dispose();
        field = null;
        options.onField(false);
      }))
      .then((f) => {
        if (disposed || failed) return f.dispose();
        field = f;
        safeDraw();
        options.onField(true);
      })
      .catch((err: unknown) => {
        console.info(`${RENDERER_LABEL}: no GPU field (${String(err).slice(0, 120)}); the page's wash stays`);
        options.onField(false);
      });
  } else options.onField(false);

  return {
    setRunning(next) {
      if (mode !== "live") return;
      wanted = next;
      sync();
    },
    setPalette(next) {
      if (disposed || failed) return;
      palette = next;
      ink = inkOf(scene, palette);
      buildSprites();
      field?.setInputs(fieldInputs());
      if (!loop.running) safeDraw();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      teardown();
    },
  };
}

export const workspacesRenderer: IAmbientRenderer = { kind: "workspaces", mount: mountWorkspaces };
