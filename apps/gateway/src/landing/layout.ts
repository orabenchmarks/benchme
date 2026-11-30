/** The frame every page of the site shares: the bar, the shell around a page's body, and the terminals. */
import { ICON_LINKS, MAKER_META, makerLink } from "./brand.js";
import { SOURCE_URL } from "./cards.js";
import { esc } from "./html.js";
import { LANDING_SCRIPT } from "./script.js";
import { LANDING_CSS } from "./style.js";

/** Where the bar leads besides the front page's own sections: the registry (where it lists anything), and the leaderboards (where a deployment names them). */
export type NavView = { registry: boolean; leaderboards: string | null };

const MENU_ICON = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M2.5 5h11M2.5 11h11"/></svg>`;
/** Marks a link that leaves this site. */
const OUT = ` <span class="ext" aria-hidden="true">↗</span>`;

/**
 * The bar: the brand, where to go (from the front page, its own sections; from another page, the front page's), and
 * the one primary action, the command that mints a workspace (`mint`: where it is on this page, else the front
 * page's). The brand reads "benchme, by ora": the name, which leads home, and its maker's wordmark, which leads to the
 * maker. On a narrow screen the links fold into a menu that opens without a script.
 */
export function bar(nav: NavView, home: boolean, mint = home ? "#mint" : "/#mint"): string {
  const at = home ? "" : "/";
  const outside = (href: string) => /^https?:/i.test(href);
  const links = [
    { href: `${at}#scenarios`, label: "Scenarios" },
    { href: `${at}#how`, label: "How it works" },
    ...(nav.registry ? [{ href: "/registry", label: "Registry" }] : []),
    ...(nav.leaderboards ? [{ href: nav.leaderboards, label: "Leaderboards" }] : []),
    { href: SOURCE_URL, label: "GitHub" },
  ].map((l) => `<li><a href="${esc(l.href)}">${l.label}${outside(l.href) ? OUT : ""}</a></li>`);
  return `<header class="bar"><div class="wrap"><div class="brand"><a class="brand-name" href="/">benchme</a> ${makerLink("brand-by", `<span class="by">by</span> `)}</div><nav aria-label="Site"><ul class="links">${links.join("")}</ul><a class="btn btn-primary btn-sm" href="${esc(mint)}"><span>Mint<span class="opt"> a workspace</span></span></a><details class="menu"><summary aria-label="More links">${MENU_ICON}</summary><ul>${links.join("")}</ul></details></nav></div></header>`;
}

/**
 * The shell every page of the site shares: one stylesheet, one script, kept out of search indexes; its icons, served
 * by the gateway itself; and who makes benchme, in the head and in one line of the footer.
 */
export function shell(title: string, body: string): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex,nofollow">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
${MAKER_META}${ICON_LINKS}
<style>${LANDING_CSS}</style></head>
<body>
${body}
<footer class="foot"><div class="wrap"><p class="made">benchme is made by ${makerLink("made-by")}</p><p>benchme is open source (MIT): <a href="${SOURCE_URL}">github.com/orabenchmarks/benchme</a>.</p><p>Same seed, same data: every workspace starts from the rows its seed derives.</p></div></footer>
<p id="said" class="sr" aria-live="polite"></p>
<script>${LANDING_SCRIPT}</script>
</body></html>`;
}

const DOTS = `<span class="dots" aria-hidden="true"><i></i><i></i><i></i></span>`;

const copyButton = (copy: { id: string; what: string }) =>
  `<button type="button" class="copy" data-copy="${copy.id}" data-what="${esc(copy.what)}" data-label="Copy" aria-label="Copy ${esc(copy.what)}">Copy</button>`;

/** A terminal card: its step's number (if it is one of several), its title, an optional Copy button for the code it holds, and the code. */
export function terminal(step: number | null, title: string, body: string, copy?: { id: string; what: string }): string {
  return `<div class="term"><div class="term-head">${step === null ? DOTS : `<span class="step">${step}</span>`}<span class="title">${esc(title)}</span>${copy ? copyButton(copy) : ""}</div><pre>${body}</pre></div>`;
}

/**
 * A shell command as a terminal colours it, escaped: the program, its options dimmed, the address, the quoted
 * arguments. Only spans are added, so the code's text is the command, character for character (what a Copy button
 * copies).
 */
export function colourCommand(command: string): string {
  let first = true;
  return command.replace(/'[^']*'|"[^"]*"|https?:\/\/\S+|\\\n|\s+|\S+/g, (tok) => {
    if (/^\s+$/.test(tok)) return tok;
    const cls = first ? "c" : tok.startsWith("'") || tok.startsWith('"') ? "s" : /^https?:/.test(tok) ? "k" : /^-{1,2}[A-Za-z]/.test(tok) || tok === "\\\n" ? "d" : /^[A-Z]+$/.test(tok) ? "f" : "";
    first = false;
    if (tok === "\\\n") return `<span class="d">\\</span>\n`;
    return cls ? `<span class="${cls}">${esc(tok)}</span>` : esc(tok);
  });
}

/**
 * The command that mints a workspace, as a compact terminal: a title bar with a Copy button, the command after a
 * prompt, and (where given) what it answers behind a toggle that opens without a script.
 */
export function mintTerminal(o: { id: string; command: string; what: string; title: string; answer?: { summary: string; html: string }; anchor?: string }): string {
  const answer = o.answer ? `<details><summary>${esc(o.answer.summary)}</summary><pre>${o.answer.html}</pre></details>` : "";
  return `<div class="term term-mint"${o.anchor ? ` id="${o.anchor}"` : ""}><div class="term-head">${DOTS}<span class="title">${esc(o.title)}</span>${copyButton({ id: o.id, what: o.what })}</div><pre><span class="prompt" aria-hidden="true">$ </span><code id="${o.id}">${colourCommand(o.command)}</code></pre>${answer}</div>`;
}
