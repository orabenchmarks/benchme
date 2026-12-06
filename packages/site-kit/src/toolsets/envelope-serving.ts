import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { CallToolRequestSchema, ErrorCode, ListToolsRequestSchema, McpError } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { refusalOf } from "../refusal.js";
import { toolAnnotations } from "../tool-annotations.js";
import type { ToolDef } from "../tool-registry.js";
import { toolInputJsonSchema } from "../tool-schema.js";
import { KIT_ERROR_CODES, envelopeOf, internalError, invalidArguments, type ErrorEnvelope } from "./error-envelope.js";
import type { Toolset } from "./toolset.js";

const answered = (result: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(result) }] });
const refused = (envelope: ErrorEnvelope) => ({ isError: true, content: [{ type: "text" as const, text: JSON.stringify(envelope) }] });

/** One tool as `tools/list` gives it: its title, its input as JSON Schema, and MCP's own annotations. */
function listed<C>(tool: ToolDef<C>) {
  const annotations = toolAnnotations(tool);
  return { name: tool.name, ...(tool.title !== undefined ? { title: tool.title } : {}), description: tool.description, inputSchema: toolInputJsonSchema(tool), ...(annotations ? { annotations } : {}) };
}

/**
 * Serves an `envelope` toolset on an MCP server (./toolset.ts says what that is). The server's own tool registration
 * answers arguments that do not fit, and anything a handler throws, in words of its own; this answers them in the
 * envelope, so the two request handlers are set here and no tool is registered through the SDK:
 *
 * - `tools/list`: every tool with its title, its strict input schema and MCP's annotations;
 * - `tools/call`: the arguments are held to the tool's schema (a miss is INVALID_ARGUMENT, naming the field); a
 *   result is compact JSON text; a refusal of the site's is the envelope with its reason code read through the
 *   toolset's `errorCodes`; anything else that goes wrong is INTERNAL, told to `onFault` and never to the client.
 *
 * A tool that is not in the set is a protocol error, as it is on every MCP server.
 */
export function serveEnvelope<C>(server: McpServer, set: Pick<Toolset<C>, "tools" | "errorCodes">, ctx: C, onFault: (err: unknown, tool: string) => void = () => {}): void {
  const tools = set.tools.list();
  const byName = new Map(tools.map((tool) => [tool.name, tool]));
  const codes = { ...KIT_ERROR_CODES, ...(set.errorCodes ?? {}) };
  server.server.registerCapabilities({ tools: {} });
  server.server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: tools.map(listed) }));
  server.server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const tool = byName.get(request.params.name);
    if (!tool) throw new McpError(ErrorCode.InvalidParams, `Tool ${request.params.name} not found`);
    const args = z.object(tool.input).strict().safeParse(request.params.arguments ?? {});
    if (!args.success) return refused(invalidArguments(args.error));
    try {
      return answered(await tool.handler(args.data as never, ctx));
    } catch (err) {
      const refusal = refusalOf(err);
      if (refusal) return refused(envelopeOf(refusal, codes));
      onFault(err, tool.name);
      return refused(internalError());
    }
  });
}
