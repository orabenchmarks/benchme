/**
 * The story on the page: the scroll picks the scene, and the scene plays at its own pace. Reaching a scene (or the
 * stage coming into view, for the first) sets the story's target to that scene's end; the story's time runs towards
 * it at the scene's speed, faster when it is more than a scene behind, and back quickly when the reader scrolls up.
 * So a scene is never skipped through faster than it can be read, and never left half-played.
 *
 * Nothing here runs under reduced motion: the section is then the finished stage over its six steps, as the server
 * rendered it. The stage's own loops (the lanes' flow, the caret) stop while it is off screen or the tab is hidden.
 */
import { cancelFrame, frame, frameData, inView, scroll } from "motion";
import { framings, type Camera, type ViewSize } from "./camera";
import { partsOf, type StoryView } from "./parts";
import { render, SCENES, SCENE_SECONDS, Styler } from "./scenes";

/** How fast the story runs back, in scenes a second, when the reader scrolls up. */
const BACK = 2.6;
/** How much faster it runs to catch up when it is more than a scene behind. */
const CATCH_UP = 3;
/** The longest step one frame may take, in seconds: a slow device keeps time; a tab coming back does not leap. */
const MAX_STEP = 0.25;

export function mountStory(): void {
  const section = document.querySelector<HTMLElement>("[data-story]");
  const track = section?.querySelector<HTMLElement>("[data-story-track]");
  const stage = section?.querySelector<HTMLElement>(".sc-stage");
  if (!section || !track || !stage) return;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const views = [...section.querySelectorAll<HTMLElement>(".sc-view")].map(partsOf).filter((v): v is StoryView => v !== null);
  if (!views.length) return;
  const field = stage.querySelector<HTMLElement>(".sc-field");
  const steps = [...section.querySelectorAll<HTMLElement>(".story-step")];
  const list = section.querySelector<HTMLElement>(".story-steps");
  const cap = {
    n: section.querySelector<HTMLElement>(".story-cap-n"),
    t: section.querySelector<HTMLElement>(".story-cap-t"),
    p: section.querySelector<HTMLElement>(".story-cap-p"),
  };
  const phone = matchMedia("(max-width: 719px)");
  const current = (): StoryView => views.find((v) => v.name === (phone.matches ? "tall" : "wide")) ?? (views[0] as StoryView);

  const st = new Styler();
  let view: ViewSize = { w: 1000, h: 560 };
  let frames: Camera[] = [];
  let time = 0;
  let target = 0;
  let scrolled = 0;
  let seen = false;
  let running = false;
  let step = -1;

  const draw = () => {
    const v = current();
    if (!frames.length) return;
    const light = render(v, time, st, { view, frames });
    st.set(field, "--fx", `${Math.round(light.fx)}%`);
    st.set(field, "--fy", `${Math.round(light.fy)}%`);
    st.set(field, "--fk", String(Math.round(light.fk * 100) / 100));
  };

  const measure = () => {
    const v = current();
    const box = v.root.getBoundingClientRect();
    const u = box.width / 1000;
    view = { w: 1000, h: u > 0 ? box.height / u : v.worldH };
    frames = framings(v, view);
    draw();
  };

  const tick = () => {
    const dt = Math.min(MAX_STEP, frameData.delta / 1000);
    if (time < target) {
      const scene = Math.min(SCENES - 1, Math.floor(time));
      const speed = (1 / (SCENE_SECONDS[scene] ?? 3)) * (target - time > 1.05 ? CATCH_UP : 1);
      time = Math.min(target, time + dt * speed);
    } else if (time > target) time = Math.max(target, time - dt * BACK);
    draw();
    if (time === target) stop();
  };
  const start = () => {
    if (running) return;
    running = true;
    frame.update(tick, true);
  };
  function stop(): void {
    if (!running) return;
    running = false;
    cancelFrame(tick);
  }

  const showStep = (k: number) => {
    if (k === step) return;
    step = k;
    steps.forEach((li, i) => {
      li.classList.toggle("is-on", i === k);
      li.classList.toggle("is-done", i < k);
    });
    list?.style.setProperty("--story-p", String(Math.max(0, k) / (SCENES - 1)));
    const li = steps[k];
    if (cap.n) cap.n.textContent = k < 0 ? "" : `${String(k + 1).padStart(2, "0")} / ${String(SCENES).padStart(2, "0")}`;
    if (cap.t) cap.t.textContent = li?.querySelector(".story-t")?.textContent ?? "";
    if (cap.p) cap.p.textContent = li?.querySelector("p")?.textContent ?? "";
  };

  const retarget = () => {
    const scene = Math.min(SCENES - 1, Math.floor(scrolled + 0.001));
    const want = Math.max(seen ? 1 : 0, Math.min(SCENES, scene + 1));
    showStep(seen || scrolled > 0 ? scene : 0);
    if (want === target) return;
    target = want;
    // Far ahead (a page opened part way down, a step's link): start the scene the reader is at. Far back: be there.
    if (target - time > 1.6) time = target - 1;
    else if (time - target > 1.2) time = target;
    start();
  };

  section.classList.add("is-live");
  stage.classList.add("is-live");
  measure();
  showStep(0);
  const top = Number.parseFloat(getComputedStyle(section).getPropertyValue("--story-top")) || 60;
  scroll(
    (progress: number) => {
      scrolled = progress * SCENES;
      retarget();
    },
    { target: track, offset: [`start ${top}px`, "end end"] },
  );
  inView(
    stage,
    () => {
      seen = true;
      stage.classList.remove("is-paused");
      retarget();
      return () => stage.classList.add("is-paused");
    },
    { amount: 0.4 },
  );
  document.addEventListener("visibilitychange", () => stage.classList.toggle("is-paused", document.hidden));
  const resize = new ResizeObserver(() => measure());
  for (const v of views) resize.observe(v.root);
  phone.addEventListener("change", measure);
  section.addEventListener("click", (e) => {
    const link = (e.target as Element | null)?.closest<HTMLAnchorElement>("a[data-goto]");
    const mark = link ? section.querySelector<HTMLElement>(`[data-mark="${link.dataset.goto}"]`) : null;
    if (!mark) return;
    e.preventDefault();
    mark.scrollIntoView({ behavior: "smooth", block: "start" });
  });
}
