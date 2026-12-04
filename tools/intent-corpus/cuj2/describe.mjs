/**
 * compose/specs/cuj2-tasks.md: the table of the design (focus area by site),
 * every cell as "what there is of what the design wants", the levels each
 * area's journeys come to, the scale levels are derived on, and how every
 * journey was derived, template by template.
 */
import { LEVEL_BANDS, LEVEL_PROPERTIES } from "./levels.mjs";
import { AREAS, LEVELS, SITES, TOTAL_TARGET, areaTarget, cellOf, siteTarget, targetOf } from "./table.mjs";
import { USER_POLICY } from "./user.mjs";

const of = (actual, target) => `${actual} of ${target}`;

/** How many journeys there are in a cell: of an area on a site, or of an area counted once across sites (`site` null). */
export function countIn(corpus, area, site) {
  return corpus.filter((r) => {
    const cell = cellOf(r.area, r.sites);
    return cell.area === area && cell.site === site;
  }).length;
}

/** The table: one row per focus area, one column per site, each cell actual of target; an area counted once across sites fills only its total. */
export function countsTable(corpus) {
  const head = `| | ${SITES.map((s) => s.id).join(" | ")} | total |\n| --- | ${SITES.map(() => "---").join(" | ")} | --- |`;
  const rows = AREAS.map((a) => {
    const across = a.across !== undefined;
    const cells = SITES.map((s) => (across ? "" : of(countIn(corpus, a.key, s.id), targetOf(a.key, s.id))));
    const total = across ? countIn(corpus, a.key, null) : SITES.reduce((n, s) => n + countIn(corpus, a.key, s.id), 0);
    return `| ${a.key}${across ? " (across sites)" : ""} | ${cells.join(" | ")} | ${of(total, areaTarget(a.key))} |`;
  });
  const perSite = SITES.map((s) => of(corpus.filter((r) => cellOf(r.area, r.sites).site === s.id).length, siteTarget(s.id)));
  return `${head}\n${rows.join("\n")}\n| **total** | ${perSite.join(" | ")} | **${of(corpus.length, TOTAL_TARGET)}** |`;
}

function levelsTable(corpus) {
  const rows = AREAS.map((a) => `| ${a.key} | ${LEVELS.map((l) => (a.levels.includes(l) ? String(corpus.filter((r) => r.area === a.key && r.level === l).length) : "—")).join(" | ")} |`);
  return `| | ${LEVELS.join(" | ")} |\n| --- | ${LEVELS.map(() => "---").join(" | ")} |\n${rows.join("\n")}\n| **total** | ${LEVELS.map((l) => corpus.filter((r) => r.level === l).length).join(" | ")} |`;
}

/** The user cards there are: per focus area that has a policy for them, its journeys of several prompts and how many carry one, their gates, and the policy in a sentence. */
function cardsTable(corpus) {
  const rows = Object.entries(USER_POLICY).map(([area, policy]) => {
    const conversations = corpus.filter((r) => r.area === area && r.steps.length > 0);
    const carded = conversations.filter((r) => r.userCard);
    return `| ${area} | ${of(carded.length, conversations.length)} | ${carded.filter((r) => r.userCard.steps.some((s) => s.gate)).length} | ${policy.says} |`;
  });
  return `| area | journeys of several prompts with a card | with a gate | the person |\n| --- | --- | --- | --- |\n${rows.join("\n")}`;
}

export function describe(out, { seed, scale, modules }) {
  const { corpus } = out;
  const steps = corpus.filter((r) => r.steps.length > 0).length;
  const carded = corpus.filter((r) => r.userCard).length;
  const sections = out.sections.map((t) => `### ${t.module}: ${t.key} (${t.area}; ${t.sites.join(", ")}) — ${t.notes.length} ${t.notes.length === 1 ? "journey" : "journeys"}\n\n${t.about}\n\n${t.notes.join("\n")}\n`);
  return `# cuj-v2 corpus

${corpus.length} of the ${TOTAL_TARGET} journeys the design wants, against a fresh \`cuj-v2\` workspace (\`node tools/intent-corpus.mjs --seed ${seed}${scale === 1 ? "" : ` --scale ${scale}`}\`); ${steps} of them have follow-up steps. ${modules.length === 0 ? "No site's template module is listed yet (`tools/intent-corpus/cuj2/sites/index.mjs`), so the corpus is empty and every cell below is still to be written." : `Template modules: ${modules.map((m) => m.id).join(", ")}.`} Every value comes from \`@benchme/scenarios\`' rows and each site's rules, never typed by hand; every level is derived from countable properties; every expected call is a call of a reference solution that \`node tools/intent-integrity.mjs --scenario cuj-v2\` runs against live sites. The design is \`docs/scenarios/cuj-v2-design.md\`, the contract \`docs/scenarios/cuj-v2-build.md\`, and what a site's template module exports \`tools/intent-corpus/cuj2/README.md\`.

## Focus area by site

Each cell: the journeys there are, of the journeys the design wants (design, section 5). A plan spans sites and is counted once.

${countsTable(corpus)}

## Levels

${levelsTable(corpus)}

A level is never written on a journey. Each property below adds points, and the total is the level: ${LEVEL_BANDS.map((b) => `${b.level} ${b.from === b.to ? b.from : Number.isFinite(b.to) ? `${b.from} to ${b.to}` : `${b.from} or more`}`).join(", ")}.

| property | counted as | points |
| --- | --- | --- |
${LEVEL_PROPERTIES.map((p) => `| \`${p.key}\` | ${p.says} | ${p.scale} |`).join("\n")}

\`sites\`, \`steps\`, \`reads\`, \`writes\` and \`recovered\` are counted off the reference solution; the others a template declares and the builder holds to its prompts. An area's journeys come only to the levels its row has a number for.

## User cards

${carded} of the ${corpus.length} journeys ${carded === 1 ? "carries" : "carry"} a user card (\`userCard\`, beside \`context\`): what the person knows, what they would decide if asked, and what they do not know, for whoever plays the person between two prompts. Every sentence the person can say there is on the card, and a card holds nothing its journey's key holds. The shape is \`compose/specs/schema/user-card.v1.json\`; how a card is used, and the rules each is held to, \`docs/scenarios/simulated-user.md\`. Every journey of several prompts carries one, under its focus area's policy (\`tools/intent-corpus/cuj2/user.mjs\`), and a journey of one prompt none; a journey's own card is counted on its line under Templates. Every later step of every journey carries its \`fact\`: the words of its prompt that nothing before it holds.

${cardsTable(corpus)}

## Templates

${sections.length ? sections.join("\n") : "None yet.\n"}`;
}
