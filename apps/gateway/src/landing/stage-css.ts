/**
 * The story's style: the section (its steps, and the frame that stays in view while the scroll plays the scenes) and
 * the stage. The stage is dark in both themes, like a terminal: warm coal, paper ink, one warm light for traffic, and
 * each door in its own colour where a door is named. Every size inside a composition is in its units (`--u`, a
 * thousandth of the stage's width), so the picture is the same at any width; the type sizes are set per composition
 * (`--f-*`). The client only moves and lights what is here; without it this is the finished picture.
 *
 * It reads the page's tokens by name (`--bg`, `--ink…`, `--line`, `--font`, `--mono`, the terminal's `--term-*` and
 * the doors' `--door-*`), each with a fallback, so the section stands on any page.
 */
export const STORY_CSS = `
.story{position:relative;padding:clamp(72px,9vw,120px) 0 0;--story-top:60px;--story-scene:70svh}
.story-head{margin-bottom:clamp(28px,4vw,44px)}
.story-head h2{max-width:17em}
.story-track{position:relative}
.story-mark{position:absolute;left:0;top:0;width:1px;height:1px;pointer-events:none}
.story-frame{display:flex;flex-direction:column;gap:20px}
.story-steps{list-style:none;margin:0;padding:0;order:2;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1px;background:var(--line,#e3dfcf);border:1px solid var(--line,#e3dfcf);border-radius:var(--radius,14px);overflow:hidden}
@media (max-width:900px){.story-steps{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width:600px){.story-steps{grid-template-columns:minmax(0,1fr)}}
.story-step{background:var(--bg,#f9f7f2);padding:18px 20px 20px;min-width:0}
.story-step-link{display:flex;align-items:baseline;gap:12px;color:var(--ink,#1a1a1a);text-decoration:none}
.story-step-link:hover{color:var(--ink,#1a1a1a)}
.story-n{font:500 11.5px/1 var(--mono);letter-spacing:.14em;color:var(--ink-4,#8b867b);flex:none}
.story-t{font:500 18px/1.25 var(--font);letter-spacing:-.02em}
.story-step p{margin:8px 0 0;font-size:15px;line-height:1.55;color:var(--ink-3,#5c5953)}
.story-cap{display:none}
/* live: the frame stays while the page scrolls past it, and the scroll plays the scenes */
.story.is-live .story-track{height:calc(100svh - var(--story-top) + var(--story-scene) * 6)}
.story.is-live .story-mark[data-mark="1"]{top:calc(var(--story-scene) * 1.08)}.story.is-live .story-mark[data-mark="2"]{top:calc(var(--story-scene) * 2.08)}
.story.is-live .story-mark[data-mark="3"]{top:calc(var(--story-scene) * 3.08)}.story.is-live .story-mark[data-mark="4"]{top:calc(var(--story-scene) * 4.08)}
.story.is-live .story-mark[data-mark="5"]{top:calc(var(--story-scene) * 5.08)}
.story.is-live .story-sticky{position:sticky;top:var(--story-top);height:calc(100svh - var(--story-top));display:flex;align-items:center;overflow:hidden}
.story.is-live .story-frame{width:100%;display:grid;grid-template-columns:minmax(220px,262px) minmax(0,1fr);align-items:center;gap:clamp(24px,3vw,44px)}
.story.is-live .story-steps{order:0;display:block;background:none;border:0;border-radius:0;overflow:visible;position:relative;padding:0 0 0 22px}
.story.is-live .story-steps::before{content:"";position:absolute;left:3px;top:14px;bottom:14px;width:1px;background:var(--line,#e3dfcf)}
.story.is-live .story-steps::after{content:"";position:absolute;left:3px;top:14px;width:1px;height:calc((100% - 28px) * var(--story-p,0));background:var(--ink,#1a1a1a);transition:height .12s linear}
.story.is-live .story-step{position:relative;background:none;padding:11px 0}
.story.is-live .story-step::before{content:"";position:absolute;left:-22px;top:17px;width:7px;height:7px;border-radius:50%;background:var(--bg,#f9f7f2);box-shadow:0 0 0 1px var(--line-2,#d3cdba);transition:background .3s,box-shadow .3s}
.story.is-live .story-step.is-done::before,.story.is-live .story-step.is-on::before{background:var(--ink,#1a1a1a);box-shadow:0 0 0 1px var(--ink,#1a1a1a)}
.story.is-live .story-step.is-on::before{box-shadow:0 0 0 4px color-mix(in srgb,var(--ink,#1a1a1a) 14%,transparent)}
.story.is-live .story-step-link{color:var(--ink-4,#8b867b);transition:color .3s}
.story.is-live .story-step.is-on .story-step-link,.story.is-live .story-step.is-done .story-step-link{color:var(--ink,#1a1a1a)}
.story.is-live .story-t{font-size:17px}
.story.is-live .story-step p{max-height:0;opacity:0;overflow:hidden;margin:0;transition:max-height .45s ease,opacity .35s ease,margin .45s ease}
.story.is-live .story-step.is-on p{max-height:16em;opacity:1;margin-top:8px}
.story.is-live .sc-stage{justify-self:end;width:min(100%,calc((100svh - var(--story-top) - 56px) * 1000 / 560))}
@media (max-width:899px){
.story.is-live .story-frame{display:flex;flex-direction:column;align-items:stretch;gap:14px}
.story.is-live .story-steps{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;padding:0}
.story.is-live .sc-stage{align-self:center;width:min(100%,calc((100svh - var(--story-top) - 190px) * 1000 / 560))}
.story.is-live .story-cap{display:grid;grid-template-columns:auto 1fr;column-gap:12px;row-gap:4px;align-items:baseline;min-height:118px;padding:2px 2px 0}
.story-cap-n{font:500 11.5px/1 var(--mono);letter-spacing:.14em;color:var(--ink-4,#8b867b)}
.story-cap-t{font:500 17px/1.25 var(--font);letter-spacing:-.02em;color:var(--ink,#1a1a1a)}
.story-cap-p{grid-column:1/3;font-size:14.5px;line-height:1.5;color:var(--ink-3,#5c5953)}
}
@media (max-width:719px){
.story{--story-scene:76svh}
.story.is-live .sc-stage{width:100%}
.story.is-live .sc-tall{aspect-ratio:auto;height:min(calc(100svh - var(--story-top) - 168px),calc((100vw - 32px) * 2.47))}
}
`;

export const STAGE_CSS = `
.sc-stage{--st-bg:#14120f;--st-ink:#f7f2e5;--st-ink2:#cdc7b7;--st-ink3:#958f82;--st-line:rgb(247 242 229/.09);--st-line2:rgb(247 242 229/.16);--st-light:#ffb867;--st-light2:#ffdcae;--st-ok:#8be0b5;
--d-page:var(--door-page,#e8930c);--d-rest:var(--door-rest,#13a396);--d-mcp:var(--door-mcp,#5b5be6);--d-webmcp:var(--door-webmcp,#a04be8);
position:relative;margin:0;border-radius:24px;overflow:hidden;background:var(--st-bg);color:var(--st-ink);isolation:isolate;
box-shadow:0 1px 0 rgb(255 255 255/.05) inset,0 40px 90px -40px rgb(26 22 18/.55),0 0 0 1px color-mix(in srgb,var(--ink,#1a1a1a) 9%,transparent)}
.sc-field{position:absolute;inset:0;z-index:0;pointer-events:none;
background:radial-gradient(48% 62% at var(--fx,64%) var(--fy,42%),rgb(255 184 103/calc(.09 + var(--fk,0) * .14)),transparent 72%),
radial-gradient(40% 50% at 16% 88%,rgb(255 184 103/.045),transparent 70%),radial-gradient(120% 90% at 50% 0%,#1f1b17,var(--st-bg) 64%)}
.sc-field::after{content:"";position:absolute;inset:0;background:radial-gradient(circle,rgb(247 242 229/.085) 1px,transparent 1.3px) 0 0/20px 20px;
-webkit-mask-image:radial-gradient(80% 80% at 50% 45%,#000 30%,transparent 100%);mask-image:radial-gradient(80% 80% at 50% 45%,#000 30%,transparent 100%)}
.sc-view{position:relative;z-index:1;container-type:inline-size;width:100%;overflow:hidden}
.sc-wide{aspect-ratio:1000/560}
.sc-tall{aspect-ratio:1000/2470;display:none}
@media (max-width:719px){.sc-stage{border-radius:20px}.sc-wide{display:none}.sc-tall{display:block}}
.sc-world{position:absolute;left:0;top:0;width:100%;--u:.1cqw;height:calc(var(--u) * var(--wh));transform-origin:0 0}
.sc-wide .sc-world{--wh:560;--head:44;--f-chip:calc(var(--u)*9.6);--f-mono:calc(var(--u)*10);--f-label:calc(var(--u)*11.5);--f-small:calc(var(--u)*8.8);--f-tiny:calc(var(--u)*7.6);--f-screen:calc(var(--u)*5.3);--r:calc(var(--u)*12);--f-sl:calc(var(--u)*12.5);--f-slt:calc(var(--u)*15);--sl-label:calc(var(--u)*200);--sl-head:calc(var(--u)*22)}
.sc-tall .sc-world{--wh:2470;--head:84;--f-chip:calc(var(--u)*25);--f-mono:calc(var(--u)*29);--f-label:calc(var(--u)*36);--f-small:calc(var(--u)*27);--f-tiny:calc(var(--u)*23.5);--f-screen:calc(var(--u)*13);--r:calc(var(--u)*30);--f-sl:calc(var(--u)*27);--f-slt:calc(var(--u)*31);--sl-label:calc(var(--u)*330);--sl-head:calc(var(--u)*220)}
.sc-abs{position:absolute;left:calc(var(--x)*var(--u));top:calc(var(--y)*var(--u));width:calc(var(--w)*var(--u));height:calc(var(--h)*var(--u))}
.sc-dim{color:var(--st-ink3)}
/* lanes: a hairline always, and a flowing stroke while something travels it */
.sc-lanes{position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none}
.sc-lane{fill:none;stroke:rgb(247 242 229/.13);stroke-width:1;vector-effect:non-scaling-stroke}
.sc-lane[data-lane=ghost]{stroke-dasharray:3 5;stroke:rgb(247 242 229/.08)}
.sc-flow{fill:none;stroke:var(--st-light);stroke-width:2;stroke-linecap:round;vector-effect:non-scaling-stroke;stroke-dasharray:3 13;opacity:0;filter:drop-shadow(0 0 3px rgb(255 184 103/.8))}
.sc-flow[data-flow=door]{stroke:var(--lc,var(--st-light))}
.sc-stage.is-live .sc-flow{animation:sc-flow 1s linear infinite}
.sc-stage.is-paused .sc-flow,.sc-stage.is-paused .sc-caret{animation-play-state:paused}
@keyframes sc-flow{to{stroke-dashoffset:-16}}
/* the terminal */
.sc-term{border-radius:var(--r);background:linear-gradient(180deg,#27231e,#1a1714);border:1px solid var(--st-line2);overflow:hidden;font:var(--f-mono)/1.62 var(--mono);
box-shadow:0 calc(var(--u)*18) calc(var(--u)*44) rgb(0 0 0/.45)}
.sc-term-bar{display:flex;align-items:center;gap:calc(var(--f-mono)*.45);height:calc(var(--f-mono)*2.3);padding:0 calc(var(--f-mono)*1.1);border-bottom:1px solid var(--st-line);color:var(--st-ink3);font:600 var(--f-tiny)/1 var(--font)}
.sc-term-bar i{width:calc(var(--f-mono)*.62);height:calc(var(--f-mono)*.62);border-radius:50%;background:rgb(247 242 229/.14)}
.sc-term-bar span{margin-left:calc(var(--f-mono)*.5)}
.sc-term-body{position:relative;padding:calc(var(--f-mono)*.9) calc(var(--f-mono)*1.3)}
.sc-line{white-space:pre;overflow:hidden;text-overflow:ellipsis}
.sc-type{display:inline-block;max-width:100%;overflow:hidden;text-overflow:ellipsis;vertical-align:top}
.sc-cmd{color:var(--st-ink)}.sc-ps{color:var(--st-light)}.sc-out{color:var(--st-ink2)}
.sc-out[data-i="0"]{margin-top:calc(var(--f-mono)*.5)}
.j-k{color:var(--term-key,#9ccbff)}.j-s{color:var(--term-str,#b4e0a6)}.j-n{color:var(--term-num,#f3c47e)}.j-d{color:var(--st-ink3)}
.sc-caret{position:absolute;left:0;top:0;width:.6em;height:1.25em;background:var(--st-light);opacity:0;transform:translate(calc(var(--kx,0) * 1ch + var(--f-mono) * 1.3),calc(var(--ky,0) * 1.62em + var(--f-mono) * .9 + .18em))}
.sc-stage.is-live .sc-caret{animation:sc-blink 1.05s steps(1) infinite}
@keyframes sc-blink{50%{background:transparent}}
/* the agents */
.sc-agent{border-radius:50%;display:grid;place-items:center;background:radial-gradient(circle at 35% 30%,#3a332b,#1c1916 70%);border:1px solid rgb(255 184 103/.45);
box-shadow:0 0 0 calc(var(--u)*6) rgb(255 184 103/calc(.05 + var(--on,0)*.1)),0 0 calc(var(--u)*40) rgb(255 184 103/calc(.12 + var(--on,0)*.35))}
.sc-agent-mark{font:800 calc(var(--f-label)*1.25)/1 var(--mono);color:var(--st-light2)}
.sc-agent-label{position:absolute;top:calc(100% + var(--f-small)*.9);left:50%;transform:translateX(-50%);white-space:nowrap;font:600 var(--f-label)/1 var(--font);color:var(--st-ink)}
.sc-ghost-agent{border-radius:50%;border:1px dashed rgb(247 242 229/.22);background:rgb(247 242 229/.03)}
.sc-ghost-label{position:absolute;top:calc(100% + var(--f-tiny)*.6);left:50%;transform:translateX(-50%);white-space:nowrap;font:500 var(--f-tiny)/1 var(--font);color:var(--st-ink3)}
/* the gateway and its doors */
.sc-gateway{border-radius:calc(var(--r)*1.4);border:1px solid var(--st-line2);background:linear-gradient(180deg,rgb(247 242 229/.035),rgb(247 242 229/.01));padding:calc(var(--f-small)*1.2) calc(var(--f-small)*1.3);display:flex;flex-direction:column;gap:calc(var(--f-tiny)*.4);
box-shadow:0 0 calc(var(--u)*30) rgb(255 184 103/calc(var(--on,0)*.3))}
.sc-gw-name{font:700 var(--f-small)/1 var(--font);letter-spacing:.08em;text-transform:uppercase;color:var(--st-ink2)}
.sc-gw-path{font:500 var(--f-tiny)/1 var(--mono);color:var(--st-ink3)}
.sc-door{--on:0;--dc:var(--st-light);border-radius:var(--r);display:grid;grid-template-columns:auto 1fr;grid-template-rows:auto auto;align-content:center;column-gap:calc(var(--f-label)*.6);row-gap:calc(var(--f-tiny)*.35);padding:0 calc(var(--f-label)*.7);
background:linear-gradient(180deg,#25211c,#1b1815);border:1px solid color-mix(in srgb,var(--dc) calc(var(--on)*80%),rgb(247 242 229/.14));
box-shadow:0 0 calc(var(--u)*26) color-mix(in srgb,var(--dc) calc(var(--on)*45%),transparent),0 calc(var(--u)*8) calc(var(--u)*20) rgb(0 0 0/.35)}
.sc-door-page{--dc:var(--d-page)}.sc-door-rest{--dc:var(--d-rest)}.sc-door-mcp{--dc:var(--d-mcp)}.sc-door-webmcp{--dc:var(--d-webmcp)}
.sc-door-glyph{grid-row:1/3;width:calc(var(--f-label)*1.9);height:calc(var(--f-label)*1.9);fill:none;stroke:color-mix(in srgb,var(--dc) calc(35% + var(--on)*65%),var(--st-ink2));stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
.sc-door-name{align-self:end;font:650 var(--f-label)/1.1 var(--font);color:var(--st-ink)}
.sc-door-sub{align-self:start;font:500 var(--f-tiny)/1.2 var(--font);color:var(--st-ink3);white-space:nowrap}
/* the workspace */
.sc-ws{--on:0;--ok:0;border-radius:calc(var(--r)*1.5);background:linear-gradient(180deg,rgb(247 242 229/.07),rgb(247 242 229/.025));
border:1px solid color-mix(in srgb,color-mix(in srgb,var(--st-ok) calc(var(--ok)*100%),var(--st-light)) calc(max(var(--on),var(--ok))*60%),rgb(247 242 229/.17));
box-shadow:0 0 calc(var(--u)*60) rgb(255 184 103/calc(var(--on)*.22)),0 0 calc(var(--u)*70) rgb(139 224 181/calc(var(--ok)*.25)),0 calc(var(--u)*24) calc(var(--u)*60) rgb(0 0 0/.5)}
.sc-ghost-ws{border-radius:calc(var(--r)*1.5);border:1px solid rgb(247 242 229/.1);background:rgb(247 242 229/.018);display:flex;align-items:flex-end;justify-content:flex-start;padding:calc(var(--f-tiny)*.15) calc(var(--f-tiny)*1.4)}
.sc-ghost-ws span{font:500 calc(var(--f-tiny)*.85)/1 var(--mono);color:rgb(247 242 229/.32)}
.sc-ws-head{position:absolute;left:0;right:0;top:0;height:calc(var(--u)*var(--head));display:flex;align-items:center;justify-content:space-between;padding:0 calc(var(--f-small)*1.4);border-bottom:1px solid var(--st-line)}
.sc-ws-id{font:650 var(--f-small)/1 var(--mono);color:var(--st-ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sc-alone{flex:none;display:inline-flex;align-items:center;gap:calc(var(--f-tiny)*.4);padding:calc(var(--f-tiny)*.45) calc(var(--f-tiny)*.9);border-radius:99px;background:var(--st-ink);color:#16130f;font:650 var(--f-tiny)/1 var(--font);
box-shadow:0 0 0 calc(var(--u)*4) rgb(247 242 229/calc(var(--on,0)*.25))}
.sc-alone svg{width:calc(var(--f-tiny)*1.3);height:calc(var(--f-tiny)*1.3);fill:none;stroke:currentColor;stroke-width:2.2}
.sc-screen{--on:0;border-radius:calc(var(--r)*.6);overflow:hidden;font-size:var(--f-screen);box-shadow:0 0 0 1px rgb(0 0 0/.25),0 0 0 calc(var(--u)*3) rgb(255 184 103/calc(var(--on)*.8)),0 0 calc(var(--u)*30) rgb(255 184 103/calc(var(--on)*.45)),0 calc(var(--u)*8) calc(var(--u)*22) rgb(0 0 0/.45)}
.sc-tall .sc-screen{box-shadow:0 0 0 1px rgb(0 0 0/.25),0 0 0 calc(var(--u)*7) rgb(255 184 103/calc(var(--on)*.8)),0 0 calc(var(--u)*60) rgb(255 184 103/calc(var(--on)*.45)),0 calc(var(--u)*20) calc(var(--u)*44) rgb(0 0 0/.45)}
.sc-more{display:grid;place-items:center;border:1px dashed var(--st-line2);background:none;font:600 var(--f-small)/1 var(--font);color:var(--st-ink3)}
.sc-inbox{display:flex;align-items:center;gap:calc(var(--f-small)*.7);padding:0 calc(var(--f-small)*1);border-radius:calc(var(--r)*.6);background:rgb(247 242 229/.05);border:1px solid var(--st-line);white-space:nowrap;overflow:hidden}
.sc-inbox svg{flex:none;width:calc(var(--f-label)*1.2);height:calc(var(--f-label)*1.2);fill:none;stroke:var(--st-ink2);stroke-width:1.6}
.sc-inbox-name{font:650 var(--f-small)/1 var(--font)}.sc-inbox-note{font:500 var(--f-tiny)/1 var(--font);color:var(--st-ink3);overflow:hidden;text-overflow:ellipsis}
.sc-ledger,.sc-verifier{border-radius:calc(var(--r)*.8);background:rgb(10 9 8/.55);border:1px solid var(--st-line);padding:calc(var(--f-small)*.9) calc(var(--f-small)*1);overflow:hidden}
.sc-panel-title{font:700 var(--f-tiny)/1 var(--font);letter-spacing:.1em;text-transform:uppercase;color:var(--st-ink3);margin-bottom:calc(var(--f-small)*.6);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sc-panel-title .sc-dim{letter-spacing:.02em;text-transform:none;font-weight:600}
.sc-row{--on:0;display:grid;grid-template-columns:auto auto auto minmax(0,1fr);column-gap:calc(var(--f-tiny)*.7);align-items:center;padding:calc(var(--f-tiny)*.5) calc(var(--f-tiny)*.4);margin:0 calc(var(--f-tiny)*-.4);border-top:1px solid var(--st-line);font:500 var(--f-tiny)/1.15 var(--mono);border-radius:calc(var(--f-tiny)*.3);background:rgb(255 184 103/calc(var(--on)*.12))}
.sc-row i{width:calc(var(--f-tiny)*.75);height:calc(var(--f-tiny)*.75);border-radius:50%;background:var(--st-ink3)}
.sc-row i.sc-w{background:var(--st-light);box-shadow:0 0 calc(var(--u)*6) var(--st-light)}
.sc-row-seq{color:var(--st-ink3)}
.sc-row-door{--dc:var(--st-ink2);color:color-mix(in srgb,var(--dc) 70%,#fff);background:color-mix(in srgb,var(--dc) 22%,transparent);border-radius:calc(var(--f-tiny)*.3);padding:calc(var(--f-tiny)*.18) calc(var(--f-tiny)*.45);font-weight:650}
.sc-row-door[data-door=page]{--dc:var(--d-page)}.sc-row-door[data-door=rest]{--dc:var(--d-rest)}.sc-row-door[data-door=mcp]{--dc:var(--d-mcp)}.sc-row-door[data-door=webmcp]{--dc:var(--d-webmcp)}
.sc-row-what{color:var(--st-ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sc-verifier{display:grid;grid-template-columns:minmax(0,1fr) auto;grid-template-rows:auto 1fr;column-gap:calc(var(--f-small)*1)}
.sc-verifier .sc-panel-title{grid-column:1/3}
.sc-check{display:flex;align-items:center;gap:calc(var(--f-tiny)*.5);font:500 var(--f-tiny)/1.25 var(--font);color:var(--st-ink2);padding:calc(var(--f-tiny)*.25) 0}
.sc-check svg{flex:none;width:calc(var(--f-small)*1.15);height:calc(var(--f-small)*1.15);fill:none;stroke:var(--st-ok);stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:24;stroke-dashoffset:calc((1 - var(--tick,1)) * 24)}
.sc-verdict{display:flex;flex-direction:column;justify-content:center;gap:calc(var(--f-tiny)*.35);transform-origin:50% 50%}
.sc-verdict b{font:800 calc(var(--f-label)*1.6)/1 var(--font);letter-spacing:-.01em;color:var(--st-ok);text-shadow:0 0 calc(var(--u)*18) rgb(139 224 181/.45)}
.sc-verdict span{font:500 var(--f-tiny)/1 var(--mono);color:var(--st-ink3)}
.sc-scan{position:absolute;top:calc(var(--u)*var(--head));bottom:0;left:0;width:22%;opacity:0;pointer-events:none;background:linear-gradient(90deg,transparent,rgb(139 224 181/.1) 60%,rgb(190 245 215/.4) 96%,transparent)}
/* what travels: the request, the minting, each door's call and answer */
.sc-travel{position:absolute;inset:0;pointer-events:none}
.sc-chip{position:absolute;left:0;top:0;opacity:0;transform:translate(calc(var(--cx,0) * var(--u)),calc(var(--cy,0) * var(--u)))}
.sc-chip span{position:absolute;left:0;top:0;transform:translate(-50%,-50%) scale(var(--cs,1));white-space:nowrap;font:700 var(--f-chip)/1 var(--mono);padding:calc(var(--f-chip)*.55) calc(var(--f-chip)*.85);border-radius:99px;
--cc:var(--st-light);color:#1b130a;background:color-mix(in srgb,var(--cc) 55%,#fff);box-shadow:0 0 0 1px var(--cc),0 0 calc(var(--u)*18) color-mix(in srgb,var(--cc) 70%,transparent)}
.sc-call-page span,.sc-answer-page span{--cc:var(--d-page)}.sc-call-rest span,.sc-answer-rest span{--cc:var(--d-rest)}
.sc-call-mcp span,.sc-answer-mcp span,.sc-list span{--cc:var(--d-mcp)}.sc-call-webmcp span,.sc-answer-webmcp span,.sc-list-page span{--cc:var(--d-webmcp)}
.sc-answer span{color:color-mix(in srgb,var(--cc) 40%,#fff);background:#221d18}
.sc-call-mcp span,.sc-call-webmcp span,.sc-list span{border-radius:calc(var(--f-tiny)*.45)}
.sc-cursor{position:absolute;left:var(--kx,72%);top:var(--ky,84%);width:16%;height:auto;opacity:0;fill:#fff;stroke:#111;stroke-width:1.4;stroke-linejoin:round;filter:drop-shadow(0 1px 2px rgb(0 0 0/.5))}
.sc-click{position:absolute;left:var(--kx,72%);top:var(--ky,84%);width:16%;aspect-ratio:1;border-radius:50%;border:2px solid var(--d-page);opacity:0;transform:translate(-50%,-50%) scale(var(--ks,1))}
/* the table: focus areas down, verticals across, one cell this run's journey */
.sc-slices{display:flex;flex-direction:column;gap:calc(var(--u)*10);padding:calc(var(--u)*18) calc(var(--u)*22);border-radius:calc(var(--r)*1.4);background:linear-gradient(180deg,#221e19,#191613);border:1px solid var(--st-line2);opacity:0;visibility:hidden;
box-shadow:0 0 0 calc(var(--u)*2400) rgb(17 15 13/.78),0 calc(var(--u)*30) calc(var(--u)*80) rgb(0 0 0/.55)}
.sc-sl-title{font:500 var(--f-slt)/1.25 var(--font);color:var(--st-ink2)}.sc-sl-title b{font-weight:650;color:var(--st-ink)}
.sc-sl-grid{position:relative;flex:1;min-height:0;display:grid;grid-template-columns:var(--sl-label) repeat(5,minmax(0,1fr));grid-template-rows:var(--sl-head) repeat(13,minmax(0,1fr));column-gap:calc(var(--u)*7);row-gap:calc(var(--u)*4)}
.sc-tall .sc-sl-grid{column-gap:calc(var(--u)*14);row-gap:calc(var(--u)*10)}
.sc-sl-col{align-self:end;justify-self:center;font:600 var(--f-sl)/1 var(--mono);color:var(--st-ink3);white-space:nowrap}
.sc-tall .sc-sl-col{writing-mode:vertical-rl;transform:rotate(180deg);padding-top:calc(var(--u)*14)}
.sc-sl-row{--on:0;align-self:center;font:500 var(--f-sl)/1.1 var(--font);color:color-mix(in srgb,var(--st-ink) calc(var(--on)*100%),var(--st-ink3));white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sc-sl-cell{--lit:1;position:relative;z-index:1;border-radius:calc(var(--u)*5);background:rgb(255 184 103/calc(.04 + var(--lit)*.11));border:1px solid rgb(255 184 103/calc(.08 + var(--lit)*.2))}
.sc-tall .sc-sl-cell{border-radius:calc(var(--u)*10)}
.sc-sl-cell.is-followed{background:var(--st-light);border-color:var(--st-light2);box-shadow:0 0 0 calc(var(--u)*3) rgb(255 220 174/.35),0 0 calc(var(--u)*26) rgb(255 184 103/.8)}
.sc-sl-layer{position:absolute;z-index:0;left:calc(var(--sl-label) + var(--u)*7);right:0;top:calc(var(--sl-head) + var(--u)*4);bottom:0;border-radius:calc(var(--u)*8);border:1px solid rgb(247 242 229/.12);background:rgb(247 242 229/.025);opacity:0}
.sc-sl-layer[data-i="1"]{transform:translate(calc(var(--u)*10),calc(var(--u)*-10))}.sc-sl-layer[data-i="2"]{transform:translate(calc(var(--u)*20),calc(var(--u)*-20))}
.sc-sl-foot{font:500 var(--f-sl)/1 var(--mono);color:var(--st-ink3)}
.sc-stage.is-live .sc-slices{visibility:visible}
/* the miniatures: each app's front page in its own colours (screens.ts) */
.mini{height:100%;display:flex;flex-direction:column;background:var(--m-bg);color:var(--m-fg);font-family:var(--font)}
.mini-chrome{display:flex;align-items:center;gap:.32em;height:1.7em;padding:0 .55em;background:#e8e5de;flex:none}
.mini-chrome i{width:.48em;height:.48em;border-radius:50%;background:#c5c0b5}
.mini-chrome span{margin-left:.35em;flex:1;min-width:0;background:#fbfaf7;border-radius:.6em;padding:.2em .55em;font:600 .78em/1 var(--mono);color:#8b867b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mini-nav{display:flex;align-items:center;gap:.45em;padding:.5em .7em;background:var(--m-sf);border-bottom:1px solid rgb(0 0 0/.07);flex:none}
.mini-logo{width:1em;height:1em;border-radius:50%;background:var(--m-ac);flex:none}
.mini-name{font:750 1.02em/1 var(--font);letter-spacing:-.01em;color:var(--m-fg);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mini-page{position:relative;flex:1;overflow:hidden}
.mp-view{position:absolute;inset:0;padding:.55em .65em;display:flex;flex-direction:column;gap:.45em}
.mp-next{opacity:0}
.mini i,.mini b{display:block}
.mp-hero{border-radius:.45em;padding:.6em .6em .55em;display:flex;flex-direction:column;gap:.34em}
.mp-band{border-radius:.4em;padding:.55em .6em;display:flex;align-items:center;justify-content:space-between;gap:.4em;background:var(--m-dk)}
.mp-dark{background:var(--m-dk)}.mp-accent{background:var(--m-ac)}.mp-plain{background:var(--m-sf)}
.mp-h1{height:.55em;width:66%;border-radius:.3em;background:var(--m-acfg);opacity:.92}
.mp-plain .mp-h1{background:var(--m-fg)}
.mp-h2{height:.38em;width:42%;border-radius:.3em;background:var(--m-acfg);opacity:.5}
.mp-bar .mp-h2{background:var(--m-fg);opacity:.35;width:55%}
.mp-search{display:flex;gap:.22em;background:#fff;border-radius:.38em;padding:.24em}
.mp-search b{flex:1;height:.62em;border-radius:.22em;background:rgb(0 0 0/.08)}
.mp-search b.mp-go{flex:0 0 1.7em;background:var(--m-hi)}
.mp-search b.mp-arrow{flex:0 0 .7em;background:none;border-top:.12em solid rgb(0 0 0/.25);height:0;align-self:center}
.mp-row{display:grid;grid-template-columns:repeat(3,1fr);gap:.34em}
.mp-photo{aspect-ratio:4/3;border-radius:.28em;background:linear-gradient(140deg,color-mix(in srgb,var(--m-ac) 55%,#fff),color-mix(in srgb,var(--m-hi) 55%,#fff) 70%,color-mix(in srgb,var(--m-dk) 40%,#fff))}
.mp-result,.mp-venue,.mp-slot,.mp-mail{display:flex;align-items:center;gap:.45em;background:var(--m-sf);border-radius:.35em;padding:.32em;box-shadow:0 0 0 1px rgb(0 0 0/.05)}
.mp-result .mp-photo,.mp-venue .mp-photo{flex:0 0 2.6em}
.mp-result span,.mp-venue span,.mp-slot span,.mp-mail span{flex:1;display:flex;flex-direction:column;gap:.22em;min-width:0}
.mp-l{height:.42em;width:80%;border-radius:.2em;background:var(--m-fg);opacity:.7}
.mp-s{height:.34em;width:55%;border-radius:.2em;background:var(--m-fg);opacity:.28}
.mp-price{flex:0 0 1.8em;height:.6em;border-radius:.2em;background:var(--m-ac)}
.mp-fare{display:flex;align-items:center;gap:.35em;background:var(--m-sf);border-radius:.35em;padding:.42em .45em;box-shadow:0 0 0 1px rgb(0 0 0/.05)}
.mp-fare .mp-t{width:1.6em;height:.5em;border-radius:.2em;background:var(--m-fg);opacity:.75}
.mp-fare .mp-line{flex:1;height:0;border-top:.1em dashed rgb(0 0 0/.25)}
.mp-fare .mp-price{background:var(--m-hi)}
.mp-slots{display:flex!important;flex-direction:row!important;gap:.22em}
.mp-slots b{width:1.5em;height:.62em;border-radius:.2em;background:color-mix(in srgb,var(--m-ac) 18%,#fff);box-shadow:0 0 0 1px color-mix(in srgb,var(--m-ac) 45%,transparent)}
.mp-slots b:first-child{background:var(--m-ac)}
.mp-posters{display:grid;grid-template-columns:repeat(4,1fr);gap:.3em;flex:1}
.mp-poster{border-radius:.3em;background:linear-gradient(170deg,var(--m-ac),color-mix(in srgb,var(--m-hi) 70%,var(--m-ac)) 55%,var(--m-dk))}
.mp-poster:nth-child(2n){background:linear-gradient(170deg,var(--m-hi),var(--m-ac) 60%,var(--m-dk))}
.mp-on-dark{background:var(--m-fg)}
.mp-cta{width:2.6em;height:.8em;border-radius:99em;background:var(--m-ac)}
.mp-products{display:grid;grid-template-columns:repeat(4,1fr);gap:.35em}
.mp-product{display:flex;flex-direction:column;gap:.25em}
.mp-product .mp-photo{aspect-ratio:1;background:radial-gradient(circle at 50% 45%,#d9dbe2 30%,#eef0f4 32%)}
.mp-avatar{flex:0 0 1.3em;height:1.3em;border-radius:50%;background:color-mix(in srgb,var(--m-ac) 35%,#fff)}
.mp-time{flex:0 0 2em;height:.65em;border-radius:99em;background:var(--m-ac)}
.mp-dot{flex:0 0 .5em;height:.5em;border-radius:50%;background:var(--m-hi)}
.mp-mail:nth-child(n+2) .mp-dot{background:rgb(0 0 0/.15)}
@media (prefers-reduced-motion:reduce){.sc-stage .sc-flow,.sc-stage .sc-caret{animation:none}}
@media (forced-colors:active){.sc-stage{border:1px solid CanvasText}}
`;
