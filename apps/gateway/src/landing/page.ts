import type { Door } from "@benchme/core";
import { agentsRoster } from "./agents.js";
import { DOOR_LABELS, type ScenarioCard } from "./cards.js";
import { bar, shell, type NavView } from "./layout.js";
import type { SitePicture } from "./page-files.js";
import { closingSection } from "./sections/closing.js";
import { doorsSection } from "./sections/doors.js";
import { countersSection, heroSection } from "./sections/hero.js";
import { howSection } from "./sections/how.js";
import { scenariosSection } from "./sections/scenarios.js";
import { sitesSection } from "./sections/sites.js";
import { storySection } from "./stage.js";
import type { SiteTile } from "./sites.js";
import { EXAMPLE_ID, heroStage, type VisualApp } from "./visual.js";

export { colourJson } from "./json.js";
export { waysIn } from "./cards.js";

/** An app of the deployment as the page names it. */
export type AppView = { key: string; name: string; seeded: boolean; mcp: boolean };

/**
 * The first screen's example: a real scenario this deployment mints, the command that mints it, and an excerpt of the
 * answer, its addresses as this deployment gives them. The picture beside it shows the same workspace: its id, its
 * seed, its apps (the first few by name) and the doors its sites are served through.
 */
/** `toolset`: the toolset the example's command names, its sites' own (cards.ts `exampleToolset`); null where they have none. */
export type HeroExample = { scenario: string; seed: number | null; toolset: string | null; id: string; command: string; answer: string; apps: VisualApp[]; doors: Door[] };

export type LandingView = {
  cards: ScenarioCard[];
  /** Every listed app. */
  apps: AppView[];
  /** The deployment's open doors. */
  doors: Door[];
  /** Whether the registry has anything behind an open door to list. */
  registry: boolean;
  /** Where the bar leads besides the page's own sections. */
  nav: NavView;
  publicBaseUrl: string;
  /** Null when this deployment mints no scenario at all. */
  hero: HeroExample | null;
  /** The current benchmark's sites, each with the picture of its front page where one was taken. */
  sites: SiteTile[];
  /** Every picture of a site's page this deployment has (page-files.ts), by site and view. */
  pictures: ReadonlyMap<string, SitePicture>;
  /** The picture the pages door shows: a page of a site beyond its front page. */
  pagePicture: SitePicture | null;
};

/** The picture beside the first screen's copy: the example's workspace, reached through the doors open here. */
function heroFigure(v: LandingView): string {
  const h = v.hero;
  const apps = h?.apps ?? v.apps.filter((a) => a.seeded).map((a) => ({ key: a.key, name: a.name }));
  const doorNames = (h?.doors ?? v.doors).map((d) => DOOR_LABELS[d]);
  return heroStage(apps, doorNames, h ? { id: h.id, seed: h.seed } : { id: EXAMPLE_ID, seed: null });
}

/**
 * How it works: the scroll-told story of one run (stage.ts: a section of its own, with its own style), from the first
 * screen's example; where there is no example to tell it with, the three steps in pictures (sections/how.ts). The bar's
 * and the first screen's "How it works" lead here either way.
 */
function howItWorks(v: LandingView): string {
  const told = storySection(v.hero, v.apps.some((a) => a.key === "verify"));
  return told ? `<div class="how-told" id="how">${told}</div>` : howSection(v);
}

/**
 * The deployment's front page, for people choosing a scenario, and readable whole by an agent or a script with no
 * scripts run: what benchme is and the command that mints a workspace, beside a picture of a run reaching its own
 * workspace; who can be tested; the current benchmark in numbers; how it works; the doors; the sites; the
 * scenarios; the command again. It names no door this deployment keeps closed.
 */
export function landingPage(v: LandingView): string {
  return shell(
    "benchme: predictable, seeded web apps for benchmarking AI agents",
    `<a class="skip" href="#scenarios">Skip to the scenarios</a>
${bar(v.nav, true)}
<main>
${heroSection(v, heroFigure(v))}
${agentsRoster()}
${countersSection(v)}
${howItWorks(v)}
${doorsSection(v)}
${sitesSection(v)}
${scenariosSection(v)}
${closingSection(v)}
</main>`,
  );
}
