/**
 * The style of a scenario's own page (scenario-page.ts), on the front page's scale: the same display type, mono
 * labels and hairlines, its numbers in the counters' grid, its tasks as hairline cards.
 */
export const SCENARIO_PAGE_CSS = `
.crumbs{margin:0 0 28px;font-size:14px}.crumbs a{color:var(--ink-3);text-decoration:none}
.crumbs a:hover,.tasks-link:hover{text-decoration:underline;color:var(--ink)}
.page-head{padding-block:56px 48px;border-bottom:1px solid var(--line)}
.page-head .wrap{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:56px;align-items:start}
@media (max-width:960px){.page-head .wrap{grid-template-columns:minmax(0,1fr);gap:36px}}
.page-head h1{font-size:clamp(36px,4.4vw,58px);line-height:1.02;letter-spacing:-.04em}
.page-head .lede{font-size:17px;line-height:1.6;color:var(--ink-3);margin:20px 0 24px;max-width:38em}
.page-head .tiles,.page-head .doors{margin-top:12px}
.page-head .missing{margin-top:10px}
.page-side{display:grid;gap:14px;min-width:0}
.page-side .next-more{margin-top:-6px;font-size:14px;color:var(--ink-3)}
.sources{margin:4px 0 0;font-size:14px;color:var(--ink-3)}.sources a{color:var(--ink-2)}
.key{font-family:var(--mono);font-size:12.5px;color:var(--ink-3);white-space:nowrap}
.tiles{display:flex;flex-wrap:wrap;gap:6px;list-style:none;margin:0;padding:0}
.tiles li{display:inline-flex;align-items:center;gap:7px;font-size:13px;color:var(--ink-2);background:var(--surface);border:1px solid var(--line);border-radius:999px;padding:3px 10px 3px 4px}
.tiles li .key{font-size:11.5px}
.tiles li i{width:18px;height:18px;border-radius:50%;display:inline-grid;place-items:center;font:650 10px/1 var(--font);color:#fff;font-style:normal}
.doors{display:flex;flex-wrap:wrap;gap:6px;list-style:none;margin:0;padding:0}
.doors li{font:500 11.5px/1 var(--mono);letter-spacing:.06em;text-transform:uppercase;color:var(--ink-2);border:1px solid var(--line-2);border-radius:6px;padding:6px 8px}
.missing,.unavailable{font-size:13px;color:var(--ink-3);margin:0}
.a0{background:var(--a0)}.a1{background:var(--a1)}.a2{background:var(--a2)}.a3{background:var(--a3)}.a4{background:var(--a4)}.a5{background:var(--a5)}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:1px;margin:28px 0 0;padding:0;list-style:none;background:var(--line);border:1px solid var(--line);border-radius:12px;overflow:hidden}
.stats li{background:var(--bg);padding:14px 16px;font:500 11px/1.3 var(--mono);letter-spacing:.12em;text-transform:uppercase;color:var(--ink-3)}
.stats b{display:block;font:500 28px/1.05 var(--font);letter-spacing:-.03em;color:var(--ink);font-variant-numeric:tabular-nums;text-transform:none;margin-bottom:6px}
section.block{padding-block:72px}
@media (min-width:1024px){section.block{padding-block:104px}}
@media (max-width:640px){section.block{padding-block:56px}}
.block > .wrap > h2{margin-bottom:10px}
/* search and filters */
.search{display:flex;flex-wrap:wrap;gap:12px 14px;align-items:end;margin:28px 0 12px}
.field{display:flex;flex-direction:column;gap:7px;min-width:0}
.field label{font:500 11px/1 var(--mono);letter-spacing:.12em;text-transform:uppercase;color:var(--ink-3)}
.field input,.field select{font:15px/1.2 var(--font);color:var(--ink);background:var(--surface);border:1px solid var(--line-2);border-radius:9px;padding:0 12px;height:42px;min-width:0}
.field input:focus,.field select:focus{border-color:var(--ink-4);outline:none;box-shadow:0 0 0 3px color-mix(in srgb,var(--ink) 10%,transparent)}
.field select{-webkit-appearance:none;appearance:none;padding-right:34px;cursor:pointer;background-image:linear-gradient(45deg,transparent 50%,var(--ink-3) 50%),linear-gradient(135deg,var(--ink-3) 50%,transparent 50%);background-position:calc(100% - 18px) 50%,calc(100% - 13px) 50%;background-size:5px 5px,5px 5px;background-repeat:no-repeat}
.field.grow{flex:1 1 280px}.field input{width:100%}
@media (max-width:560px){.search .field:not(.grow){flex:1 1 calc(50% - 7px)}.search .field select{width:100%}}
.hint{color:var(--ink-3);font-size:13px;margin:0}
.count{font:500 11.5px/1 var(--mono);letter-spacing:.12em;text-transform:uppercase;color:var(--ink-3);margin:20px 0 16px}
.empty{background:var(--surface);border:1px dashed var(--line-2);border-radius:var(--radius);padding:18px;color:var(--ink-2)}
/* the tasks */
.tasks{display:grid;gap:12px}
.task{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);padding:20px 22px;min-width:0;overflow-wrap:anywhere;scroll-margin-top:84px}
.task:target{border-color:var(--ink-4);box-shadow:0 0 0 3px var(--accent-soft)}
.task-meta{display:grid;gap:10px;align-content:start}
@media (min-width:900px){.task{grid-template-columns:minmax(0,1fr) 270px;grid-template-areas:"convo meta" "foot meta";column-gap:28px}.task-meta{grid-area:meta;border-left:1px solid var(--line);padding-left:22px}.task .convo{grid-area:convo}.task-foot{grid-area:foot}}
.task-head{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.task-id{font-size:12.5px;color:var(--ink-3);margin-right:4px}
.chip{font:500 12px/1 var(--font);border-radius:999px;padding:5px 9px;background:var(--bg);color:var(--ink-2);border:1px solid var(--line)}
.lvl{color:#fff;border:0}
.lvl-easy{background:var(--easy)}.lvl-medium{background:var(--medium)}.lvl-hard{background:var(--hard)}.lvl-very-hard{background:var(--very-hard)}.lvl-impossible{background:var(--impossible)}
.convo{list-style:none;margin:0;padding:0;display:grid;gap:12px}
.convo li{display:grid;grid-template-columns:28px minmax(0,1fr);gap:12px}.convo li.one{grid-template-columns:minmax(0,1fr)}
.convo .n{width:26px;height:26px;border-radius:50%;display:grid;place-items:center;font:600 11.5px/1 var(--mono);background:var(--bg-2);color:var(--ink)}
.convo p{margin:0}
.convo .said{font-size:15.5px;line-height:1.55;max-width:75ch;color:var(--ink)}
.convo .how{font-size:13px;color:var(--ink-3);margin-top:4px}
details.rubric{border-top:1px solid var(--line);padding-top:12px}
details.rubric summary{cursor:pointer;font:500 13px/1.4 var(--font);color:var(--ink-2);width:fit-content}
details.rubric ul{margin:8px 0 0;padding-left:20px;color:var(--ink-2);font-size:14px}
`;
