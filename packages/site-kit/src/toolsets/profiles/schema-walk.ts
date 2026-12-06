/** A JSON Schema node, as far as the rules read one. */
export type SchemaNode = { type?: unknown; enum?: unknown[]; description?: unknown; maximum?: unknown; properties?: Record<string, SchemaNode>; items?: SchemaNode; anyOf?: SchemaNode[]; oneOf?: SchemaNode[]; required?: string[] };

/** Every property of a schema, however deep: where it is (`payment.methodId`, `items[].offerId`), its own name, and its schema. */
export function* properties(schema: SchemaNode | null | undefined, prefix = "", depth = 0): Generator<[path: string, name: string, node: SchemaNode]> {
  if (!schema || typeof schema !== "object" || depth > 12) return;
  for (const [name, node] of Object.entries(schema.properties ?? {})) {
    yield [prefix + name, name, node];
    yield* properties(node, `${prefix}${name}.`, depth + 1);
  }
  if (schema.items) yield* properties(schema.items, `${prefix}[].`, depth + 1);
  for (const alternative of [...(schema.anyOf ?? []), ...(schema.oneOf ?? [])]) yield* properties(alternative, prefix, depth + 1);
}
