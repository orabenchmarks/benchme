import { AGENTS_CSS } from "./agents.js";
import { APPS_CSS } from "./apps/style.js";
import { FONT_FACES } from "./page-files.js";
import { SCENARIO_PAGE_CSS } from "./scenario-style.js";
import { SECTIONS_CSS } from "./sections/style.js";

/**
 * The style of the front page and the scenario pages, inline: nothing is fetched from another host but the two
 * typefaces, which the gateway serves itself (page-files.ts). One set of colour tokens, light and dark; the terminal
 * stays dark in both, like a terminal.
 *
 * The neutrals are ora's, benchme's maker: warm paper (#F9F7F2, cards on #FCFBF8) under near-black ink (#1A1A1A) in
 * light, warm coal under cream ink in dark, and ink itself as the accent (ora's emphasis is the inversion, never a
 * hue). What is left in colour is data: a site's tile and picture, a door, a task's level, the terminal's syntax.
 *
 * The type is set on one scale: a display size for the first screen's headline (regular weight, tight, its last
 * beat in full ink), a section size for each section's title, a calm body, and mono micro-labels for what names a
 * part. Sections are hairline-ruled and widely spaced; every grid draws its dividers with its own gap.
 */
export const BASE_CSS = `
:root{
--bg:#f9f7f2;--bg-2:#ede9dd;--surface:#fcfbf8;--panel:#fdfcfa;--ink:#1a1a1a;--ink-2:#46433d;--ink-3:#5c5953;--ink-4:#8b867b;--line:#e3dfcf;--line-2:#d3cdba;
--accent:#1a1a1a;--accent-2:#46433d;--accent-soft:#ede9dd;--focus:#1a1a1a;
--term:#1c1b18;--term-2:#262420;--term-edge:#1c1b18;--term-ink:#f3efe4;--term-dim:#8f8a7e;--term-chip:#3a362f;--term-key:#9ccbff;--term-str:#b4e0a6;--term-num:#f3c47e;--term-fn:#e7b8ff;
--a0:#2a78d6;--a1:#eb6834;--a2:#1baf7a;--a3:#d9950a;--a4:#d9578b;--a5:#6250d6;
--door-page:#e8930c;--door-rest:#13a396;--door-mcp:#5b5be6;--door-webmcp:#a04be8;
--ok:#1a8f5c;--ok-soft:#e3f1e8;
--easy:#1a8f5c;--medium:#2a78d6;--hard:#c4600f;--very-hard:#b2321f;--impossible:#5b5f6b;
--font:"Inter",ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;
--mono:"JetBrains Mono",ui-monospace,SFMono-Regular,"SF Mono",Menlo,Consolas,"Liberation Mono",monospace;
--radius:14px;--radius-sm:10px;
--shadow:0 1px 2px rgb(26 26 26/.04),0 8px 24px rgb(26 26 26/.05);
--shadow-lg:0 1px 2px rgb(26 26 26/.05),0 24px 48px -16px rgb(26 26 26/.16);
--display:clamp(42px,5.4vw,78px);--h2:clamp(30px,3.6vw,48px)}
@media (prefers-color-scheme:dark){:root{
--bg:#1b1815;--bg-2:#2a2723;--surface:#221f1c;--panel:#201d1a;--ink:#f7f2e5;--ink-2:#c9c4b5;--ink-3:#a6a192;--ink-4:#7f7a6e;--line:#34302a;--line-2:#48433b;
--accent:#f7f2e5;--accent-2:#c2bdae;--accent-soft:#2f2c28;--focus:#f7f2e5;
--term:#0f0e0c;--term-2:#171513;--term-edge:#34302a;
--a0:#3987e5;--a1:#d95926;--a2:#199e70;--a3:#c98500;--a4:#d55181;--a5:#9085e9;
--ok:#3fbf86;--ok-soft:#1d3327;
--easy:#3fbf86;--medium:#5b9cf0;--hard:#e58a3c;--very-hard:#ef6b55;--impossible:#9aa0ad;
--shadow:0 1px 2px rgb(0 0 0/.3),0 8px 24px rgb(0 0 0/.25);--shadow-lg:0 1px 2px rgb(0 0 0/.4),0 24px 48px -16px rgb(0 0 0/.55);color-scheme:dark}}
*{box-sizing:border-box}
[hidden]{display:none!important}
html{-webkit-text-size-adjust:100%;scroll-padding-top:84px;text-rendering:optimizeLegibility}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.6 var(--font);font-feature-settings:"cv11","ss03";-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale}
a{color:var(--accent)}a:hover{color:var(--accent-2)}
:focus-visible{outline:2px solid var(--focus);outline-offset:3px;border-radius:6px}
::selection{background:color-mix(in srgb,var(--ink) 14%,transparent)}
code,kbd,pre{font-family:var(--mono);font-feature-settings:normal}
kbd{font:600 12px/1 var(--mono);border:1px solid var(--line);border-bottom-width:2px;border-radius:5px;padding:2px 5px;background:var(--surface);color:var(--ink)}
.wrap{max-width:1248px;margin:0 auto;padding-left:max(16px,env(safe-area-inset-left,0px));padding-right:max(16px,env(safe-area-inset-right,0px))}
@media (min-width:640px){.wrap{padding-left:32px;padding-right:32px}}
.skip{position:absolute;left:-999px;top:8px}.skip:focus{left:12px;z-index:60;background:var(--surface);padding:6px 10px}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
/* micro-labels and section heads */
.eyebrow,.label{font:500 11.5px/1.2 var(--mono);letter-spacing:.14em;text-transform:uppercase;color:var(--ink-3);margin:0}
.eyebrow{display:inline-flex;align-items:center;gap:10px;margin-bottom:20px}
.eyebrow::before{content:"";width:6px;height:6px;border-radius:50%;background:currentColor;flex:none}
.eyebrow code{text-transform:none;letter-spacing:0;font-size:12.5px;color:var(--ink)}
h1,h2,h3{margin:0;font-family:var(--font);text-wrap:balance}
h1{font-weight:500;font-size:var(--display);line-height:1;letter-spacing:-.045em}
h2{font-weight:500;font-size:var(--h2);line-height:1.04;letter-spacing:-.035em}
h2 .mute,h1 .mute{color:var(--ink-4)}
p{text-wrap:pretty}
section#how,#doors,#sites,#scenarios{border-top:1px solid var(--line)}
.section-lede{font-size:17px;line-height:1.6;color:var(--ink-3);margin:18px 0 0;max-width:40em}
.lede code,.section-lede code,.next code,.empty code,.hint code,.line code{font-size:.86em;background:var(--bg-2);color:var(--ink);border-radius:5px;padding:.12em .38em;overflow-wrap:anywhere}
/* buttons: solid ink for the one primary action in a view, a hairline for every other */
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:44px;padding:0 20px;border-radius:9px;border:1px solid transparent;font:500 15px/1 var(--font);letter-spacing:-.01em;text-decoration:none;white-space:nowrap;cursor:pointer;transition:background-color .15s,border-color .15s,color .15s}
.btn-primary{background:var(--ink);color:var(--bg)}.btn-primary:hover{background:var(--ink-2);color:var(--bg)}
.btn-line{border-color:var(--line-2);color:var(--ink);background:transparent}.btn-line:hover{border-color:var(--ink-4);background:var(--surface);color:var(--ink)}
.btn-sm{height:34px;padding:0 14px;font-size:14px;border-radius:8px}
.btn .arr{transition:transform .15s}.btn:hover .arr{transform:translateX(2px)}
/* the bar */
.bar{position:sticky;top:0;z-index:50;background:var(--bg);background:color-mix(in srgb,var(--bg) 84%,transparent);-webkit-backdrop-filter:saturate(1.5) blur(14px);backdrop-filter:saturate(1.5) blur(14px);border-bottom:1px solid var(--line)}
.bar .wrap{display:flex;align-items:center;gap:20px;height:60px}
.brand{display:inline-flex;align-items:baseline;gap:10px;flex:none}
.brand-name{font:650 19px/1 var(--font);letter-spacing:-.035em;color:var(--ink);text-decoration:none}
.brand-name:hover{color:var(--ink)}
.brand-by{display:inline-flex;align-items:baseline;gap:6px;font:500 13px/1 var(--font);color:var(--ink-3);text-decoration:none}
.brand-by:hover{color:var(--ink)}
/* ora's wordmark: its letters are all x-height, so it sits on the baseline at about the x-height of the name beside it */
.ora-wordmark{display:inline-block;height:.8em;width:auto;flex:none;vertical-align:baseline}
.brand-by .ora-wordmark{height:12.5px;color:var(--ink)}
.bar nav{margin-left:auto;display:flex;align-items:center;gap:22px}
.bar .links{display:flex;align-items:center;gap:26px;list-style:none;margin:0;padding:0}
.bar .links a{color:var(--ink-3);text-decoration:none;font:450 14.5px/1 var(--font);white-space:nowrap}.bar .links a:hover{color:var(--ink)}
.bar .ext{font-size:.85em;opacity:.7}
.menu{position:relative;display:none}
.menu summary{list-style:none;display:inline-grid;place-items:center;width:38px;height:34px;border:1px solid var(--line-2);border-radius:8px;cursor:pointer;color:var(--ink)}
.menu summary::-webkit-details-marker{display:none}
.menu summary svg{width:16px;height:16px}
.menu ul{position:absolute;right:0;top:calc(100% + 8px);min-width:200px;list-style:none;margin:0;padding:6px;background:var(--surface);border:1px solid var(--line);border-radius:12px;box-shadow:var(--shadow-lg)}
.menu li a{display:block;padding:10px 12px;border-radius:8px;color:var(--ink);text-decoration:none;font-size:15px}.menu li a:hover{background:var(--bg-2)}
@media (max-width:1023px){.bar .links{display:none}.menu{display:block}.bar nav{gap:10px}}
@media (max-width:420px){.bar .opt{display:none}.bar .wrap{gap:12px}.brand{gap:8px}}
/* the footer */
footer.foot{border-top:1px solid var(--line);padding-block:40px 56px;color:var(--ink-3);font-size:14px}
footer.foot .wrap{display:flex;gap:10px 28px;flex-wrap:wrap;justify-content:space-between}
footer.foot p{margin:0}
footer.foot .made{flex-basis:100%;font-size:15px;color:var(--ink-2)}
footer.foot a{color:var(--ink-2)}footer.foot a:hover{color:var(--ink)}
.made-by{display:inline-block;margin-left:.2em;color:var(--ink);text-decoration:none}
.made-by .ora-wordmark{height:11px}
`;

/** The terminal: dark in both themes, with a title bar, a copy button, and the answer it gave behind a toggle. */
export const TERM_CSS = `
.term{background:var(--term);color:var(--term-ink);border:1px solid var(--term-edge);border-radius:var(--radius);box-shadow:var(--shadow-lg);overflow:hidden;text-align:left}
.term-head{display:flex;align-items:center;gap:12px;height:44px;padding:0 8px 0 14px;border-bottom:1px solid rgb(255 255 255/.06);font:500 12.5px/1 var(--font);color:var(--term-dim)}
.term-head .dots{display:inline-flex;gap:6px;flex:none}.term-head .dots i{width:10px;height:10px;border-radius:50%;background:#3b3833}
.term-head .title{color:var(--term-dim);letter-spacing:.01em;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.term-head .step{display:inline-grid;place-items:center;width:20px;height:20px;border-radius:50%;background:var(--term-chip);color:var(--term-ink);font:700 11px/1 var(--mono);flex:none}
.term pre{margin:0;padding:16px 18px 18px;overflow-x:auto;font-size:13px;line-height:1.7;white-space:pre;color:var(--term-ink)}
.term .prompt{color:var(--term-dim);user-select:none}
.term-mint pre{white-space:pre-wrap;overflow-wrap:anywhere;font-size:12.5px}
.term .k{color:var(--term-key)}.term .s{color:var(--term-str)}.term .n{color:var(--term-num)}.term .d{color:var(--term-dim)}.term .f{color:var(--term-fn)}.term .c{color:var(--term-ink);font-weight:600}
@media (max-width:640px){.term pre{white-space:pre-wrap;overflow-wrap:anywhere;font-size:12.5px;padding:14px 14px 16px}}
.copy{margin-left:auto;display:inline-flex;align-items:center;gap:6px;font:500 12.5px/1 var(--font);color:var(--term-ink);background:rgb(255 255 255/.08);border:1px solid rgb(255 255 255/.1);border-radius:7px;height:28px;padding:0 10px;cursor:pointer}
.copy:hover{background:rgb(255 255 255/.14)}
.copy.light{color:var(--ink);background:var(--surface);border-color:var(--line-2)}.copy.light:hover{background:var(--bg-2)}
.term details{border-top:1px solid rgb(255 255 255/.06)}
.term summary{display:flex;align-items:center;gap:10px;padding:12px 18px;cursor:pointer;font:500 12.5px/1.3 var(--font);color:var(--term-dim);list-style:none}
.term summary::-webkit-details-marker{display:none}
.term summary::before{content:"";width:6px;height:6px;border-right:1.5px solid currentColor;border-bottom:1.5px solid currentColor;transform:rotate(-45deg);transition:transform .15s;flex:none}
.term details[open] summary::before{transform:rotate(45deg)}
.term summary:hover{color:var(--term-ink)}
.term details pre{padding-top:0}
.term+.term{margin-top:12px}
.next{margin:16px 0 0;color:var(--ink-2);font-size:15px}
.next b{color:var(--ink)}
`;

export const LANDING_CSS = `${FONT_FACES}
${BASE_CSS}${TERM_CSS}${SECTIONS_CSS}${SCENARIO_PAGE_CSS}${APPS_CSS}${AGENTS_CSS}`;
