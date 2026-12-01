/**
 * The scenarios: the current benchmark and the two before it as cards of one size in a row, each a caption and two
 * plain sentences from its docs, a few facts and one link to its own page; the earlier ones after them in a quieter
 * row, each by its key, title and caption.
 */
import { cardFacts, type ScenarioCard } from "../cards.js";
import { esc, spoken } from "../html.js";
import type { LandingView } from "../page.js";

/** How many cards the first row holds: the current benchmark and the two before it. */
export const FEATURED_CARDS = 3;

/** Where this deployment cannot run a scenario whole, said in a line; nothing where it can. */
const noteOf = (c: ScenarioCard): string =>
  !c.mint ? "This deployment cannot run it: it does not serve the sites it needs." : c.missing.length ? `Not on this deployment: ${spoken(c.missing.map((s) => s.name))}.` : "";

/** A card's plain facts (cardFacts: how many sites, how many tasks, how its outcome is known), and a quiet line where this deployment cannot run it whole. */
function cardFactsBlock(c: ScenarioCard): string {
  const items = cardFacts(c).map((f) =>
    f.kind === "checked" ? `<li class="fact-check" data-fact="checked">${esc(f.text)}</li>` : `<li data-fact="${f.kind}">${f.count === null ? esc(f.text) : `<b>${f.count}</b> ${esc(f.text)}`}</li>`,
  );
  const note = noteOf(c);
  return `<div class="card-facts"><ul class="facts" aria-label="In short">${items.join("")}</ul>${note ? `<p class="card-note">${esc(note)}</p>` : ""}</div>`;
}

/** The way to a scenario's apps on its own page: to their tools too, where any are shown there. Nothing for a scenario that names no apps. */
const appsLink = (c: ScenarioCard): string =>
  c.apps.length === 0 ? "" : `<a class="tasks-link apps-link" href="${esc(c.page)}#apps">${c.toolCount === null ? "Its apps" : "Apps and tools"}<span class="sr">: ${esc(c.title)}</span> <span aria-hidden="true">→</span></a>`;

/**
 * One scenario's card, in plain words: its key, its title, a caption and two sentences (from its `docs`), at most four
 * facts, and at its foot the way to its own page and to its apps there. Its doors, its seed, its command and its files are on that page. Every card has
 * the same five parts in the same order, so a row of cards shares their lines (the cards' subgrid).
 */
export function card(c: ScenarioCard): string {
  const key = esc(c.key);
  const link = c.tasks === null ? "About this scenario" : "See the tasks";
  return `<article class="card${c.current ? " current" : ""}" id="scenario-${key}" data-scenario="${key}" aria-labelledby="title-${key}">
<div class="card-head"><p class="card-kicker"><code class="key">${key}</code>${c.current ? `<span class="current-tag">Current benchmark</span>` : ""}</p><h3 id="title-${key}"><a href="${esc(c.page)}">${esc(c.title)}</a></h3></div>
<p class="caption">${esc(c.caption)}</p>
<p class="summary">${esc(c.summary)}</p>
${cardFactsBlock(c)}
<div class="card-foot"><a class="tasks-link" href="${esc(c.page)}">${link}<span class="sr">: ${esc(c.title)}</span> <span aria-hidden="true">→</span></a>${appsLink(c)}</div>
</article>`;
}

/** An earlier scenario, in the quieter row: its key, its title and its caption, all one link to its own page, and the same quiet line as a card where this deployment cannot run it whole. */
export function earlier(c: ScenarioCard): string {
  const key = esc(c.key);
  const note = noteOf(c);
  return `<article class="earlier-item" id="scenario-${key}" data-scenario="${key}" aria-labelledby="title-${key}"><a href="${esc(c.page)}"><code class="key">${key}</code><span class="earlier-title" id="title-${key}">${esc(c.title)}</span><span class="caption">${esc(c.caption)}</span>${note ? `<span class="card-note">${esc(note)}</span>` : ""}<span class="go" aria-hidden="true">→</span></a></article>`;
}

export function scenariosSection(v: LandingView): string {
  const first = v.cards.slice(0, FEATURED_CARDS);
  const rest = v.cards.slice(FEATURED_CARDS);
  const more = rest.length
    ? `<div class="earlier"><h3 class="label" id="earlier-h">Earlier scenarios</h3><ul class="earlier-list" aria-labelledby="earlier-h">${rest.map((c) => `<li>${earlier(c)}</li>`).join("")}</ul></div>`
    : "";
  return `<section class="block" id="scenarios" aria-labelledby="scenarios-h"><div class="wrap">
<div class="section-head"><p class="eyebrow">Scenarios</p><h2 id="scenarios-h">Pick a scenario.<span class="mute"> Each is a set of sites, their people and their tasks.</span></h2></div>
<div class="cards">
${first.map(card).join("\n")}
</div>
${more}
</div></section>`;
}

export const SCENARIOS_CSS = `
/*
 * scenario cards: in a row every card is as wide and as tall as the others, and its five parts (head, caption, summary,
 * facts, foot) sit on lines the row shares, because each card is a subgrid of the five rows it spans. Each text has the
 * lines it is given and is clamped there by design: the scenarios' docs are held to lengths that fit (docs.test.ts).
 */
.cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}
@media (max-width:1023px){.cards{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width:700px){.cards{grid-template-columns:minmax(0,1fr)}}
.card{display:grid;grid-row:span 5;grid-template-rows:subgrid;row-gap:0;background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);padding:26px 26px 22px;min-width:0;transition:border-color .15s,box-shadow .15s}
.card:hover{border-color:var(--line-2);box-shadow:var(--shadow)}
.card>*{min-width:0;align-self:start}
.card.current{border-color:var(--ink)}
.card-kicker{display:flex;align-items:center;gap:10px;margin:0 0 14px;min-height:22px}
.card-kicker .key{font-size:12px}
.current-tag{display:inline-flex;align-items:center;gap:6px;font:500 10.5px/1 var(--mono);letter-spacing:.12em;text-transform:uppercase;color:var(--bg);background:var(--ink);border-radius:999px;padding:5px 9px}
.card h3{font:500 21px/1.25 var(--font);letter-spacing:-.02em;margin:0}
.card h3 a{color:inherit;text-decoration:none}.card h3 a:hover{text-decoration:underline;text-underline-offset:3px}
.card .caption{margin:8px 0 0;font:15.5px/1.4 var(--font);color:var(--ink)}
.card .summary{margin:12px 0 0;font-size:14.5px;line-height:1.55;color:var(--ink-3)}
.card h3,.card .caption,.card .summary,.facts .fact-check,.card-note{display:-webkit-box;-webkit-box-orient:vertical;overflow:hidden}
.card h3,.card .caption,.facts .fact-check,.card-note{-webkit-line-clamp:2;line-clamp:2}
.card .summary{-webkit-line-clamp:6;line-clamp:6}
.card-facts{margin-top:20px}
.facts{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px 20px;list-style:none;margin:0;padding:0;font-size:13.5px;line-height:1.4;color:var(--ink-3)}
.facts b{font:500 22px/1 var(--font);letter-spacing:-.03em;color:var(--ink);font-variant-numeric:tabular-nums;margin-right:2px}
.facts .fact-check{flex:1 0 100%;color:var(--ink-3)}
.card-note{margin:8px 0 0;font-size:13px;line-height:1.4;color:var(--ink-3)}
.card-foot{align-self:end;display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px 16px;margin-top:20px;padding-top:16px;border-top:1px solid var(--line)}
.card-foot .apps-link{font-weight:450;color:var(--ink-2)}
.tasks-link{display:inline-flex;align-items:baseline;gap:6px;font:500 15px/1.3 var(--font);color:var(--ink);text-decoration:none}
@media (max-width:700px){.card{padding:22px 20px 18px}}
@media (max-width:359px){.card h3{-webkit-line-clamp:3;line-clamp:3}.card .summary{-webkit-line-clamp:8;line-clamp:8}}
/* without subgrid: each part keeps the lines it is given, so the parts still start on shared lines and the foot ends the card */
@supports not (grid-template-rows:subgrid){
.card{display:flex;flex-direction:column;grid-row:auto}
.card h3{min-height:2.5em}.card .caption{min-height:2.8em}.card .summary{min-height:9.3em}
.card-facts{margin-bottom:18px}.card-foot{margin-top:auto}
}
/* the earlier scenarios */
.earlier{margin-top:40px}
.earlier-list{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:1px;list-style:none;padding:0;margin:14px 0 0;background:var(--line);border:1px solid var(--line);border-radius:var(--radius);overflow:hidden}
@media (max-width:1023px){.earlier-list{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width:560px){.earlier-list{grid-template-columns:minmax(0,1fr)}}
.earlier-list>li{background:var(--bg);min-width:0}
.earlier-item,.earlier-item a{height:100%}
.earlier-item a{position:relative;display:flex;flex-direction:column;gap:6px;padding:18px 40px 20px 20px;color:var(--ink);text-decoration:none;transition:background-color .15s}
.earlier-item a:hover{background:var(--surface)}
.earlier-title{font:500 15.5px/1.3 var(--font);letter-spacing:-.01em}
.earlier-item .caption{font-size:13.5px;line-height:1.45;color:var(--ink-3)}
.earlier-item .go{position:absolute;right:18px;top:18px;color:var(--ink-4);transition:transform .15s,color .15s}
.earlier-item a:hover .go{transform:translateX(2px);color:var(--ink)}
`;
