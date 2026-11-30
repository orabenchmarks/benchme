/**
 * The first screen: what benchme is, in three beats and one sentence, the two ways on, and the command that mints a
 * workspace on this deployment, beside the picture of a run reaching its own workspace. Then, under it, the current
 * benchmark in numbers, every one of them read from its data.
 */
import { DOOR_LABELS, mintsWhat, type ScenarioCard } from "../cards.js";
import { esc, spoken } from "../html.js";
import { mintTerminal } from "../layout.js";
import type { LandingView } from "../page.js";
import { colourJson } from "../json.js";

/** The headline, in beats, a line each: what benchme is muted, whom it is for in full ink. Its text is the sentence it always was. */
export const HEADLINE = ["Predictable,", "seeded web apps", "for benchmarking", "AI agents."] as const;
/** How many of the beats are muted: the rest are the emphasis. */
const MUTED_BEATS = 2;
export const LEDE = "Every run gets its own workspace: a private copy of realistic web apps, built from a seed, so the same seed always starts from the same data.";

/**
 * Above the headline: the current benchmark, as a link to its page, said from its data (its key, its journeys where
 * this deployment knows them, its sites); where there is none, what benchme is, in a mono label.
 */
function announce(c: ScenarioCard | undefined): string {
  if (!c) return `<p class="eyebrow">Benchmark environments for AI agents</p>`;
  const sites = [...c.sites, ...c.missing].filter((s) => s.key !== "mail").length;
  const what = [c.tasks !== null ? `${c.tasks} journeys` : "", sites > 1 ? `${sites} sites` : ""].filter(Boolean).join(" on ");
  return `<p class="announce"><a href="${esc(c.page)}"><span class="announce-tag">Latest</span><span class="announce-text"><code>${esc(c.key)}</code>${what ? ` · ${esc(what)}` : ""}</span><span class="announce-go" aria-hidden="true">→</span></a></p>`;
}

/** The first screen. `figure` is the picture beside the copy. */
export function heroSection(v: LandingView, figure: string): string {
  const h = v.hero;
  const current = v.cards.find((c) => c.current);
  const beats = HEADLINE.map((beat, i) => `<span class="beat${i < MUTED_BEATS ? " mute" : ""}">${esc(beat)}</span>`).join(" ");
  const primary = current ? { href: current.page, label: "See the benchmark" } : { href: "#scenarios", label: "See the scenarios" };
  const example = h
    ? mintTerminal({
        id: "hero-mint",
        anchor: "mint",
        command: h.command,
        what: mintsWhat(h.scenario),
        title: "Mint a workspace",
        answer: { summary: "The answer: your workspace's addresses", html: colourJson(h.answer) },
      })
    : `<p class="next" id="mint">This deployment serves no scenario's sites yet.</p>`;
  return `<section class="hero" aria-labelledby="hero-h"><div class="wrap hero-grid">
<div class="hero-copy">
${announce(current)}
<h1 id="hero-h">${beats}</h1>
<p class="lede">${esc(LEDE)}</p>
<div class="hero-actions"><a class="btn btn-primary" href="${esc(primary.href)}">${primary.label} <span class="arr" aria-hidden="true">→</span></a><a class="btn btn-line" href="#how">How it works</a></div>
<div class="hero-term">${example}</div>
</div>
<div class="hero-figure">${figure}</div>
</div></section>`;
}

/** One number of the current benchmark: what it counts, the number, and a line on what it means. */
export type Counter = { label: string; value: number; note: string };

/**
 * The current benchmark in numbers: its sites (the inbox is no site), its journeys and their focus areas where this
 * deployment carries its list, and the doors its sites are served through here. A number the data does not give is
 * left out, never guessed.
 */
export function countersOf(c: ScenarioCard | undefined): Counter[] {
  if (!c) return [];
  const all = [...c.sites, ...c.missing];
  const sites = all.filter((s) => s.key !== "mail").length;
  const inbox = all.some((s) => s.key === "mail");
  return [
    ...(sites > 0 ? [{ label: "Sites", value: sites, note: inbox ? "in one world, with an inbox for their mail" : "in one world" }] : []),
    ...(c.tasks !== null ? [{ label: "Journeys", value: c.tasks, note: c.checked }] : []),
    ...(c.areas !== null ? [{ label: "Focus areas", value: c.areas, note: "kinds of errand, the same on every site" }] : []),
    { label: "Doors", value: c.doors.length, note: spoken(c.doors.map((d) => DOOR_LABELS[d])) },
  ];
}

/** The numbers under the first screen, in one hairline grid. */
export function countersSection(v: LandingView): string {
  const current = v.cards.find((c) => c.current);
  const counters = countersOf(current);
  if (!current || counters.length === 0) return "";
  const cells = counters.map((n) => `<div class="counter"><dt class="label">${esc(n.label)}</dt><dd class="num">${n.value}</dd><dd class="note">${esc(n.note)}</dd></div>`).join("");
  return `<section class="numbers" aria-labelledby="numbers-h"><div class="wrap">
<p class="label" id="numbers-h"><code>${esc(current.key)}</code> · the current benchmark, in numbers</p>
<dl class="counters" data-count="${counters.length}">${cells}</dl>
</div></section>`;
}

export const HERO_CSS = `
/* the first screen */
.hero{position:relative;padding-block:64px 72px;border-bottom:1px solid var(--line);overflow:hidden}
.hero-grid{display:grid;grid-template-columns:minmax(0,540px) minmax(0,1fr);gap:48px;align-items:center}
@media (max-width:1023px){.hero-grid{grid-template-columns:minmax(0,1fr);gap:40px}.hero{padding-block:48px 56px}}
.hero h1{font-size:clamp(40px,4.9vw,68px);line-height:1.02;letter-spacing:-.045em}
.hero h1 .beat{display:block}
.announce{margin:0 0 26px}
.announce a{display:inline-flex;align-items:center;gap:10px;max-width:100%;padding:4px 12px 4px 4px;border:1px solid var(--line-2);border-radius:999px;background:var(--surface);color:var(--ink-2);text-decoration:none;font:500 13px/1.2 var(--font);transition:border-color .15s,background-color .15s}
.announce a:hover{border-color:var(--ink-4);color:var(--ink)}
.announce-tag{flex:none;font:500 10.5px/1 var(--mono);letter-spacing:.1em;text-transform:uppercase;color:var(--bg);background:var(--ink);border-radius:999px;padding:5px 9px}
.announce-text{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.announce-text code{font-size:12px;color:var(--ink)}
.announce-go{flex:none;color:var(--ink-4);transition:transform .15s}.announce a:hover .announce-go{transform:translateX(2px);color:var(--ink)}
.hero .lede{font-size:clamp(17px,1.3vw,18.5px);line-height:1.6;color:var(--ink-3);margin:26px 0 30px;max-width:31em}
.hero-actions{display:flex;flex-wrap:wrap;gap:10px}
.hero-term{margin-top:36px}
.hero-figure{min-width:0}
@media (max-width:420px){.hero-actions .btn{flex:1 1 auto}}
/* the numbers */
.numbers{padding-block:44px 8px}
.numbers .label code{font-size:12px;text-transform:none;letter-spacing:0;color:var(--ink)}
.counters{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:1px;margin:16px 0 0;background:var(--line);border:1px solid var(--line);border-radius:var(--radius);overflow:hidden}
.counters[data-count="3"]{grid-template-columns:repeat(3,minmax(0,1fr))}.counters[data-count="2"]{grid-template-columns:repeat(2,minmax(0,1fr))}
.counter{background:var(--bg);padding:22px 24px 24px;min-width:0}
.counter dd{margin:0}
.counter .num{font:500 clamp(40px,4.4vw,56px)/1 var(--font);letter-spacing:-.045em;color:var(--ink);font-variant-numeric:tabular-nums;margin-top:18px}
.counter .note{font-size:13.5px;line-height:1.45;color:var(--ink-3);margin-top:10px}
@media (max-width:760px){.counters,.counters[data-count="3"]{grid-template-columns:repeat(2,minmax(0,1fr))}.counters[data-count="3"] .counter:last-child{grid-column:span 2}.counter{padding:18px 16px 20px}}
`;
