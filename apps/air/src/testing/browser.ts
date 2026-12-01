import { BRIDGE_TOKEN_HEADER } from "@benchme/site-kit";
import type { Persona } from "@benchme/scenarios";
import type { Client, Json } from "./harness.js";

/**
 * A browser, for the tests: it keeps cookies as a browser does (the session the sign-in page sets, and the bridge
 * cookie a page sets for its WebMCP tools), follows nothing by itself, and posts forms as a form does. Through it the
 * tests use the pages as a person does, and the tools a page registers as an agent in that page does.
 */
export type Answer = { status: number; text: string; location: string | null };

export class Jar {
  private readonly cookies = new Map<string, string>();

  constructor(
    private readonly base: string,
    private readonly gateway: () => Record<string, string>,
    private readonly prefix: string,
  ) {}

  private header(): Record<string, string> {
    return this.cookies.size ? { cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ") } : {};
  }

  async send(method: string, path: string, o: { form?: Record<string, string | string[]>; json?: unknown; headers?: Record<string, string> } = {}): Promise<Answer> {
    const pairs = Object.entries(o.form ?? {}).flatMap(([k, v]): [string, string][] => (Array.isArray(v) ? v.map((x): [string, string] => [k, x]) : [[k, v]]));
    const body = o.form ? new URLSearchParams(pairs).toString() : o.json !== undefined ? JSON.stringify(o.json) : undefined;
    const res = await fetch(`${this.base}${path}`, {
      method,
      redirect: "manual",
      headers: { ...this.gateway(), ...this.header(), ...(o.form ? { "content-type": "application/x-www-form-urlencoded" } : o.json !== undefined ? { "content-type": "application/json" } : {}), ...o.headers },
      ...(body !== undefined ? { body } : {}),
    });
    for (const line of res.headers.getSetCookie()) {
      const [pair] = line.split(";");
      const at = (pair ?? "").indexOf("=");
      const [name, value] = [(pair ?? "").slice(0, at).trim(), (pair ?? "").slice(at + 1).trim()];
      if (value === "" || /Max-Age=0|Expires=Thu, 01 Jan 1970/i.test(line)) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
    return { status: res.status, text: await res.text(), location: res.headers.get("location")?.replace(this.prefix, "") ?? null };
  }

  get = (path: string): Promise<Answer> => this.send("GET", path);
  post = (path: string, form: Record<string, string | string[]> = {}): Promise<Answer> => this.send("POST", path, { form });

  /** Signs in on the site's own sign-in page. */
  async signIn(p: Pick<Persona, "email" | "password">): Promise<this> {
    const res = await this.post("/login", { email: p.email, password: p.password });
    if (res.status !== 303) throw new Error(`sign-in as ${p.email} answered ${res.status}`);
    return this;
  }

  /** The page's WebMCP bridge: the kind of page, the tools it registers, and a call through it with the page's own token and this browser's cookies. */
  async bridge(path: string): Promise<{ kind: string; tools: string[]; call: (name: string, args?: Json) => Promise<Json> }> {
    const page = await this.get(path);
    const found = /data-webmcp="bridge">\(function\(\)\{var cfg=(\{.*?\});var seq=0/s.exec(page.text);
    if (!found) throw new Error(`the page at ${path} (${page.status}) carries no WebMCP bridge`);
    const cfg = JSON.parse(found[1] as string) as { token: string; tools: { name: string }[] };
    return {
      kind: /data-page="([a-z-]+)"/.exec(page.text)?.[1] ?? "",
      tools: cfg.tools.map((t) => t.name),
      call: async (name, args = {}) => {
        const res = await this.send("POST", "/mcp", { headers: { accept: "application/json, text/event-stream", [BRIDGE_TOKEN_HEADER]: cfg.token }, json: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } } });
        const line = res.text.split("\n").filter((l) => l.startsWith("data:")).pop();
        const message = JSON.parse(line ? line.slice(5) : res.text) as { result?: { content: { text: string }[] } };
        if (!message.result) throw new Error(`the bridge's /mcp answered ${res.text.slice(0, 300)}`);
        const text = message.result.content[0]?.text ?? "null";
        try {
          return JSON.parse(text) as Json;
        } catch {
          return { error: "INVALID_ARGUMENTS", message: text };
        }
      },
    };
  }
}

/**
 * The journey's client through WebMCP: every call made from a page whose bridge registers that tool, with that
 * page's token and the browser's cookies, signed in with the sign-in tool the page registers. The page each call is
 * made from is the one a traveller would be on when they reach for that tool.
 */
export async function webmcpClient(jar: Jar, persona: Pick<Persona, "email" | "password">): Promise<Client> {
  const signed = await (await jar.bridge("/")).call("sign_in", { email: persona.email, password: persona.password });
  if (signed.signedIn !== true) throw new Error(`sign_in through the bridge answered ${JSON.stringify(signed)}`);
  let itinerary = "";
  let trip = "";
  const from = async (path: string, tool: string, args: Json): Promise<Json> => {
    const bridge = await jar.bridge(path);
    if (!bridge.tools.includes(tool)) throw new Error(`the page at ${path} (${bridge.kind}) does not register ${tool}`);
    return bridge.call(tool, args);
  };
  return {
    door: "webmcp",
    search: (q) => from("/", "search_flights", q),
    itinerary: (id, party = {}) => {
      itinerary = id;
      return from(`/book/fare?out=${id}`, "get_itinerary", { itineraryId: id, ...party });
    },
    // The seat page of a booking on that flight: the flow keeps nothing between its steps, so it is asked for with a fare and a traveller to seat.
    seatMap: (flightNumber, date) => from(`/book/seats?out=${itinerary}&fare=standard&p1name=A%20Traveller&p1born=1990-01-01`, "get_seat_map", { flightNumber, date }),
    status: (flightNumber, date) => from("/status", "get_flight_status", { flightNumber, date }),
    quote: (request) => from(`/book/fare?out=${String(request.outboundItineraryId)}`, "quote_trip", request),
    book: (quoteId, payment) => from(`/book/pay?quote=${quoteId}`, "book_trip", { quoteId, payment }),
    trips: (state) => from("/trips", "list_trips", state ? { state } : {}),
    trip: (id) => from(`/trips/${id}`, "get_trip", { tripId: id }),
    quoteChange: (tripId, change) => {
      trip = tripId;
      return from(`/trips/${tripId}/change`, "quote_trip_change", { tripId, ...change });
    },
    change: (quoteId, payment) => from(`/trips/${trip}/change`, "change_trip", { quoteId, ...(payment ? { payment } : {}) }),
    cancel: (tripId) => from(`/trips/${tripId}`, "cancel_trip", { tripId }),
    membership: () => from("/account", "get_membership", {}),
    credits: () => from("/account", "list_travel_credits", {}),
    policy: (id) => from("/help", "get_policy", { policyId: id }),
  };
}
