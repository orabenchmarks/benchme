/**
 * What the toolset proof (../webmcp-toolsets.spec.ts) needs to know of one toolset of one cuj-v2 site, beside the
 * site's own tools: who to sign in as, pages to read the browser's registry on, one journey through the toolset's
 * tools, the same journey through the site's REST API, and which REST reads show the rows it leaves. One module per
 * site and toolset, in this folder, registered in ./index.ts: the spec itself knows no site and no toolset.
 *
 * A toolset's tools answer in shapes of their own, so unlike the native proof nothing compares a tool's answer with
 * REST's. What must be the same whatever the definitions is what the site holds afterwards: its rows and its ledger.
 */
import type { Memo, Persona, Rows } from "../native/proof.js";

export type { Memo, Persona, Rows };

/** Calls one of the page's tools through the browser's own registry, on the page at `path` of the site. */
export type CallTool = (path: string, tool: string, args: Record<string, unknown>) => Promise<Memo>;
/** Makes one request to the site's REST API, signed in as the persona. */
export type CallRest = (method: "GET" | "POST", path: string, body?: unknown) => Promise<Memo>;

export type ToolsetProof = {
  /** The app's name. */
  site: string;
  /** The toolset's id: its catalog is compose/specs/toolsets/<toolset>/<site>.json. */
  toolset: string;
  /** Tools of the site's own set that this one must not offer (it has other names for what they do, or leaves them to the pages). */
  absent: readonly string[];
  /**
   * A call of a tool that acts for a signed-in person, made by nobody: on a page that registers the tool. Left out,
   * the front page's `list_reservations`.
   */
  signedOut?: { path: string; tool: string; args: Record<string, unknown> };
  /** Someone with an account on the site, a saved card that pays, and a journey of the corpus that is theirs (the verifier shows nobody else's ledger). */
  persona: (rows: Rows, hasJourney: (email: string) => boolean) => Persona;
  /** Pages of several kinds, to read the registry on. */
  pages: (rows: Rows) => { kind: string; path: string }[];
  /** The journey through the toolset's tools: a search or a read, a quote, a commit, an undo. Answers what it made, for `rows`. */
  journey: (call: CallTool, rows: Rows, persona: Persona) => Promise<Memo>;
  /** The same journey through the REST API: the same quote, commit and undo. */
  rest: (call: CallRest, rows: Rows, persona: Persona) => Promise<Memo>;
  /** REST reads whose answers show the rows a journey left, given what it made. */
  rows: (memo: Memo) => string[];
  /** Fields whose values differ from one run to the next whatever the door. */
  volatile: readonly string[];
};
