/**
 * The front page's client: it plays the hero's scene over its poster. Everything it touches is already on the page,
 * finished, so a browser without it loses nothing but motion.
 *
 * The hero scene: the workspaces renderer where the browser hands out a 2D canvas (the GPU field under it where it
 * hands out WebGPU too), one still frame under reduced motion, and the poster otherwise. It runs only while the hero
 * is on screen and the tab is shown.
 *
 * The story of a run, further down, where the page has one (story/mount.ts): its scroll plays the stage's scenes.
 */
import { readPalette } from "./ambient/palette";
import { workspacesRenderer } from "./ambient/renderer";
import { chooseAmbient, type AmbientScene } from "./ambient/seam";
import { mountStory } from "./story/mount";

function hasCanvas2d(): boolean {
  try {
    return document.createElement("canvas").getContext("2d") !== null;
  } catch {
    return false;
  }
}

function mountHero(): void {
  const root = document.querySelector<HTMLElement>("[data-hero-scene]");
  const data = document.getElementById("hero-scene-data")?.textContent;
  const sizer = root?.closest<HTMLElement>(".hs-box");
  const field = root?.querySelector<HTMLCanvasElement>("canvas[data-field]");
  const dots = root?.querySelector<HTMLCanvasElement>("canvas[data-dots]");
  const far = root?.querySelector<HTMLCanvasElement>("canvas[data-far]");
  const mid = root?.querySelector<HTMLCanvasElement>("canvas[data-mid]");
  const front = root?.querySelector<HTMLCanvasElement>("canvas[data-front]");
  if (!root || !sizer || !data || !field || !dots || !far || !mid || !front) return;
  const scene = JSON.parse(data) as AmbientScene;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const choice = chooseAmbient({ canvas2d: hasCanvas2d(), reducedMotion: reduced.matches });
  if (choice.renderer === "poster") {
    root.dataset.heroState = "poster";
    return;
  }
  const gpu = "gpu" in navigator && Boolean((navigator as Navigator & { gpu?: unknown }).gpu);
  const handle = workspacesRenderer.mount(
    { box: root, sizer, field, dots, far, mid, front },
    {
      scene,
      mode: choice.mode,
      palette: readPalette(document.documentElement),
      gpu,
      onFirstFrame: () => {
        root.dataset.heroState = choice.mode;
      },
      onFailure: () => {
        root.dataset.heroState = "poster";
      },
      onDegrade: () => {
        root.dataset.heroState = "still";
      },
      onField: (live) => {
        root.dataset.heroField = live ? "gpu" : "wash";
      },
    },
  );
  let inView = true;
  let shown = !document.hidden;
  const sync = () => handle.setRunning(inView && shown);
  new IntersectionObserver((entries) => {
    inView = entries.some((e) => e.isIntersecting);
    sync();
  }).observe(root);
  document.addEventListener("visibilitychange", () => {
    shown = !document.hidden;
    sync();
  });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => handle.setPalette(readPalette(document.documentElement)));
}

mountHero();
mountStory();
