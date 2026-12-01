/**
 * What the native WebMCP proof (../webmcp-native.spec.ts) needs to know of one cuj-v2 site: who to sign in as, one
 * journey to drive (a read, a quote or a hold, a commit, an undo), where a page of every kind is, and which REST
 * reads show the rows the journey leaves. One module per site, in ./sites/, registered in ./sites/index.ts: the spec
 * itself knows no site.
 *
 * A journey is driven twice, each time in a workspace of its own at the same seed: once through the tools the
 * browser's own WebMCP registry lists on each page (`page.webmcp`), once through the site's REST API. The two must
 * leave the same rows and the same writes.
 */

/** The scenario's rows at the seed: `cujV2.generate(seed)` (packages/scenarios). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Rows = any;

/** A person of the scenario, as its rows hold them. */
export type Persona = {
  id: string;
  name: string;
  email: string;
  password: string;
  /** The sites the person already has an account on. */
  accounts: string[];
  cards: { id: string; label: string; number: string; expMonth: number; expYear: number; cvc: string; behaviour: string }[];
  [more: string]: unknown;
};

/** What a journey has been answered so far: each step's answer, as JSON, under the step's `as` name. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Memo = Record<string, any>;

/** One request to a site's REST API: `path` is on the site ("/api/v1/bookings"), with its query when it has one. */
export type RestCall = { method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"; path: string; body?: unknown };

/** One thing done in the journey, through a page's own tool and, in the other workspace, through REST. */
export type Step = {
  /** What it is, in the journey's own words. A journey has at least one of each, in this order of first appearance. */
  does: "read" | "quote" | "commit" | "undo";
  /** The tool, as the site's catalog names it. */
  tool: string;
  /** The page a person is on to do this: a path on the site ("/stays/maison-ember?checkIn=…"), and the kind of page it is (the body's `data-page`). */
  page: (memo: Memo) => string;
  kind: string;
  /** The tool's input. */
  args: (memo: Memo) => Record<string, unknown>;
  /** The same request through the REST door. Its answer is the tool's answer. */
  rest: (memo: Memo) => RestCall;
  /** The name the answer is kept under in the memo, for the steps after it. */
  as?: string;
};

/** A page of one kind, to list its tools on. */
export type PageVisit = {
  kind: string;
  /** A path on the site. */
  path: string;
  /** The page is one a signed-in person is sent away from (sign-in, sign-up): it is opened in a browser nobody is signed in on. */
  signedOut?: boolean;
};

export type SiteProof = {
  /** The app's name: apps/<site>, compose/specs/tools/<site>.json. */
  site: string;
  /** Every kind of page the site has: the values of its `PAGES`. */
  kinds: readonly string[];
  /**
   * Someone with an account on the site, and a saved card that pays where the journey pays. They must be the person
   * of one of the corpus's journeys on the site (`hasJourney(email)`): the verifier shows a person's ledger only with
   * the verdict of a journey that is theirs, and the ledger is half of what the proof compares.
   */
  persona: (rows: Rows, hasJourney: (email: string) => boolean) => Persona;
  /** The journey: a read, a quote or a hold, a commit, an undo. Signing in is the proof's own first step (`sign_in` on the home page; the site's sign-in form for REST). */
  journey: (rows: Rows, persona: Persona) => Step[];
  /**
   * A page of every kind the journey's own steps did not stand on, once the journey is done (`memo` holds what it
   * made: the booking's id, the quote's). With the journey's pages, every kind in `kinds` is visited.
   */
  pages: (rows: Rows, memo: Memo) => PageVisit[];
  /** REST reads (GET paths on the site) whose answers show the rows the journey left: the two doors' answers must be the same. */
  rows: (memo: Memo) => string[];
  /** Fields whose values differ from one run to the next whatever the door (an id minted at random, a time): left out of the comparison. */
  volatile?: readonly string[];
  /**
   * Values the journey was handed that are minted at random under a name too plain to leave out (a hold's `id`):
   * wherever one appears, in an answer or in a row, it is compared as "that one", not by its letters.
   */
  minted?: (memo: Memo) => readonly unknown[];
};
