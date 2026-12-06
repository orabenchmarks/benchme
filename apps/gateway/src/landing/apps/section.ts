/**
 * The Apps section of a scenario's page: its apps as cards of one height, each with its name, the kind of business
 * it is, one line on what it is, how many tools it has and how many pages add their own (of its own toolset; and how
 * many toolsets it has, where it has more than that one), and a link to its own view. An app whose tools are not shown says why where there is something to say, and has no link to follow.
 */
import { browserFrame } from "../frame.js";
import { esc } from "../html.js";
import { pictureKey, type SitePicture } from "../page-files.js";
import { EXAMPLE_ID } from "../visual.js";
import { countsOf } from "./model.js";
import { NOTES, NO_CATALOG_WHY, type AppView } from "./views.js";

const plural = (n: number, one: string, many = `${one}s`): string => (n === 1 ? one : many);
const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

function appCard(a: AppView, picture: SitePicture | null, at: number): string {
  const key = esc(a.key);
  const counts = a.tools ? countsOf(a.tools) : null;
  const name = counts ? `<a href="${esc(a.page)}">${esc(a.name)}</a>` : esc(a.name);
  const facts = counts
    ? `<ul class="facts" aria-label="In short"><li data-fact="tools"><b>${counts.tools}</b> ${plural(counts.tools, "tool")}</li><li data-fact="pages"><b>${counts.ownPages}</b> ${plural(counts.ownPages, "page")} with their own</li>${a.toolsets.length > 1 ? `<li data-fact="toolsets"><b>${a.toolsets.length}</b> toolsets</li>` : ""}</ul>`
    : a.note
      ? `<p class="card-note">${esc(a.note)}</p>`
      : "";
  const foot = counts ? `<div class="app-foot"><a class="tasks-link" href="${esc(a.page)}">See its tools<span class="sr">: ${esc(a.name)}</span> <span aria-hidden="true">→</span></a></div>` : "";
  const media = picture ? browserFrame({ url: `/w/${EXAMPLE_ID.slice(0, 9)}…/${a.key}/`, picture, alt: `${a.name}'s front page`, colour: at, name: a.name }) : "";
  return `<li class="app-card${counts ? "" : " quiet"}" id="app-${key}" data-app="${key}">
${media}<div class="app-card-text"><p class="app-kicker"><code class="key">${key}</code>${a.kind ? `<span class="site-tag">${esc(capital(a.kind))}</span>` : ""}</p>
<h3>${name}</h3>
${a.line ? `<p class="app-line">${esc(a.line)}</p>` : ""}
${facts}
${foot}</div>
</li>`;
}

/** What the section says under its title: what the cards are, and once, where some site's tools are not listed, why. */
export function appsLede(apps: readonly AppView[]): string {
  const shown = apps.some((a) => a.tools !== null);
  const unlisted = apps.some((a) => a.note === NOTES.noCatalog);
  const what = shown ? "What a workspace of this scenario holds, and the tools each site gives an agent." : "What a workspace of this scenario holds.";
  return unlisted ? `${what} ${shown ? NO_CATALOG_WHY.some : NO_CATALOG_WHY.all}` : what;
}

/**
 * The section. Nothing for a scenario that names no apps. Where no app's tools are listed for want of a catalog, the
 * section says so once and the cards do not each repeat it.
 */
export function appsSection(apps: readonly AppView[], pictures: ReadonlyMap<string, SitePicture>): string {
  if (apps.length === 0) return "";
  const quietNote = apps.every((a) => a.tools === null) ? NOTES.noCatalog : null;
  const cards = apps.map((a, i) => appCard(a.note === quietNote ? { ...a, note: null } : a, pictures.get(pictureKey(a.key, "home")) ?? null, i)).join("\n");
  return `<section class="block" id="apps" aria-labelledby="apps-h"><div class="wrap">
<h2 id="apps-h">Apps</h2>
<p class="section-lede">${esc(appsLede(apps))}</p>
<ul class="app-cards">
${cards}
</ul>
</div></section>`;
}
