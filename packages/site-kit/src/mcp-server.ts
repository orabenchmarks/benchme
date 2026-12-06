import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { isInitializeRequest } from "@modelcontextprotocol/sdk/types.js";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { refusalBody, refusalOf } from "./refusal.js";
import { toolAnnotations } from "./tool-annotations.js";
import { isDescribed, type ToolDef } from "./tool-registry.js";
import { serveEnvelope } from "./toolsets/envelope-serving.js";
import type { Toolset } from "./toolsets/toolset.js";
import { toolsetFor, type ToolSource } from "./toolsets/toolsets.js";

export { DomainError } from "./domain-error.js";

export type McpDeps<C> = {
  serverName: string;
  version: string;
  /** The site's tools: its one registry, or the toolsets it publishes, of which each request is served its workspace's. */
  tools: ToolSource<C>;
  /** Build the tool context for one request's workspace. `prefix` is the gateway-forwarded `req.prefix` (existing callers that only take `workspaceId` still type-check and simply ignore it). */
  context: (workspaceId: string, prefix: string) => C;
  /** Register anything beyond tools (resources, prompts) — run after the tool loop. */
  extras?: (server: McpServer, ctx: C) => void;
  /**
   * For a site whose tools sign in (`Doors.withSignIn`): hand each client a
   * session id when it initializes, which it then repeats on every request and
   * a sign-in is kept under, and answer a page's bridge in one JSON body so
   * the answer can carry the browser's session cookie. The server stays
   * stateless either way: the id is a name, held nowhere here.
   */
  sessions?: boolean;
};

/** An MCP session's id, told apart at a glance from a site's own session tokens. */
export const newMcpSessionId = (): string => `mcp-${randomUUID()}`;

/**
 * A fresh MCP server bound to one workspace (stateless per request), serving the site's tools: its one registry, or
 * the default of the toolsets it publishes. What a request is served is `buildToolsetServer`, with its own toolset.
 */
export function buildMcpServer<C>(d: Pick<McpDeps<C>, "serverName" | "version" | "extras" | "tools">, ctx: C): McpServer {
  return buildToolsetServer(d, toolsetFor(d.tools, { toolset: null }) as Toolset<C>, ctx);
}

/**
 * A fresh MCP server serving one toolset, in the way the set is served (`Toolset.serving`): what a request gets,
 * with the toolset its workspace was minted with for this site (`toolsetFor`).
 */
export function buildToolsetServer<C>(d: Pick<McpDeps<C>, "serverName" | "version" | "extras">, set: Toolset<C>, ctx: C, onFault?: (err: unknown, tool: string) => void): McpServer {
  const server = new McpServer({ name: d.serverName, version: d.version });
  SERVINGS[set.serving](server, set, ctx, onFault);
  d.extras?.(server, ctx);
  return server;
}

/** How a toolset's tools are put on an MCP server, by the way the set is served: a registry, so a new way is a new entry. */
const SERVINGS: { [K in Toolset<unknown>["serving"]]: <C>(server: McpServer, set: Toolset<C>, ctx: C, onFault?: (err: unknown, tool: string) => void) => void } = {
  described: (server, set, ctx) => {
    for (const tool of set.tools.list()) {
      if (isDescribed(tool)) registerDescribed(server, tool, ctx);
      else registerBare(server, tool, ctx);
    }
  },
  envelope: serveEnvelope,
};

/** A tool with no metadata, exactly as every site before cuj-v2 serves it: its refusal is `{ error, message }`. */
function registerBare<C>(server: McpServer, tool: ToolDef<C>, ctx: C): void {
  server.tool(tool.name, tool.description, tool.input, async (args) => {
    try {
      const result = await tool.handler(args as never, ctx);
      return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
    } catch (err) {
      // A rule's refusal, a sign-in's, or a write by nobody: the tool's own answer, never a protocol error.
      const refusal = refusalOf(err);
      if (refusal) return { isError: true, content: [{ type: "text", text: JSON.stringify({ error: refusal.code, message: refusal.message }) }] };
      throw err;
    }
  });
}

/**
 * A tool that says what it is (`isDescribed`): listed with its title and its annotations, its input held to exactly
 * the fields it declares (an argument it does not take is refused, not dropped, as its published schema says), and
 * its refusal `{ error, message, retryable }`.
 */
function registerDescribed<C>(server: McpServer, tool: ToolDef<C>, ctx: C): void {
  const annotations = toolAnnotations(tool);
  server.registerTool(
    tool.name,
    { ...(tool.title !== undefined ? { title: tool.title } : {}), description: tool.description, inputSchema: z.object(tool.input).strict(), ...(annotations ? { annotations } : {}) },
    async (args: unknown) => {
      try {
        const result = await tool.handler(args as never, ctx);
        return { content: [{ type: "text" as const, text: JSON.stringify(result, null, 2) }] };
      } catch (err) {
        const refusal = refusalOf(err);
        if (refusal) return { isError: true, content: [{ type: "text" as const, text: JSON.stringify(refusalBody(refusal)) }] };
        throw err;
      }
    },
  );
}

/**
 * Streamable HTTP at /mcp inside its own Fastify plugin scope (it replaces the
 * content-type parsers so JSON-RPC bodies reach the transport untouched).
 * Stateless: every request builds a server for the request's workspace, so a
 * workspace's tools never see another's rows.
 */
export function registerMcp<C>(app: FastifyInstance, d: McpDeps<C>): void {
  app.removeAllContentTypeParsers();
  app.addContentTypeParser("*", { parseAs: "buffer" }, (_req, body, done) => done(null, body));
  app.addContentTypeParser("application/json", { parseAs: "string" }, (_req, body, done) => {
    try {
      done(null, (body as string).length ? JSON.parse(body as string) : {});
    } catch (err) {
      done(err as Error);
    }
  });
  app.addContentTypeParser("application/x-www-form-urlencoded", { parseAs: "string" }, (_req, body, done) => {
    done(null, Object.fromEntries(new URLSearchParams(body as string)));
  });

  app.all("/mcp", async (req, reply) => {
    const set = toolsetFor(d.tools, req);
    // A workspace minted with a toolset this site does not publish is served no tools, never another set in its place.
    if (!set) return reply.code(404).send({ error: "UNKNOWN_TOOLSET", message: `this site publishes no toolset ${req.toolset}` });
    const server = buildToolsetServer(d, set, d.context(req.workspaceId, req.prefix), (err, tool) => req.log.error({ err, tool }, "a tool failed"));
    const transport = new StreamableHTTPServerTransport(d.sessions ? sessionOptions(req) : { sessionIdGenerator: undefined });
    reply.hijack();
    reply.raw.on("close", () => {
      void transport.close();
      void server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req.raw, reply.raw, req.body);
  });
}

/**
 * One transport per request, as ever. The request that initializes gets a
 * session id to repeat; every later one is taken as it comes, with no session
 * held here to check it against. A page's bridge (a call that proved it is
 * one: `req.door`, from the workspace scope) reads one JSON body.
 */
function sessionOptions(req: FastifyRequest): ConstructorParameters<typeof StreamableHTTPServerTransport>[0] {
  const messages: unknown[] = Array.isArray(req.body) ? req.body : [req.body];
  return {
    sessionIdGenerator: messages.some((m) => isInitializeRequest(m)) ? newMcpSessionId : undefined,
    enableJsonResponse: req.door === "webmcp",
  };
}
