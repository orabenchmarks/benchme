import { esc } from "@benchme/site-kit";

export { esc };

/**
 * Markup a component returns. A plain string: components are pure functions from data to HTML, and every value a
 * person or a row supplied goes through `esc` on its way in. A string that is already markup (another component's
 * output, an inline SVG authored with the skin) is passed as it is, and the parameter that takes one says so.
 */
export type Html = string;

type AttrValue = string | number | boolean | null | undefined;

/** ` name="value"` for each attribute given: a true one is bare, a false, null or undefined one is left out. */
export function attrs(map: Readonly<Record<string, AttrValue>>): string {
  let out = "";
  for (const [name, value] of Object.entries(map)) {
    if (value === false || value === null || value === undefined) continue;
    out += value === true ? ` ${name}` : ` ${name}="${esc(value)}"`;
  }
  return out;
}

/** Class names joined, the empty and false ones dropped. */
export function cx(...names: readonly (string | false | null | undefined)[]): string {
  return names.filter(Boolean).join(" ");
}

/** A path of the site with the workspace prefix in front: every link, form action and asset goes through here. */
export function href(prefix: string, path: string): string {
  return `${prefix}${path.startsWith("/") ? path : `/${path}`}`;
}

/** A query string from the values that are set: `?a=1&b=x`, or nothing at all. Arrays repeat the key. */
export function query(params: Readonly<Record<string, string | number | boolean | readonly (string | number)[] | null | undefined>>): string {
  const parts: string[] = [];
  for (const [key, value] of Object.entries(params)) {
    if (value === null || value === undefined || value === "" || value === false) continue;
    for (const v of Array.isArray(value) ? value : [value]) parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(v === true ? "1" : v))}`);
  }
  return parts.length > 0 ? `?${parts.join("&")}` : "";
}

/** A slug for an id or an in-page anchor. */
export const slug = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
