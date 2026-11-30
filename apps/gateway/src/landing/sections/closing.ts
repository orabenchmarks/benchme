/** The closing band: the command that mints a workspace again, and the way to the repository. */
import { SOURCE_URL, mintsWhat } from "../cards.js";
import { esc } from "../html.js";
import { mintTerminal } from "../layout.js";
import type { LandingView } from "../page.js";

export function closingSection(v: LandingView): string {
  const h = v.hero;
  const term = h ? mintTerminal({ id: "end-mint", command: h.command, what: mintsWhat(h.scenario), title: `Mint a ${h.scenario} workspace` }) : "";
  return `<section class="closing" aria-labelledby="closing-h"><div class="wrap"><div class="closing-panel">
<div class="closing-copy"><h2 id="closing-h">One request.<span class="mute"> A workspace of your own.</span></h2>
<p>Mint one on this deployment, or run every site yourself: the whole of it is open source.</p>
<div class="closing-actions"><a class="btn btn-primary" href="${esc(SOURCE_URL)}">Get the code <span class="arr" aria-hidden="true">↗</span></a><a class="btn btn-line" href="#scenarios">Pick a scenario</a></div></div>
${term ? `<div class="closing-term">${term}</div>` : ""}
</div></div></section>`;
}

export const CLOSING_CSS = `
/* the closing band */
.closing{padding-block:24px 96px}
.closing-panel{position:relative;display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:48px;align-items:center;padding:56px;border:1px solid var(--line);border-radius:22px;background:var(--surface);overflow:hidden}
.closing-panel::before{content:"";position:absolute;inset:0;pointer-events:none;background-image:radial-gradient(circle at 1px 1px,color-mix(in srgb,var(--ink) 8%,transparent) 1px,transparent 0);background-size:22px 22px;-webkit-mask-image:radial-gradient(60% 80% at 100% 50%,#000,transparent 75%);mask-image:radial-gradient(60% 80% at 100% 50%,#000,transparent 75%)}
.closing-panel>*{position:relative}
.closing h2{font-size:clamp(30px,3.2vw,44px)}
.closing h2 .mute{display:block}
.closing-copy p{margin:18px 0 0;font-size:17px;line-height:1.6;color:var(--ink-3);max-width:30em}
.closing-actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:28px}
@media (max-width:1023px){.closing-panel{grid-template-columns:minmax(0,1fr);padding:40px 32px}}
@media (max-width:640px){.closing{padding-block:8px 64px}.closing-panel{padding:28px 20px;border-radius:16px}}
`;
