import { z } from "zod";
import { webmcpAnnotations } from "../../tool-annotations.js";
import { EVERY_PAGE, type ToolDef } from "../../tool-registry.js";
import { toolInputJsonSchema, toolOutputJsonSchema } from "../../tool-schema.js";
import type { Toolset } from "../toolset.js";
import { about, type Finding, type ToolsetRule } from "./profile.js";
import { properties, type SchemaNode } from "./schema-walk.js";
import { BUDGETS, verbOf } from "./vocabulary.js";

const CAMEL = /^[a-z][a-zA-Z0-9]*$/;

/** Arguments in camelCase, an id spelled `…Id`, a required argument that is not plain from its name described, and a list that can be limited. */
export const argumentsRule: ToolsetRule = {
  id: "arguments",
  check: (set) =>
    set.tools.list().flatMap((tool): Finding[] => {
      const input = toolInputJsonSchema(tool) as SchemaNode;
      const required = new Set(input.required ?? []);
      const found: Finding[] = [];
      for (const [path, name, node] of properties(input)) {
        if (!CAMEL.test(name)) found.push(about("param-case", tool.name, "error", `its argument "${path}" is not camelCase`));
        if (/(_id|ID)$/.test(name)) found.push(about("param-id", tool.name, "error", `its argument "${path}": an id is spelled …Id, the same in every tool`));
        const plain = /Id$/.test(name) || (Array.isArray(node.enum) && node.enum.length <= 12) || ["limit", "cursor", "query"].includes(name);
        if (!path.includes(".") && required.has(name) && !plain && typeof node.description !== "string") found.push(about("param-described", tool.name, "warning", `its required argument "${name}" is not described`));
      }
      if (["search", "list"].includes(verbOf(tool.name))) {
        const limit = input.properties?.limit;
        if (!limit) found.push(about("limit", tool.name, "warning", 'a search or a list takes a "limit"'));
        else if (typeof limit.maximum !== "number" || limit.maximum > BUDGETS.limitMax) found.push(about("limit", tool.name, "warning", `its limit goes above ${BUDGETS.limitMax}`));
      }
      return found;
    }),
};

/** A tool says what it answers with, and shows a call and its answer, each of which fits the tool's own schemas. */
export const examplesRule: ToolsetRule = {
  id: "examples",
  check: (set) =>
    set.tools.list().flatMap((tool): Finding[] => {
      if (!toolOutputJsonSchema(tool)) return [about("output-schema", tool.name, "error", "it does not say what it answers with (output)")];
      if (!tool.examples?.length) return [about("examples", tool.name, "error", "no example: a call and its answer, for a reader and for a stand-in that answers without the site")];
      const input = z.object(tool.input).strict();
      const output = z.object(tool.output ?? {});
      return tool.examples.flatMap((example, i): Finding[] => {
        const issues = [...(input.safeParse(example.input).error?.issues ?? []).map((issue) => `input ${issue.path.join(".")}: ${issue.message}`), ...(output.safeParse(example.output).error?.issues ?? []).map((issue) => `output ${issue.path.join(".")}: ${issue.message}`)];
        return issues.slice(0, 3).map((issue) => about("example-invalid", tool.name, "error", `example ${i + 1} does not fit its schema (${issue})`));
      });
    }),
};

/** What a browser is handed for one tool (`registerTool`, without its function), and about how many tokens that is: a quarter of its characters, the same on every machine. */
export function registrationTokens(tool: ToolDef<unknown>, explicit: boolean): number {
  const annotations = webmcpAnnotations(tool, explicit);
  const payload = { name: tool.name, ...(tool.title !== undefined ? { title: tool.title } : {}), description: tool.description, inputSchema: toolInputJsonSchema(tool), ...(annotations ? { annotations } : {}) };
  return Math.ceil(JSON.stringify(payload).length / 4);
}

/** What each kind of page of a site registers: its tools and their tokens. A set whose tools name no page has one, every page. */
export function pageLoads(set: Pick<Toolset<unknown>, "tools" | "serving">): { page: string; tools: number; tokens: number }[] {
  const all = set.tools.list();
  const kinds = [...new Set(all.flatMap((tool) => tool.pages ?? []).filter((kind) => kind !== EVERY_PAGE))].sort();
  const explicit = set.serving === "envelope";
  return (kinds.length > 0 ? kinds : [EVERY_PAGE]).map((page) => {
    const tools = page === EVERY_PAGE ? all : set.tools.forPage(page);
    return { page, tools: tools.length, tokens: tools.reduce((sum, tool) => sum + registrationTokens(tool, explicit), 0) };
  });
}

/** A page registers a dozen tools at most and about 3,500 tokens of them: an agent pays for every tool on every turn. */
export const budgetRule: ToolsetRule = {
  id: "budget",
  check: (set) =>
    pageLoads(set).flatMap((load): Finding[] => [
      ...(load.tools > BUDGETS.toolsPerPage ? [about("page-tools", `page ${load.page}`, "warning", `it registers ${load.tools} tools (aim for ${BUDGETS.toolsPerPage} or fewer)`)] : []),
      ...(load.tokens > BUDGETS.tokensPerPage ? [about("page-tokens", `page ${load.page}`, "warning", `its tools come to about ${load.tokens} tokens (aim for ${BUDGETS.tokensPerPage} or fewer)`)] : []),
    ]),
};
