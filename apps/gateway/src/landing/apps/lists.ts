/**
 * The lists: an app's tools by page, and by tool. The same model as the graph (model.ts), in words.
 *
 * A tool is written out once in a list, wherever it is first met: its name, what it does, its effect, its hints, the
 * pages it is on, and its input (folded until asked for). Where another page has the same tool, the list by page
 * points at that one entry rather than writing a second.
 */
import { esc } from "../html.js";
import type { CatalogTool } from "../tool-catalogs.js";
import { HINT_WORDS, PAGE_HINT_WORDS, effectClass, effectIcon, effectLook } from "./effects.js";
import { pageAnchor, pagesOf, type AppTools, type ToolPage } from "./model.js";
import { inputFields, schemaText } from "./schema.js";

/** Where a page's or a tool's place is in each list (the views' own addresses, so a place can be linked from another view). */
export type ListLinks = { page(key: string): string; tool(name: string): string };

const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** An effect as a chip: its word, in its colour, and what it means for a reader who hovers. */
export const effectChip = (effect: string): string => {
  const look = effectLook(effect);
  return `<span class="eff ${effectClass(effect)}"${look.says ? ` title="${esc(look.says)}"` : ""}>${effectIcon(effect)}${esc(look.label)}</span>`;
};

/** A tool's input, folded: its fields in plain words, then the schema as the catalog holds it, then what it can refuse with. */
function inputBlock(t: CatalogTool): string {
  const fields = inputFields(t.inputSchema);
  const rows = fields
    .map((f) => `<li><code>${esc(f.name)}</code><span class="ftype">${esc(f.type)}</span>${f.required ? `<span class="freq">required</span>` : `<span class="fopt">optional</span>`}${f.description ? `<p>${esc(f.description)}</p>` : ""}</li>`)
    .join("");
  const errors = t.errors.length ? `<p class="tool-errors"><span class="label">Can refuse with</span> ${t.errors.map((e) => `<code>${esc(e)}</code>`).join(" ")}</p>` : "";
  return `<details class="tool-more"><summary>${fields.length ? `Input: ${count(fields.length, "field")}` : "Input: none"}</summary>
${fields.length ? `<ul class="fields">${rows}</ul>` : `<p class="tool-noinput">It takes no input.</p>`}
<details class="raw"><summary>As JSON Schema</summary><pre><code>${esc(schemaText(t.inputSchema))}</code></pre></details>
${errors}</details>`;
}

/** A tool's first example, folded: a call and what it answered, as the catalog holds them. Nothing for a tool that shows none. */
function exampleBlock(t: CatalogTool): string {
  const example = t.examples?.[0];
  if (!example) return "";
  return `<details class="tool-more tool-example"><summary>Example</summary>
<p class="label">A call</p><pre><code>${esc(JSON.stringify(example.input, null, 2))}</code></pre>
<p class="label">Its answer</p><pre><code>${esc(JSON.stringify(example.output ?? null, null, 2))}</code></pre></details>`;
}

/** What a page tells the browser of a tool, where its toolset states all three hints: beside the hints every tool declares. */
function pageHints(t: CatalogTool): string {
  const says = t.annotations;
  if (!says) return "";
  return `<p class="label">A page says</p><ul class="hints" data-hints="page">${PAGE_HINT_WORDS.map((h) => `<li data-says="${h.key}" data-is="${says[h.key]}">${h.label}<b>${says[h.key] ? "yes" : "no"}</b></li>`).join("")}</ul>`;
}

/** The Schema.org action a tool performs and the type it acts on, where its toolset says. */
const schemaOrgLine = (t: CatalogTool): string =>
  t.schemaOrg ? `<p class="tool-schemaorg"><span class="label">Schema.org</span> ${t.schemaOrg.action ? `<code>${esc(t.schemaOrg.action)}</code> on ` : ""}<code>${esc(t.schemaOrg.object)}</code></p>` : "";

/** One tool, written out: the one place in a list that holds its definition. `level` is its heading's. */
export function toolEntry(t: CatalogTool, m: AppTools, links: ListLinks, level: 3 | 4): string {
  const name = esc(t.name);
  const on = pagesOf(m, t).map((p) => `<li data-on="${esc(p.key)}"><a href="${esc(links.page(p.key))}">${esc(p.label)}</a></li>`).join("");
  const hints = HINT_WORDS.map((h) => `<li data-hint="${h.key}" data-is="${t.hints[h.key]}">${h.label}<b>${t.hints[h.key] ? "yes" : "no"}</b></li>`).join("");
  return `<article class="tool" id="tool-${name}" data-tool="${name}" data-effect="${esc(t.effect)}" aria-labelledby="tool-${name}-h">
<div class="tool-main">
<header class="tool-head"><h${level} id="tool-${name}-h"><code>${name}</code></h${level}><span class="tool-title">${esc(t.title)}</span>${effectChip(t.effect)}${t.requiresAuth ? `<span class="tool-auth" data-auth="required">Needs sign-in</span>` : ""}</header>
<p class="tool-desc">${esc(t.description)}</p>
${schemaOrgLine(t)}${inputBlock(t)}${exampleBlock(t)}
</div>
<div class="tool-meta"><p class="label">On</p><ul class="tool-on">${on}</ul><p class="label">Hints</p><ul class="hints">${hints}</ul>${pageHints(t)}</div>
</article>`;
}

/** A tool that an earlier page of the list already wrote out: its name, and where its one entry is. */
function toolRef(t: CatalogTool, under: ToolPage): string {
  const name = esc(t.name);
  return `<p class="tool-ref" data-tool="${name}"><a href="#tool-${name}"><code>${name}</code></a><span class="tool-title">${esc(t.title)}</span>${effectChip(t.effect)}<span class="ref-where">the same tool as under ${esc(under.label)}</span></p>`;
}

/** The tools by page: each page with the tools on it, every tool written out under the first page that has it. */
export function listByPage(m: AppTools, links: ListLinks): string {
  const home = new Map<CatalogTool, ToolPage>();
  for (const page of m.pages) for (const t of page.tools) if (!home.has(t)) home.set(t, page);
  const every = m.pages.find((p) => p.every);
  const jump = m.pages.map((p) => `<li><a href="#page-${esc(pageAnchor(p.key))}">${esc(p.label)}<b>${p.tools.length}</b></a></li>`).join("");
  const sections = m.pages.map((page) => {
    const anchor = esc(pageAnchor(page.key));
    const says = page.every ? "Every page of the site has these." : every ? `Its own, besides the ${every.tools.length} every page has.` : "";
    const rows = page.tools.map((t) => (home.get(t) === page ? toolEntry(t, m, links, 4) : toolRef(t, home.get(t) as ToolPage))).join("\n");
    return `<section class="tpage" id="page-${anchor}" data-page="${esc(page.key)}" aria-labelledby="page-${anchor}-h">
<header class="tpage-head"><h3 id="page-${anchor}-h">${esc(page.label)}</h3>${page.every ? "" : `<code class="key">${esc(page.key)}</code>`}<span class="tpage-count">${count(page.tools.length, "tool")}</span>${says ? `<span class="tpage-says">${says}</span>` : ""}</header>
<div class="tool-list">
${rows}
</div>
</section>`;
  });
  return `<nav class="page-jump" aria-label="Pages"><ul>${jump}</ul></nav>
${sections.join("\n")}`;
}

/** The tools, each once, in the catalog's order. */
export function listByTool(m: AppTools, links: ListLinks): string {
  return `<div class="tool-list" data-list="tools">
${m.tools.map((t) => toolEntry(t, m, links, 3)).join("\n")}
</div>`;
}
