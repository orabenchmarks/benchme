import { TOOL_EFFECTS, missingToolMetadata, type ToolRegistry } from "./tool-registry.js";
import { toolInputJsonSchema, toolOutputJsonSchema } from "./tool-schema.js";

const NAME = /^[a-z][a-z0-9_]{0,39}$/;
const CODE = /^[A-Z][A-Z0-9_]*$/;

/** Every `{"$ref": …}` in a JSON Schema: some agent clients cannot follow one. */
const hasRef = (node: unknown): boolean => {
  if (Array.isArray(node)) return node.some(hasRef);
  if (!node || typeof node !== "object") return false;
  return typeof (node as { $ref?: unknown }).$ref === "string" || Object.values(node).some(hasRef);
};

/**
 * What keeps a registry out of a catalog, tool by tool, in the tool conventions' own terms: metadata that is
 * missing, a name no client would take, an effect that is none of the six, an input that is not strict, carries a
 * "$ref" or has a field that does not say what it is, a read that does not say it only reads, an error code that is
 * not one, or no page to be registered on. Empty for a registry a cuj-v2 site may serve.
 *
 * `everyFieldDescribed: false` leaves out one of them, that every input field says what it is: a toolset held to
 * conventions that describe an argument only when its name does not (toolsets/profiles) is not asked for more.
 */
export function catalogProblems<C>(registry: ToolRegistry<C>, options: { everyFieldDescribed?: boolean } = {}): string[] {
  const everyFieldDescribed = options.everyFieldDescribed ?? true;
  const problems: string[] = [];
  if (!registry.vertical) problems.push("the registry has no vertical: new ToolRegistry({ vertical })");
  for (const tool of registry.list()) {
    const say = (what: string) => problems.push(`${tool.name}: ${what}`);
    if (!NAME.test(tool.name)) say("its name is not lower-case letters, digits and underscores, 40 characters at most");
    const missing = missingToolMetadata(tool);
    if (missing.length > 0) say(`no ${missing.join(", ")}`);
    if (tool.effect !== undefined && !(TOOL_EFFECTS as readonly string[]).includes(tool.effect)) say(`its effect is ${JSON.stringify(tool.effect)}: one of ${TOOL_EFFECTS.join(", ")}`);
    if (tool.effect === "read" && tool.hints && !tool.hints.readOnly) say("its effect is read, and its hints do not say it only reads");
    if (tool.hints?.readOnly && tool.hints.destructive) say("its hints say it only reads and that it destroys");
    for (const code of tool.errors ?? []) if (!CODE.test(code)) say(`its error ${JSON.stringify(code)} is not a reason code (UPPER_SNAKE)`);
    if (tool.pages !== undefined && tool.pages.length === 0) say("it names no page: [\"*\"] is every page");
    const input = toolInputJsonSchema(tool);
    if (hasRef(input)) say('its input schema carries a "$ref": give each field its own schema instance (a factory)');
    for (const [field, schema] of Object.entries(input.properties)) {
      if (everyFieldDescribed && typeof (schema as { description?: unknown }).description !== "string") say(`its input field ${field} is not described`);
    }
    if (tool.output && hasRef(toolOutputJsonSchema(tool))) say('its output schema carries a "$ref"');
  }
  return problems;
}

