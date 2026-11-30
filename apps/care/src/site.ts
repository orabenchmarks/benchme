/** The site's own constants: its name as its pages carry it, where its rows are, and the words its doors share. */
export const SITE = "Calvenor Health";
/** The app's key, its schema, and its rows' key in what a scenario generates. */
export const APP = "care";
export const SESSION_COOKIE = "care_session";
export const TOKEN_PREFIX = "cvh";
/** The kind of quote an estimate of a visit's cost is: what `book` consumes. */
export const VISIT_QUOTE = "visit";
/**
 * The kinds of page the site has. A tool names the kinds it is registered on through WebMCP (its `pages`); a page
 * says which kind it is, and its bridge carries the tools that fit.
 */
export const PAGE_KINDS = ["home", "results", "provider", "clinic", "review", "payment", "appointment", "prescriptions", "account", "help"] as const;
export type PageKind = (typeof PAGE_KINDS)[number];
