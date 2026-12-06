import type { FastifyRequest } from "fastify";
import { BRIDGE_TOKEN_HEADER } from "./doors/bridge-credential.js";
import { webmcpAnnotations } from "./tool-annotations.js";
import { ToolRegistry, type ToolDef } from "./tool-registry.js";
import { toolInputJsonSchema } from "./tool-schema.js";
import type { Toolset } from "./toolsets/toolset.js";
import { toolsetFor, type ToolSource } from "./toolsets/toolsets.js";

export const WEBMCP_SCRIPT_MARKER = 'data-webmcp="bridge"';

/** The global a late-injecting agent sidecar can call once it has installed a modelContext. */
export const WEBMCP_REGISTER_GLOBAL = "__benchmeWebmcpRegister";

/** The global a page calls to take its tools back out of every registry it put them in (and `__benchmeWebmcpRegister` to offer them again). */
export const WEBMCP_UNREGISTER_GLOBAL = "__benchmeWebmcpUnregister";

/**
 * The page's WebMCP bridge for this request, to render before </body>; nothing
 * at all when the request's workspace is not served through the WebMCP door,
 * so a page then names neither the site's /mcp nor a single tool.
 *
 * The bridge carries a token for the browser's bridge cookie, which the site
 * sets on this response when the browser holds none yet (the workspace scope
 * does, see `registerWorkspaceScope`), and every tool call it makes sends the
 * token back. The site counts a call to /mcp as the page's bridge only when
 * the token is the one for the cookie the call carries: see
 * `BridgeCredential`.
 *
 * `page` is the kind of page this is ("search", "checkout" …): given, the
 * bridge registers the tools that fit it (`ToolRegistry.forPage`); left out,
 * every tool, as every page did before pages had kinds.
 *
 * The tools are the ones of the toolset the request's workspace was minted
 * with for this site (`toolsetFor`): a site that publishes several registers,
 * on the same page, the definitions that workspace was minted with, and only
 * those. A workspace minted with a toolset the site does not publish gets no
 * bridge: its pages register nothing.
 */
export function webmcpBridge<C>(req: FastifyRequest, tools: ToolSource<C>, page?: string): string {
  if (!req.bridge || !req.doors.has("webmcp")) return "";
  const set = toolsetFor(tools, req);
  if (!set) return "";
  return bridgeScript(set, req.prefix, req.bridge.issue(), page);
}

/**
 * One tool as the bridge registers it. A tool that says what it is carries its title and its annotations in WebMCP's
 * own words (`webmcpAnnotations`: `readOnlyHint`, `consequentialHint`, `untrustedContentHint`); one that does not is
 * the three fields it always was. MCP's annotations stay MCP's: the page registers none of them. An `envelope`
 * toolset registers all three hints on every tool, false included.
 */
function bridgeEntry<C>(t: ToolDef<C>, explicit: boolean) {
  const annotations = webmcpAnnotations(t, explicit);
  return { name: t.name, description: t.description, inputSchema: toolInputJsonSchema(t), ...(t.title !== undefined ? { title: t.title } : {}), ...(annotations ? { annotations } : {}) };
}

/**
 * WebMCP tools are closures inside the page. This script registers one per
 * catalog entry and bridges `execute` to the app's own `/mcp` (JSON-RPC
 * `tools/call`), so the page surface and the MCP surface can never disagree:
 * both are rendered from `ToolRegistry.list()` (a page of a kind registers
 * the part of it that fits the page, and every tool still answers at /mcp). Every call it makes is a
 * same-origin request, so the browser sends the site's cookies with it (the
 * bridge cookie and, once signed in, the session), and it sends the page's
 * token in BRIDGE_TOKEN_HEADER.
 *
 * The registry is `document.modelContext`: a browser that implements WebMCP
 * keeps a page's tools there, and whatever drives the browser reads them from
 * it. `navigator.modelContext` is the older name of the same thing, kept by
 * browsers as an alias and still the only one some injected stand-ins install.
 * So the page registers on `document.modelContext` first, and on
 * `navigator.modelContext` only when that is a DIFFERENT object: one registry
 * under both names is registered on once; a registry that refuses a name it
 * already holds (two names over one backing store) costs that tool a console
 * warning, never the rest of the tools.
 *
 * Each tool is registered with an abort signal (`registerTool(tool, { signal })`),
 * which is how WebMCP takes a tool back: `window.__benchmeWebmcpUnregister()`
 * aborts it, and every tool this page registered leaves every registry that
 * honours the signal (one that predates it is asked by name, `unregisterTool`,
 * or through the handle its `registerTool` returned). After it, `register()`
 * offers them again. A registry whose `registerTool` takes no second argument
 * ignores it.
 *
 * Registration is a FUNCTION, not a parse-time side effect, because the agent
 * that provides `navigator.modelContext` usually injects it AFTER the page
 * parses: a one-shot attempt at parse time silently registered nothing and
 * never tried again. So it runs immediately, again on `DOMContentLoaded`, and
 * on demand via `window.__benchmeWebmcpRegister()` — remembering each context
 * it already registered on, so the three paths together still register each
 * tool exactly once per context, and a context that appears late (a shim
 * injected after parse) still gets its tools. `document` and `navigator` are
 * read defensively: a non-browser runtime must be a no-op, never a
 * ReferenceError that kills the rest of the page's scripts.
 *
 * What a tool's `execute` resolves to is the toolset's way of answering
 * (`Toolset.serving`): the JSON text the site answered, as ever, for a
 * `described` set; for an `envelope` set the JSON itself, a refusal's
 * `{ error: { … } }` included, which is what a page that implemented its
 * tools in its own script would hand the browser.
 */
export function bridgeScript<C>(tools: ToolRegistry<C> | Pick<Toolset<C>, "tools" | "serving">, prefix: string, token: string, page?: string): string {
  const set = tools instanceof ToolRegistry ? { tools, serving: "described" as const } : tools;
  const envelope = set.serving === "envelope";
  const catalog = (page === undefined ? set.tools.list() : set.tools.forPage(page)).map((tool) => bridgeEntry(tool, envelope));
  const json = JSON.stringify({ endpoint: `${prefix}/mcp`, token, tools: catalog }).replace(/<\//g, "<\\/");
  // What `execute` resolves to. For a `described` set the script is, to the byte, the one every page has carried.
  const text = "c&&c[0]&&c[0].text?c[0].text:JSON.stringify(body.result||body.error)";
  const answer = envelope ? `var out=${text};try{return JSON.parse(out)}catch(e){return out}` : `return ${text}`;
  return `<script ${WEBMCP_SCRIPT_MARKER}>(function(){var cfg=${json};var seq=0;var done=[];var kept=[];var ac=null;
function call(name,args){return fetch(cfg.endpoint,{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json","accept":"application/json, text/event-stream","${BRIDGE_TOKEN_HEADER}":cfg.token},body:JSON.stringify({jsonrpc:"2.0",id:++seq,method:"tools/call",params:{name:name,arguments:args||{}}})}).then(function(r){return r.text()}).then(function(t){var line=t.split("\\n").filter(function(l){return l.indexOf("data:")===0}).pop();var body=JSON.parse(line?line.slice(5):t);var c=body.result&&body.result.content;${answer}})}
function contexts(){var out=[];if(typeof document!=="undefined"&&document&&document.modelContext)out.push(document.modelContext);if(typeof navigator!=="undefined"&&navigator&&navigator.modelContext&&out.indexOf(navigator.modelContext)<0)out.push(navigator.modelContext);return out.filter(function(mc){return typeof mc.registerTool==="function"})}
function register(){contexts().forEach(function(mc){if(done.indexOf(mc)>=0)return;done.push(mc);if(!ac&&typeof AbortController!=="undefined")ac=new AbortController();
cfg.tools.forEach(function(t){try{var d={name:t.name,description:t.description,inputSchema:t.inputSchema,execute:function(a){return call(t.name,a)}};if(t.title)d.title=t.title;if(t.annotations)d.annotations=t.annotations;kept.push([mc,t.name,ac?mc.registerTool(d,{signal:ac.signal}):mc.registerTool(d)])}catch(e){if(typeof console!=="undefined")console.warn("webmcp: "+t.name+" not registered: "+e)}})});return done.length>0}
function unregister(){var was=kept;if(ac)ac.abort();ac=null;kept=[];done=[];was.forEach(function(k){try{if(k[2]&&typeof k[2].unregister==="function")k[2].unregister();else if(typeof k[0].unregisterTool==="function")k[0].unregisterTool(k[1])}catch(e){}})}
if(typeof window!=="undefined"){window.${WEBMCP_REGISTER_GLOBAL}=register;window.${WEBMCP_UNREGISTER_GLOBAL}=unregister}
register();
if(typeof document!=="undefined"&&document.addEventListener)document.addEventListener("DOMContentLoaded",register);})();</script>`;
}
