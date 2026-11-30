/**
 * The sites' WebMCP door, driven without a browser, the way a page offers it
 * (packages/site-kit/src/webmcp.ts): a page a site renders carries a bridge
 * script whose configuration names the endpoint, a token, and the tools THAT
 * page registers; the site sets a bridge cookie with the page; and a call the
 * bridge makes goes to the endpoint with the cookie and the token, which is
 * what makes the site count it as `webmcp` and not as a direct MCP client.
 *
 * This driver does exactly what the script does, and no more: it fetches the
 * page a person would be on to make a call, reads the bridge's configuration
 * out of it, refuses a call whose tool that page does not register, and
 * otherwise posts the call with the page's own cookie jar and token. It signs
 * in through the bridge's `sign_in`, as an agent in a page would.
 *
 * What it does not prove: that the script registers its tools on a browser's
 * `navigator.modelContext`. No browser runs here; that is the script's own
 * test (packages/site-kit/src/webmcp.test.ts).
 *
 *   bridgeDriver(live, ws, { pageFor }) → { door, call(site, name, args, persona, entry) }
 *
 * `pageFor(call, { run })` is the site module's: the path of the page a call
 * is made from ("/", "/stays/<id>", "/account"), on the site.
 */
import { INBOX } from "../intent-corpus/cuj2/table.mjs";

const BRIDGE_HEADER = "x-benchme-bridge";
const BRIDGE_SCRIPT = /<script data-webmcp="bridge">\(function\(\)\{var cfg=(\{.*?\});var seq=0;/s;

/** A browser's cookies for one site: what its responses set, sent back with every request. */
class CookieJar {
  #cookies = new Map();
  take(res) {
    for (const line of res.headers.getSetCookie()) {
      const [pair] = line.split(";");
      const at = pair.indexOf("=");
      this.#cookies.set(pair.slice(0, at).trim(), pair.slice(at + 1).trim());
    }
  }
  list() {
    return [...this.#cookies].map(([name, value]) => `${name}=${value}`);
  }
}

/** The bridge's configuration in a page's HTML: `{ endpoint, token, tools }`, or why the page has none. */
export function bridgeIn(html, where) {
  const found = BRIDGE_SCRIPT.exec(html);
  if (!found) throw new Error(`${where} carries no WebMCP bridge: the workspace is not served through that door, or the page registers nothing`);
  return JSON.parse(found[1]);
}

export function bridgeDriver(live, ws, { pageFor }) {
  const browsers = new Map();
  const said = (text) => {
    const line = text.split("\n").filter((l) => l.startsWith("data:")).pop();
    const message = JSON.parse(line ? line.slice(5) : text);
    if (message.error) throw new Error(JSON.stringify(message.error).slice(0, 300));
    let body = null;
    try {
      body = JSON.parse(message.result.content?.[0]?.text ?? "null");
    } catch {
      body = message.result.content?.[0]?.text ?? null;
    }
    return message.result.isError ? { ok: false, code: body?.error ?? null, body } : { ok: true, result: body };
  };

  /** Opens a page of a site in a persona's browser, and answers its bridge. */
  async function open(site, path, jar) {
    const url = live.appUrl(ws, site, path);
    const res = await live.http("GET", url, { cookies: jar.list() });
    if (!res.ok) throw new Error(`the page ${site}${path} answered ${res.status}`);
    jar.take(res);
    return bridgeIn(await res.text(), `the page ${site}${path}`);
  }

  /** One call through a page's bridge: only a tool the page registers, with the page's token and the browser's cookies. */
  async function through(site, path, name, args, jar) {
    const bridge = await open(site, path, jar);
    if (!bridge.tools.some((t) => t.name === name)) throw new Error(`the page ${site}${path} does not register ${name} (it registers ${bridge.tools.map((t) => t.name).join(", ")})`);
    const res = await live.http("POST", new URL(bridge.endpoint, live.base).href, {
      body: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } },
      cookies: jar.list(),
      headers: { accept: "application/json, text/event-stream", [BRIDGE_HEADER]: bridge.token },
    });
    jar.take(res);
    if (!res.ok) throw new Error(`${name} through the page ${site}${path} answered ${res.status}`);
    return said(await res.text());
  }

  return {
    door: "webmcp",
    async call(site, name, args, persona, entry) {
      // The inbox is its own app, read as an agent with tools reads it.
      if (site === INBOX.app) {
        const { result } = await live.mcp(ws, site, "tools/call", { name, arguments: args });
        return { ok: !result.isError, result: JSON.parse(result.content[0].text) };
      }
      const key = `${site} ${persona.id}`;
      if (!browsers.has(key)) {
        browsers.set(
          key,
          (async () => {
            const jar = new CookieJar();
            if (persona.accounts.includes(site)) {
              const signedIn = await through(site, "/", "sign_in", { email: persona.email, password: persona.password }, jar);
              if (!signedIn.ok) throw new Error(`${persona.id} cannot sign in through ${site}'s pages: ${JSON.stringify(signedIn.body).slice(0, 200)}`);
            }
            return jar;
          })(),
        );
      }
      return through(site, pageFor(entry.call, { args }) ?? "/", name, args, await browsers.get(key));
    },
  };
}
