/**
 * A tool's input, read off its JSON Schema for a person: each field's name, its type in a few words, whether it must
 * be given, and what the schema says it is. A summary only: the schema itself is printed under it, as the catalog
 * holds it, so nothing here stands in for it.
 */
type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

export type InputField = { name: string; type: string; required: boolean; description: string };

/** The bounds a number or a list is held to, said after its type: " (1 to 50)", " (at least 1)". */
function bounds(node: Json): string {
  const [min, max] = [node.minimum ?? node.minItems, node.maximum ?? node.maxItems];
  if (typeof min === "number" && typeof max === "number") return ` (${min} to ${max})`;
  if (typeof min === "number") return ` (at least ${min})`;
  if (typeof max === "number") return ` (at most ${max})`;
  return "";
}

/** A schema's type in a few words: "string", "integer (1 to 50)", `"recent" | "highest"`, "list of string", "object or object". */
export function typeWords(node: unknown): string {
  if (!isObject(node)) return "any";
  if (Array.isArray(node.enum)) return node.enum.map((v) => JSON.stringify(v)).join(" | ");
  if (Array.isArray(node.anyOf)) return node.anyOf.map(typeWords).join(" or ");
  const type = Array.isArray(node.type) ? node.type.join(" or ") : typeof node.type === "string" ? node.type : "any";
  return type === "array" ? `list of ${typeWords(node.items)}${bounds(node)}` : `${type}${bounds(node)}`;
}

/** The fields of an input schema, in its own order. None for a tool that takes no input. */
export function inputFields(schema: Json): InputField[] {
  const properties = isObject(schema.properties) ? schema.properties : {};
  const required = Array.isArray(schema.required) ? schema.required : [];
  return Object.entries(properties).map(([name, node]) => ({
    name,
    type: typeWords(node),
    required: required.includes(name),
    description: isObject(node) && typeof node.description === "string" ? node.description : "",
  }));
}

/** The schema as its file holds it, indented for reading. */
export const schemaText = (schema: Json): string => JSON.stringify(schema, null, 2);
