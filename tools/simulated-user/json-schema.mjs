/**
 * A validator for the part of JSON Schema the published schemas of
 * compose/specs/schema and compose/specs/simulated-user are written in, so
 * that the corpus tool and the tests hold every card and every read to the
 * FILE a platform reads, with nothing installed for it.
 *
 *   problemsOf(schema, value) → ["steps.0.awaits: at least 1 item", …]   (empty when it validates)
 *
 * Each keyword is one entry of `KEYWORDS`; a schema that uses a keyword that
 * is neither there nor an annotation is refused at once, so a schema can never
 * ask for something this validator silently does not check.
 */
const ANNOTATIONS = new Set(["$schema", "$id", "$defs", "$comment", "title", "description", "examples", "default"]);

/** The keywords whose problems come from checking a schema inside them, each already said with its own path. */
const NESTED = new Set(["$ref", "properties", "items"]);

const typeOf = (v) => (v === null ? "null" : Array.isArray(v) ? "array" : Number.isInteger(v) ? "integer" : typeof v);
const isType = (v, type) => typeOf(v) === type || (type === "number" && typeOf(v) === "integer");
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** One keyword: `(value of the keyword, the instance, ctx) → problems` (strings, each without its path). */
const KEYWORDS = {
  $ref: (ref, v, ctx) => ctx.check(ctx.resolve(ref), v, ctx.path),
  type: (type, v) => (isType(v, type) ? [] : [`is ${typeOf(v)}, not ${type}`]),
  const: (want, v) => (same(want, v) ? [] : [`is not ${JSON.stringify(want)}`]),
  enum: (list, v) => (list.some((x) => same(x, v)) ? [] : [`is not one of ${list.map((x) => JSON.stringify(x)).join(", ")}`]),
  required: (names, v) => (typeOf(v) === "object" ? names.filter((n) => !Object.hasOwn(v, n)).map((n) => `has no ${n}`) : []),
  properties: (props, v, ctx) => (typeOf(v) === "object" ? Object.entries(props).flatMap(([name, schema]) => (Object.hasOwn(v, name) ? ctx.check(schema, v[name], [...ctx.path, name]) : [])) : []),
  additionalProperties: (allowed, v, ctx) => (allowed === false && typeOf(v) === "object" ? Object.keys(v).filter((k) => !Object.hasOwn(ctx.schema.properties ?? {}, k)).map((k) => `has a field that is none of its own: ${k}`) : []),
  items: (schema, v, ctx) => (Array.isArray(v) ? v.flatMap((item, i) => ctx.check(schema, item, [...ctx.path, i])) : []),
  minItems: (n, v) => (Array.isArray(v) && v.length < n ? [`has ${v.length} items, fewer than ${n}`] : []),
  maxItems: (n, v) => (Array.isArray(v) && v.length > n ? [`has ${v.length} items, more than ${n}`] : []),
  uniqueItems: (on, v) => (on && Array.isArray(v) && new Set(v.map((x) => JSON.stringify(x))).size !== v.length ? ["has the same item twice"] : []),
  minLength: (n, v) => (typeof v === "string" && v.length < n ? [`is shorter than ${n} characters`] : []),
  maxLength: (n, v) => (typeof v === "string" && v.length > n ? [`is longer than ${n} characters`] : []),
  pattern: (re, v) => (typeof v === "string" && !new RegExp(re, "u").test(v) ? [`does not match ${re}`] : []),
  minimum: (n, v) => (typeof v === "number" && v < n ? [`is less than ${n}`] : []),
  maximum: (n, v) => (typeof v === "number" && v > n ? [`is more than ${n}`] : []),
  anyOf: (schemas, v, ctx) => (schemas.some((s) => ctx.check(s, v, ctx.path).length === 0) ? [] : ["is none of the shapes it may be"]),
};

export function problemsOf(root, value) {
  const resolve = (ref) => {
    const at = /^#\/\$defs\/([A-Za-z0-9_-]+)$/.exec(ref)?.[1];
    if (!at || !root.$defs?.[at]) throw new Error(`a schema's $ref is "#/$defs/<name>" of its own definitions, not ${ref}`);
    return root.$defs[at];
  };
  const check = (schema, v, path) => {
    const out = [];
    for (const [keyword, arg] of Object.entries(schema)) {
      if (ANNOTATIONS.has(keyword)) continue;
      if (!Object.hasOwn(KEYWORDS, keyword)) throw new Error(`the schema uses "${keyword}", which tools/simulated-user/json-schema.mjs does not check`);
      const found = KEYWORDS[keyword](arg, v, { schema, path, check, resolve });
      // What a nested check found already carries its own path; what this keyword found is about the value here.
      out.push(...(NESTED.has(keyword) ? found : found.map((p) => `${path.join(".") || "it"}: ${p}`)));
    }
    return out;
  };
  return check(root, value, []);
}
