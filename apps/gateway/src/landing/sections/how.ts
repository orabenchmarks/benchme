/**
 * How it works, in three steps, each a small picture and one line: the request that mints a workspace, the
 * workspace itself (its sites and its inbox, its own), and the verdict on what the agent did. The pictures are drawn
 * for the eye (each line says the same in words), from the deployment's own example: its scenario, its seed, its
 * sites.
 */
import { waysIn } from "../cards.js";
import { esc } from "../html.js";
import type { LandingView } from "../page.js";
import { EXAMPLE_ID } from "../visual.js";

const mintArt = (v: LandingView): string => {
  const h = v.hero;
  const body = h
    ? `<span class="k">"scenario"</span>: <span class="s">"${esc(h.scenario)}"</span>${h.seed === null ? "" : `, <span class="k">"seed"</span>: <span class="n">${h.seed}</span>`}`
    : `<span class="k">"scenario"</span>: <span class="s">"…"</span>`;
  return `<div class="chip-term">
<p><span class="f">POST</span> <span class="k">/api/workspaces</span></p>
<p class="indent"><span class="d">{</span> ${body} <span class="d">}</span></p>
<p class="reply"><span class="ok-dot"></span><span class="n">201</span> <span class="d">created</span> <span class="w">${EXAMPLE_ID}</span></p>
</div>`;
};

const workspaceArt = (v: LandingView): string => {
  const sites = v.sites.slice(0, 6);
  const tiles = sites.map((s, i) => `<li><i class="a${i % 6}">${esc(s.name.slice(0, 1))}</i><span>${esc(s.name)}</span></li>`).join("");
  const seed = v.hero?.seed;
  return `<div class="mini-ws">
<div class="mini-ws-head"><span class="mono">${EXAMPLE_ID.slice(0, 9)}…${seed ? ` · seed ${seed}` : ""}</span><span class="pill">yours alone</span></div>
<ul class="mini-sites">${tiles}</ul>
<p class="mini-inbox"><i></i><span>Workspace inbox</span><b>1 new</b></p>
</div>`;
};

/**
 * The verdict the picture shows: one of the current benchmark's own journeys (its public list holds it; a test keeps
 * it there), and what its check reads in the final state, in words its prompt already says.
 */
export const VERDICT_EXAMPLE = {
  task: "cuj2-stays-book-a-named-room-01",
  checks: ["The Cosy Double is booked", "Two nights from 16 June", "Nothing else changed"],
} as const;

const verdictArt = (verifier: boolean): string => `<div class="verdict">
<div class="verdict-head"><span class="mono">${VERDICT_EXAMPLE.task}</span><span class="pass">Pass</span></div>
<ul>${VERDICT_EXAMPLE.checks.map((c) => `<li>${c}</li>`).join("")}</ul>
<p class="verdict-foot mono">${verifier ? "the verifier's signed receipt" : "final state and answer"}</p>
</div>`;

export function howSection(v: LandingView): string {
  const verifier = v.apps.some((a) => a.key === "verify");
  const steps = [
    { n: "01", title: "Mint a workspace", line: "One request with a scenario and a seed: the same seed gives the same rows, every time.", art: mintArt(v) },
    { n: "02", title: "Let the agent work", line: `It uses the sites through ${waysIn(v.doors)}. What it changes stays in its workspace.`, art: workspaceArt(v) },
    {
      n: "03",
      title: "Read the verdict",
      line: verifier ? "The verifier reads the final state and the change ledger, and signs a verdict." : "Each outcome is checked by what the sites hold afterwards, or the answer against its key.",
      art: verdictArt(verifier),
    },
  ];
  const items = steps.map((s) => `<li class="step"><div class="art" aria-hidden="true">${s.art}</div><div class="step-text"><span class="step-n">${s.n}</span><h3>${esc(s.title)}</h3><p>${esc(s.line)}</p></div></li>`).join("\n");
  return `<section class="block" id="how" aria-labelledby="how-h"><div class="wrap">
<div class="section-head"><p class="eyebrow">How it works</p><h2 id="how-h">Mint, run, verify.<span class="mute"> One workspace per run.</span></h2></div>
<ol class="steps">
${items}
</ol>
</div></section>`;
}

export const HOW_CSS = `
/* sections */
.section-head{max-width:900px;margin-bottom:44px}
.section-head h2 .mute{display:inline}
/* how it works */
.steps{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1px;list-style:none;margin:0;padding:0;background:var(--line);border:1px solid var(--line);border-radius:var(--radius);overflow:hidden}
@media (max-width:900px){.steps{grid-template-columns:minmax(0,1fr)}.step .art{height:auto;padding:32px 20px}}
.step{background:var(--bg);display:flex;flex-direction:column;min-width:0}
.step .art{height:260px;display:grid;place-items:center;padding:24px;background:var(--panel);border-bottom:1px solid var(--line);overflow:hidden}
.step-text{padding:22px 24px 26px}
.step-n{font:500 11.5px/1 var(--mono);letter-spacing:.14em;color:var(--ink-3)}
.step h3{font:500 20px/1.25 var(--font);letter-spacing:-.02em;margin:10px 0 8px}
.step-text p{margin:0;font-size:15px;line-height:1.55;color:var(--ink-3)}
.mono{font-family:var(--mono)}
.chip-term{width:100%;max-width:300px;background:var(--term);color:var(--term-ink);border-radius:12px;padding:16px 16px 14px;font:12.5px/1.75 var(--mono);box-shadow:var(--shadow-lg)}
.chip-term p{margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.chip-term .indent{padding-left:0}
.chip-term .reply{margin-top:10px;padding-top:10px;border-top:1px solid rgb(255 255 255/.08);display:flex;align-items:center;gap:8px}
.chip-term .w{color:var(--term-ink)}
.ok-dot{width:7px;height:7px;border-radius:50%;background:#4ccf8f;box-shadow:0 0 0 3px rgb(76 207 143/.18);flex:none}
.chip-term .k{color:var(--term-key)}.chip-term .s{color:var(--term-str)}.chip-term .n{color:var(--term-num)}.chip-term .d{color:var(--term-dim)}.chip-term .f{color:var(--term-fn)}
.mini-ws{width:100%;max-width:330px;background:var(--surface);border:1px solid var(--line-2);border-radius:12px;padding:12px;box-shadow:var(--shadow)}
.mini-ws-head{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11px;color:var(--ink-2);margin-bottom:10px}
.mini-ws .pill{font:500 10.5px/1 var(--font);background:var(--ink);color:var(--bg);border-radius:999px;padding:4px 8px;white-space:nowrap}
.mini-sites{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;list-style:none;margin:0;padding:0}
.mini-sites li{display:flex;align-items:center;gap:6px;min-width:0;background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:6px 7px;font:500 11px/1.2 var(--font);letter-spacing:-.01em;color:var(--ink)}
.mini-sites li span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mini-sites i{width:18px;height:18px;border-radius:5px;display:inline-grid;place-items:center;font:600 10px/1 var(--font);color:#fff;font-style:normal;flex:none}
.mini-inbox{display:flex;align-items:center;gap:8px;margin:8px 0 0;padding:7px 9px;border:1px dashed var(--line-2);border-radius:8px;font:500 11.5px/1.2 var(--font);color:var(--ink-2)}
.mini-inbox i{width:14px;height:10px;border:1.5px solid var(--ink-3);border-radius:2px;flex:none}
.mini-inbox b{margin-left:auto;font:500 10.5px/1 var(--mono);color:var(--ink);background:var(--bg-2);border-radius:999px;padding:3px 7px}
.verdict{width:100%;max-width:300px;background:var(--surface);border:1px solid var(--line-2);border-radius:12px;box-shadow:var(--shadow);overflow:hidden}
.verdict-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:11px 14px;border-bottom:1px solid var(--line);font-size:10.5px;color:var(--ink-3)}
.verdict-head .mono{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.verdict .pass{font:600 11px/1 var(--font);letter-spacing:.04em;text-transform:uppercase;color:var(--ok);background:var(--ok-soft);border-radius:999px;padding:5px 9px}
.verdict ul{list-style:none;margin:0;padding:10px 14px}
.verdict li{position:relative;font:500 12.5px/1.3 var(--font);color:var(--ink);padding:5px 0 5px 23px}
.verdict li::before{content:"";position:absolute;left:0;top:50%;width:14px;height:14px;margin-top:-7px;border-radius:50%;background:var(--ok)}
.verdict li::after{content:"";position:absolute;left:4px;top:50%;width:6px;height:3px;margin-top:-3px;border-left:1.6px solid #fff;border-bottom:1.6px solid #fff;transform:rotate(-45deg)}
.verdict-foot{margin:0;padding:9px 14px;border-top:1px solid var(--line);font-size:10.5px;color:var(--ink-3);letter-spacing:.04em}
`;
