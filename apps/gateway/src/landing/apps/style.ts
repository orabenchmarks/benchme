/**
 * The style of the apps and their tools: the Apps cards of a scenario's page, an app's own view, its graph and its
 * lists. On the pages' own tokens and scale (style.ts); the effects wear the six data colours, each with a shape of
 * its own (effects.ts), and their words stay in the text's ink.
 */
export const APPS_CSS = `
/* a tool's effect: a colour and a shape, and its word in ink */
.eff-0{--eff:var(--a0)}.eff-1{--eff:var(--a1)}.eff-2{--eff:var(--a2)}.eff-3{--eff:var(--a3)}.eff-4{--eff:var(--a4)}.eff-5{--eff:var(--a5)}.eff-none{--eff:var(--ink-4)}
.eff-mark{fill:var(--eff);stroke:none}
.eff-mark.eff-line{fill:none;stroke:var(--eff);stroke-width:1.6}
.eff-mark.eff-thick{stroke-width:2;stroke-linecap:round}
.eff{display:inline-flex;align-items:center;gap:6px;font:500 10.5px/1 var(--mono);letter-spacing:.08em;text-transform:uppercase;color:var(--ink-2);border:1px solid var(--line-2);border-radius:999px;padding:4px 8px 4px 6px;white-space:nowrap;flex:none}
.eff-icon{flex:none;display:block}
/* the Apps cards of a scenario's page: one height a row, the way on at the foot */
.app-cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;list-style:none;margin:28px 0 0;padding:0}
@media (max-width:1023px){.app-cards{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width:640px){.app-cards{grid-template-columns:minmax(0,1fr)}}
.app-card{display:flex;flex-direction:column;min-width:0;background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);overflow:hidden;scroll-margin-top:84px;transition:border-color .15s,box-shadow .15s}
.app-card:hover{border-color:var(--line-2);box-shadow:var(--shadow)}
.app-card.quiet{background:transparent}.app-card.quiet:hover{box-shadow:none}
.app-card .browser{border:0;border-bottom:1px solid var(--line);border-radius:0;box-shadow:none}
.app-card-text{display:flex;flex-direction:column;flex:1;padding:20px 22px 20px;min-width:0}
.app-kicker{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:22px;margin:0 0 10px}
.app-card h3{font:500 20px/1.25 var(--font);letter-spacing:-.02em;margin:0}
.app-card h3 a{color:inherit;text-decoration:none}.app-card h3 a:hover{text-decoration:underline;text-underline-offset:3px}
.app-line{margin:8px 0 0;font-size:14.5px;line-height:1.5;color:var(--ink-3)}
.app-card .facts{margin-top:auto;padding-top:16px}
.app-card .card-note{margin-top:12px}
.app-foot{padding-top:18px}
.app-foot .tasks-link{display:flex;padding-top:14px;border-top:1px solid var(--line)}
/* an app's own view: its head, and the switch between the graph and the lists */
.app-head .eyebrow .site-tag{margin-left:2px}
.app-head .stats{grid-template-columns:repeat(3,minmax(0,1fr))}
.eff-legend{border:1px solid var(--line);border-radius:var(--radius);background:var(--surface);padding:16px 18px}
.eff-legend ul{list-style:none;margin:12px 0 0;padding:0;display:grid;gap:9px}
.eff-legend li{display:grid;grid-template-columns:98px 26px minmax(0,1fr);align-items:baseline;gap:10px;font-size:13.5px}
.eff-legend .eff{justify-self:start}
.eff-legend b{font:500 13px/1 var(--mono);color:var(--ink);text-align:right;font-variant-numeric:tabular-nums}
.eff-legend .says{color:var(--ink-3);line-height:1.45}
@media (max-width:420px){.eff-legend li{grid-template-columns:98px minmax(0,1fr)}.eff-legend .says{grid-column:1/-1}}
.view-head{display:flex;flex-wrap:wrap;align-items:end;justify-content:space-between;gap:20px 32px;margin-bottom:28px}
.view-head .section-lede{margin-top:12px;max-width:46em}
.views ul{display:inline-flex;list-style:none;margin:0;padding:3px;gap:2px;border:1px solid var(--line-2);border-radius:10px;background:var(--surface)}
.views a{display:block;padding:8px 14px;border-radius:7px;font:500 14px/1 var(--font);color:var(--ink-3);text-decoration:none;white-space:nowrap}
.views a:hover{color:var(--ink)}
.views a[aria-current]{background:var(--ink);color:var(--bg)}
@media (max-width:420px){.views a{padding:8px 10px;font-size:13px}}
.toolset-bar{display:grid;gap:14px 32px;margin-bottom:28px;padding:16px 18px;border:1px solid var(--line-2);border-radius:12px;background:var(--surface)}
@media (min-width:900px){.toolset-bar{grid-template-columns:auto minmax(0,1fr);align-items:start}}
.toolsets .label{font-size:10.5px;margin:0 0 8px}
.toolsets ul{display:flex;flex-wrap:wrap;list-style:none;margin:0;padding:0;gap:6px}
.toolsets a{display:flex;flex-direction:column;gap:3px;padding:8px 12px;border:1px solid var(--line-2);border-radius:9px;text-decoration:none;color:var(--ink-3)}
.toolsets a b{font:500 14px/1.2 var(--font);color:var(--ink-2)}
.toolsets a code{font:500 11.5px/1.2 var(--mono);color:var(--ink-4)}
.toolsets a:hover{border-color:var(--ink-4)}
.toolsets a[aria-current]{background:var(--ink);border-color:var(--ink)}
.toolsets a[aria-current] b{color:var(--bg)}
.toolsets a[aria-current] code{color:var(--bg);opacity:.72}
.toolset-says{min-width:0;font-size:14.5px;line-height:1.55;color:var(--ink-2);max-width:60em}
.toolset-says p{margin:0}
.toolset-says .toolset-mint{margin-top:8px;font-size:13.5px;color:var(--ink-3)}
.toolset-says>p code{font:500 12.5px/1.4 var(--mono);overflow-wrap:anywhere}
.toolset-says .term{margin-top:10px}
.toolsets-has{list-style:none;margin:18px 0 0;padding:0;display:grid;gap:8px}
.tool-auth{font:500 11.5px/1 var(--font);padding:4px 8px;border:1px solid var(--line-2);border-radius:999px;color:var(--ink-3);white-space:nowrap}
.tool-schemaorg{margin:8px 0 0;font-size:13px;color:var(--ink-3)}
.tool-schemaorg .label{font-size:10.5px;margin-right:6px}
.tool-schemaorg code{font:500 12.5px/1.4 var(--mono);color:var(--ink-2)}
.tool-example pre{margin:6px 0 12px;max-height:22em;overflow:auto}
.tool-example .label{font-size:10.5px;margin:10px 0 0}
.tool-meta .hints + .label{margin-top:14px}
#tools{scroll-margin-top:60px}
/* the graph: the app, its pages, its tools, a line from a page to each tool on it */
.graph-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px 24px;margin-bottom:16px}
.graph-says{margin:0;font-size:14px;color:var(--ink-3)}
.graph-key{display:flex;flex-wrap:wrap;gap:6px 14px;list-style:none;margin:0;padding:0;font:500 10.5px/1 var(--mono);letter-spacing:.08em;text-transform:uppercase;color:var(--ink-2)}
.graph-key li{display:inline-flex;align-items:center;gap:6px}
.graph{padding:20px;border:1px solid var(--line);border-radius:var(--radius);background:var(--surface)}
@media (max-width:640px){.graph{padding:12px 8px}}
.tgraph{display:block;overflow:visible}
.tgraph a{text-decoration:none}
.tgraph text{font-family:var(--font);fill:var(--ink)}
.tgraph .g-app{fill:var(--ink)}
.tgraph .g-app-name{fill:var(--bg);font:600 clamp(9px,2.6vw,13.5px) var(--font);letter-spacing:-.02em}
.g-tick{stroke:var(--line-2);stroke-width:1.5}
.g-edge{stroke:var(--ink-4);stroke-width:1;opacity:.55}
.g-edge-on{stroke:var(--ink);stroke-width:1.75;opacity:0;pointer-events:none}
.g-page:hover .g-edge,.g-page:focus-within .g-edge{stroke:var(--ink);stroke-width:1.75;opacity:1}
.g-tool:hover .g-edge-on,.g-tool:focus-within .g-edge-on{opacity:1}
.g-box{fill:var(--bg);stroke:var(--line-2)}
.g-page .g-box{fill:var(--bg-2)}
.g-every .g-box{stroke-dasharray:4 3;stroke:var(--ink-4)}
.tgraph a:hover .g-box{stroke:var(--ink)}
.tgraph a:focus-visible{outline:none}
.tgraph a:focus-visible .g-box{stroke:var(--focus);stroke-width:2}
.tgraph .g-page-name{font:500 clamp(10px,2.9vw,12.5px) var(--font)}
.tgraph .g-count{font:500 10.5px var(--mono);fill:var(--ink-3)}
.tgraph .g-tool-name{font:500 clamp(9px,2.6vw,12px) var(--mono)}
.tgraph .g-long{letter-spacing:-.04em}
.tgraph .g-title{font:400 12px var(--font);fill:var(--ink-3);display:none}
.tgraph .g-fx{font:500 10px var(--mono);letter-spacing:.08em;text-transform:uppercase;fill:var(--ink-3)}
@media (min-width:1100px){.tgraph .g-title{display:inline}}
@media (max-width:640px){.tgraph .g-fx,.tgraph .g-count{display:none}}
/* the lists: the pages, and each tool written out once */
.page-jump ul{display:flex;flex-wrap:wrap;gap:8px;list-style:none;margin:0 0 32px;padding:0}
.page-jump a{display:inline-flex;align-items:center;gap:8px;padding:7px 10px 7px 12px;border:1px solid var(--line-2);border-radius:999px;background:var(--surface);font:500 13.5px/1 var(--font);color:var(--ink);text-decoration:none}
.page-jump a:hover{border-color:var(--ink-4)}
.page-jump b{font:500 11px/1 var(--mono);color:var(--ink-3)}
.tpage{padding-top:32px;margin-top:32px;border-top:1px solid var(--line);scroll-margin-top:72px}
.page-jump + .tpage{border-top:0;padding-top:0;margin-top:0}
.tpage-head{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px 12px;margin-bottom:16px}
.tpage-head h3{font:500 24px/1.2 var(--font);letter-spacing:-.025em;margin:0}
.tpage-count{font:500 11.5px/1 var(--mono);letter-spacing:.12em;text-transform:uppercase;color:var(--ink-3)}
.tpage-says{font-size:14px;color:var(--ink-3)}
.tool-list{display:grid;gap:10px}
.tool{display:grid;grid-template-columns:minmax(0,1fr);gap:16px;background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);padding:18px 20px;min-width:0;scroll-margin-top:84px}
.tool:target{border-color:var(--ink-4);box-shadow:0 0 0 3px var(--accent-soft)}
.tool-main{min-width:0}
@media (min-width:900px){.tool{grid-template-columns:minmax(0,1fr) 236px;column-gap:28px}.tool-meta{border-left:1px solid var(--line);padding-left:22px}}
.tool-head{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px}
.tool-head h3,.tool-head h4{margin:0;font:inherit}
.tool-head code,.tool-ref code{font:600 15px/1.3 var(--mono);color:var(--ink);overflow-wrap:anywhere}
.tool-title{font-size:14.5px;color:var(--ink-2)}
.tool-desc{margin:10px 0 0;font-size:15px;line-height:1.55;color:var(--ink-2);max-width:72ch}
.tool-meta .label{font-size:10.5px;margin:0 0 8px}
.tool-on{display:flex;flex-wrap:wrap;gap:6px;list-style:none;margin:0 0 16px;padding:0}
.tool-on a{display:inline-block;padding:4px 9px;border:1px solid var(--line-2);border-radius:999px;font:500 12.5px/1.2 var(--font);color:var(--ink);text-decoration:none}
.tool-on a:hover{border-color:var(--ink-4)}
.hints{list-style:none;margin:0;padding:0;display:grid;gap:5px;font-size:13px;color:var(--ink-3)}
.hints li{display:flex;justify-content:space-between;gap:12px}
.hints b{font:500 12px/1.5 var(--mono);color:var(--ink)}
.hints li[data-is="false"] b{color:var(--ink-4)}
.tool-more{margin-top:14px;border-top:1px solid var(--line);padding-top:10px}
.tool-more>summary{cursor:pointer;font:500 13px/1.4 var(--font);color:var(--ink-2);width:fit-content}
.fields{list-style:none;margin:12px 0 0;padding:0;display:grid;gap:10px}
.fields li{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 10px;font-size:14px;min-width:0}
.fields code{font:600 13px/1.4 var(--mono);color:var(--ink)}
.ftype{font:12px/1.4 var(--mono);color:var(--ink-3);overflow-wrap:anywhere;min-width:0}
.freq,.fopt{font:500 10px/1 var(--mono);letter-spacing:.08em;text-transform:uppercase;border:1px solid var(--line-2);border-radius:999px;padding:3px 6px;color:var(--ink-3)}
.freq{color:var(--ink);border-color:var(--ink-4)}
.fields p{flex-basis:100%;margin:0;font-size:13.5px;line-height:1.5;color:var(--ink-3)}
.tool-noinput{margin:10px 0 0;font-size:14px;color:var(--ink-3)}
.raw{margin-top:12px}
.raw>summary{cursor:pointer;font:500 12.5px/1.4 var(--font);color:var(--ink-3);width:fit-content}
.raw pre{margin:8px 0 0;padding:12px 14px;max-height:420px;overflow:auto;background:var(--term);color:var(--term-ink);border:1px solid var(--term-edge);border-radius:10px;font-size:12px;line-height:1.6}
.tool-errors{margin:12px 0 0;font-size:13px;line-height:2;color:var(--ink-3)}
.tool-errors .label{font-size:10.5px;margin-right:6px}
.tool-errors code{font-size:11.5px;background:var(--bg-2);color:var(--ink);border-radius:5px;padding:.15em .4em;overflow-wrap:anywhere}
.tool-ref{display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;margin:0;padding:12px 20px;border:1px dashed var(--line-2);border-radius:var(--radius);font-size:14px;min-width:0}
.tool-ref a{color:var(--ink);text-decoration:none}.tool-ref a:hover{text-decoration:underline;text-underline-offset:3px}
.ref-where{margin-left:auto;font-size:13px;color:var(--ink-3)}
`;
