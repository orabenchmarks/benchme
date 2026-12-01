/**
 * The sites: the current benchmark's sites as a grid of pictures of their front pages, each with its name, the kind
 * of business it is, one line of what a person does there and, where this deployment shows its tools, how many it
 * has and the way to them (the scenario's own count of them: apps/views.ts).
 */
import { browserFrame } from "../frame.js";
import { esc } from "../html.js";
import type { LandingView } from "../page.js";
import { EXAMPLE_ID } from "../visual.js";

const NUMBER_WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"];
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function sitesSection(v: LandingView): string {
  if (v.sites.length === 0) return "";
  const current = v.cards.find((c) => c.current);
  const n = v.sites.length;
  const count = NUMBER_WORDS[n] ?? String(n);
  const apps = new Map((current?.apps ?? []).map((a) => [a.key, a]));
  const items = v.sites
    .map((s, i) => {
      const frame = browserFrame({ url: `/w/${EXAMPLE_ID.slice(0, 9)}…/${s.key}/`, picture: s.picture, alt: `${s.name}'s front page`, colour: i, name: s.name });
      const tag = s.vertical ? `<span class="site-tag">${esc(capital(s.vertical))}</span>` : "";
      const app = apps.get(s.key);
      const n = app?.tools?.tools.length;
      const tools = app && n !== undefined ? `<p class="site-tools"><a href="${esc(app.page)}"><b>${n}</b> ${n === 1 ? "tool" : "tools"}<span class="sr"> on ${esc(s.name)}</span> <span aria-hidden="true">→</span></a></p>` : "";
      return `<li class="site" data-site="${esc(s.key)}">${frame}<div class="site-text"><p class="site-name"><span>${esc(s.name)}</span>${tag}</p>${s.line ? `<p class="site-line">${esc(s.line)}</p>` : ""}${tools}</div></li>`;
    })
    .join("\n");
  const link = current ? `<p class="section-more"><a href="${esc(current.page)}">See every journey on them <span aria-hidden="true">→</span></a></p>` : "";
  return `<section class="block" id="sites" aria-labelledby="sites-h"><div class="wrap">
<div class="section-head"><p class="eyebrow">The sites</p><h2 id="sites-h">${count} sites, one world.<span class="mute"> The same cities, calendar and people.</span></h2></div>
<ul class="sites">
${items}
</ul>
${link}
</div></section>`;
}

export const SITES_CSS = `
/* the sites */
.sites{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:28px 20px;list-style:none;margin:0;padding:0}
@media (max-width:1023px){.sites{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width:600px){.sites{grid-template-columns:minmax(0,1fr)}}
.site{min-width:0;display:flex;flex-direction:column}
.site .browser{transition:transform .2s ease,box-shadow .2s ease}
.site:hover .browser{transform:translateY(-2px);box-shadow:var(--shadow-lg)}
.site-text{padding:14px 2px 0;flex:1;display:flex;flex-direction:column}
.site-name{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:0;font:500 17px/1.3 var(--font);letter-spacing:-.015em}
.site-tag{font:500 10.5px/1 var(--mono);letter-spacing:.12em;text-transform:uppercase;color:var(--ink-3);border:1px solid var(--line-2);border-radius:999px;padding:4px 8px;flex:none}
.site-line{margin:6px 0 0;font-size:14.5px;line-height:1.5;color:var(--ink-3)}
.site-tools{margin:auto 0 0;padding-top:12px;font-size:14px}
.site-tools a{color:var(--ink-2);text-decoration:none;border-bottom:1px solid var(--line-2);padding-bottom:1px}.site-tools a:hover{color:var(--ink);border-color:var(--ink)}
.site-tools b{font-weight:600;color:var(--ink);font-variant-numeric:tabular-nums}
.section-more{margin:32px 0 0;font-size:15px}
.section-more a{color:var(--ink);text-decoration:none;border-bottom:1px solid var(--line-2);padding-bottom:2px}.section-more a:hover{border-color:var(--ink)}
`;
