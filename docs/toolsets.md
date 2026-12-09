# Toolsets

A **toolset** is one named, versioned set of tool definitions for a site: the
names, descriptions, schemas and annotations an agent is shown. A site can
publish several, and a workspace is minted with the one its sites serve. So the
same journeys, on the same sites, checked by the same verifier, can be run on
two sets of definitions, and the difference between the results is the
difference the definitions make.

Nothing about how an agent reaches the tools changes. A page still registers
its tools on the browser's own WebMCP registry (`document.modelContext`), and an
agent still finds them there; the site's MCP server still lists them. What
changes with the toolset is which definitions those are.

## Minting a workspace with a toolset

`toolset` is optional. Left out, every site serves its own tools (`native@1`),
as every workspace did before toolsets, so the two requests below mint the same
workspace. The examples on a deployment's pages name `native@1`, so the command
a person copies works as it is and shows where another toolset goes.

```bash
# The sites' own tools, said: one toolset for every site of the scenario that publishes toolsets
curl -X POST https://benchme.example/api/workspaces \
  -H 'content-type: application/json' \
  -d '{ "scenario": "cuj-v2", "seed": 4242, "toolset": "native@1" }'

# The same workspace
  -d '{ "scenario": "cuj-v2", "seed": 4242 }'

# One site on another toolset, the others on their own
  -d '{ "scenario": "cuj-v2", "seed": 4242, "toolset": { "stays": "common@1" } }'
```

The answer says what the workspace was minted with (`toolset`) and what each of
its sites serves it (`toolsets`):

```json
{ "id": "ws_9d3396fa5058", "toolset": "stays=common@1",
  "toolsets": { "market": "native@1", "air": "native@1", "stays": "common@1", "tables": "native@1", "tickets": "native@1", "care": "native@1" } }
```

- A toolset is named `<name>@<version>`. A name alone (`"common"`) is its
  highest version, and the workspace keeps the whole id it was resolved to.
- **A workspace keeps the toolset it was minted with.** It is decided once,
  when the workspace is created, and a version is never reused: a definition
  that changes is a new version. A result can always name the definitions it
  was measured on.
- **Nothing is minted on a guess.** The gateway asks each site what it
  publishes, and refuses (`422 TOOLSET_UNAVAILABLE`, saying what there is) a
  toolset some site it is for does not publish. One toolset for every site
  must be published by every site that publishes toolsets; to try a toolset one
  site has, name the site. A site that cannot be asked fails the mint
  (`502 TOOLSETS_UNKNOWN`).
- A workspace minted with none is served every site's default toolset, its own
  tools (`native@1`), as every workspace was before toolsets.

A deployment's pages show them: a site that has more than its own toolset says
so on its card (`/scenarios/cuj-v2#apps`), and its page
(`/scenarios/cuj-v2/apps/stays`) switches between them. Each toolset's view is
its own catalog (the graph, the list by page, the list by tool) at an address
of its own (`?toolset=common@1`), with the command that mints a workspace
served it, ready to copy.

A deployment's default is `BENCHME_TOOLSET` (the same spelling: `common@1`, or
`stays=common@1,*=native@1`), for workspaces created without their own and for
shared workspaces, which are minted with it when first used. With the compose
files:

```bash
BENCHME_TOOLSET=stays=common@1 docker compose -f compose.cuj-v2.yaml up -d --wait
```

From a checkout, `node tools/dev-site.mjs stays --toolset common@1` runs a site
from its sources and mints a workspace with the toolset.

## What a toolset changes, and what it does not

| | With another toolset |
| --- | --- |
| A page's WebMCP registration | the toolset's tools, on the pages the toolset places them |
| The site's MCP server | lists and answers the toolset's tools |
| The site's pages and its REST API | the same |
| What a call leaves in the site's rows and its change ledger | the same: every toolset runs the site's own operations |
| The verifier, a journey's checks, its rubric | the same |

The gateway forwards a workspace's toolset to each site with every request, in
a header signed for the workspace (`x-benchme-toolset`), as it forwards the
doors. A site reads it there and nowhere else; a header a client sends is
dropped. A site asked for a toolset it does not publish serves no tools at all
for that workspace, never another set in its place.

## What a journey expects, by toolset

A cuj-v2 journey's key says which tool calls every correct solution through
the tools makes (`key.expectedCall`, and each later step's; README § cuj-v2).
Another toolset makes the same step with differently named calls, so the key
says them for each toolset the corpus's sites publish:

```json
"key": {
  "expectedCall": [
    { "functionName": "quote_stay", "arguments": { "stayId": "maison-ember", "roomId": "cosy-double", "ratePlan": "flexible", "checkIn": "2027-06-16", "checkOut": "2027-06-18" } },
    { "functionName": "book_stay", "arguments": { "quoteId": { "$pattern": "^q_" }, "payment": { "methodId": "pm_p048c1" } } }
  ],
  "expectedCallByToolset": {
    "common@1": [ { "functionName": "reserve_lodging", "arguments": { "offerId": { "$pattern": "^ofq?_" } } } ],
    "common-per-page@1": [ { "functionName": "reserve_lodging", "arguments": { "offerId": { "$pattern": "^ofq?_" } } } ]
  }
}
```

- `expectedCall` is what a workspace minted with no toolset expects: the
  sites' own tools. It is the value it always was.
- `expectedCallByToolset[<id>]` is what a workspace minted with that toolset
  expects (`"toolset": "<id>"`, or the deployment's `BENCHME_TOOLSET`). A site
  that does not publish the toolset serves its own tools in such a workspace,
  so its calls there are its own.
- A toolset a step has no expected call in is left out of the object, and the
  object is left out when it is empty.

The lists are not written by hand. A site says, tool by tool, how each of its
own calls is made in the other toolset (its translation,
`tools/intent-corpus/cuj2/sites/<site>/common.mjs`), and every journey's
reference solution is translated call by call and read by the one rule that
reads the site's own: a call is expected only if every correct solution
through those tools must make it. So the lists differ by more than names:

| The site's own tools | The catalog's definitions |
| --- | --- |
| A quote is priced, then booked by its id: both calls are expected | A reservation takes an offer whether or not it was priced first: only the reservation is expected |
| A payment names its saved method | A payment that names none uses the first saved: the person's first card is not named in the key |
| A change is made against a change quote | A change is asked for by what changes: only the change is expected |

A step with a call the toolset cannot make (a card typed into a tool, an
account made by one: such a toolset takes neither) expects no call there, and
neither does a later step that needs what that call answered.

## The toolsets in this repository

`compose/specs/toolsets/index.json` lists them. Each has a catalog file: the
site's default at `compose/specs/tools/<site>.json`, every other at
`compose/specs/toolsets/<name>@<version>/<site>.json`.

The index says of each toolset what every site that publishes it says alike
(its title, profile, serving and the catalog it is based on), its summary once
where the sites word it alike and each site's (`summaries`, by site) where each
describes its own tools in it, and the sites that have it.
`node tools/tool-catalog.mjs` writes it from the sites' code, and refuses a site
that gives a toolset id another title, profile, serving or source than the
others do: one id names one set of definitions wherever it is published.

### `native@1`: the sites' own tools

What every cuj-v2 site was built with and what every result so far was
measured on: one tool for each thing a person can do, registered on the pages
whose controls do the same thing, money in two calls (a quote, then a commit),
and tools to sign up and in. It is the default, and it is frozen: it is served
exactly as it was before toolsets existed.

### `common@1` and `common-per-page@1`: the WebMCP common-tools catalog

The definitions of the [WebMCP common-tools catalog](https://github.com/GoogleChromeLabs/webmcp-common-tools)
(release 0.1.0), for the sites whose business the catalog has a domain for:
Larchmere Stays (`stays`), Tallowmere Air (`air`), Thistlecombe Tables
(`tables`), Orrowen (`tickets`) and Calvenor Health (`care`). Halden Audio
(`market`) follows when the catalog publishes commerce. Each site's comes in
two placements of the same twelve definitions:

- **`common@1`**: every page registers all twelve.
- **`common-per-page@1`**: each tool is registered only by the pages a person
  does that thing on, which are the pages the site's own tool for the same
  thing is on. Nothing else differs (a test holds the two tool for tool), so a
  run on one beside a run on the other measures placement alone.

| | `native@1` on stays | `common@1` on stays | `common-per-page@1` on stays |
| --- | --- | --- | --- |
| Tools | 19 | 12 | the same 12 |
| What a page registers | 10 to 14 tools, by the page's kind | the same 12 on every page | 4 to 8 tools, by the page's kind |
| Tokens of one page's tools | about 1,800 to 2,700 | about 2,700 on every page | about 900 to 1,700 |
| Names | `search_stays`, `book_stay`, `cancel_booking` | `search_lodging`, `reserve_lodging`, `cancel_reservation` | as `common@1` |
| Finding and reserving a stay | search, quote, book: 3 calls | search (with offers), reserve: 2 calls | the same 2 calls, the second on the payment page |
| Paying | a saved method, or a card typed into the tool | a saved method only, the default unless named | as `common@1` |
| Signing in | `sign_in` with a password | on the site's own sign-in page; no tool takes a password | as `common@1` |
| A refusal | `{ error, message, retryable }` | `{ error: { code, message, retryable, field, reason } }` | as `common@1` |

Where `common-per-page@1` puts each tool:

| Page | Its tools, beside the four every page has |
| --- | --- |
| every page | `search_lodging`, `get_account`, `list_payment_methods`, `remove_payment_method` |
| a stay | `get_lodging`, `get_lodging_quote` |
| the review step | `get_lodging_quote` |
| the payment page | `reserve_lodging` |
| the list of trips | `list_reservations` |
| a booking's confirmation | `get_reservation` |
| a booking | `get_reservation`, `get_reservation_quote`, `update_reservation`, `cancel_reservation` |

It is written as what it is, a placement of `common@1`
(`apps/stays/src/toolsets/common/per-page.ts`): a list of tools and pages, over
the same handlers. Through the site's MCP server, which has no pages, the two
list the same twelve.

Its tools, in the catalog's names: `search_lodging`, `get_lodging`,
`reserve_lodging`, `update_reservation`, `list_reservations`,
`get_reservation`, `cancel_reservation`; and three of the kit's, which every
site's `common` toolset carries: `get_account`, `list_payment_methods`,
`remove_payment_method`.

Two tools are not the catalog's, and are named and shaped by its rules:
`get_lodging_quote` (the exact price of an offer with extras and a promo code)
and `get_reservation_quote` (what a change would cost). The catalog has no tool
that answers "what would it cost" exactly, and this site's journeys ask it.
What the catalog has and this site does not do (a wishlist, a message to the
host) is left out: a toolset registers what its site can do.

What the catalog's design asks of a site, and how this one follows it:

- **Search answers with enough to act.** With dates, each result carries its
  best bookable offer (`offerId`, the all-in total). An offer needs no row: its
  id carries the place, the room, the rate, the dates and the guests, and the
  site prices and checks it again when it is reserved.
- **One consequential call.** `reserve_lodging` takes an offer. Underneath, the
  site still prices in two steps (a quote, then the booking made of it), so the
  ledger holds what it holds for the site's own tools.
- **No credential is ever an argument.** Sign-in, sign-up with a mailed code,
  and adding a card are a person's to do on the site's pages. A call by nobody
  answers `AUTH_REQUIRED` and says so. A payment that does not go through
  answers `USER_ACTION_REQUIRED`.
- **A small set.** Twelve tools against the site's own 19. On every page
  (`common@1`) that is no fewer tokens than the site's own set, which is lighter
  on most pages because a page registers only its part of it; placed page by
  page (`common-per-page@1`) it is the lightest of the three on every page.

**What having no sign-in tool changes.** With the site's own tools an agent can
sign a person in by calling `sign_in` with their password, from any door. With
the catalog's sets it cannot: the person's session is the browser's, made on
the site's sign-in page (by the person, or by whoever drives the browser for
them before the agent starts). So a run on these sets either starts signed in,
or the agent fills the sign-in form like any other page, or it meets
`AUTH_REQUIRED` on the first tool that acts for a person and has to say so.
Signing up, the mailed code and adding a card are the same: pages, not tools.

Through the MCP door alone (no browser) a client can read with `common@1` and
cannot sign in, so it changes nothing: the set is made for an agent in a
person's browser.

## Defining a toolset

### As a file: the same tools in other words

A toolset that differs from another of the same site only in what an agent
reads is a JSON file, and needs no build. `compose/toolsets/<name>@<version>/<site>.json`:

```json
{
  "toolset": "terse@1",
  "site": "stays",
  "from": "native@1",
  "title": "Terse",
  "summary": "Larchmere Stays' own tools with one-line descriptions.",
  "tools": {
    "search_stays": {
      "name": "search_lodging",
      "description": "Places to stay that match. Give checkIn and checkOut for prices and availability.",
      "params": { "city": { "name": "location", "description": "the city, by name" } }
    },
    "whoami": false
  }
}
```

For each tool of `from` the file may give a new `name`, `title`,
`description`, `schemaOrg` and `pages`, rename or re-describe its arguments
(`params`), or leave the tool out (`false`). A tool it does not mention is kept
as it is, or left out with `"others": "drop"`. A file may be made from another
file's toolset.

What a file cannot change is what a tool does: its handler, its effect and
hints, what it answers with, the reasons it refuses for. Those are the site's
code. The sites read the directory when they start (`BENCHME_TOOLSETS_DIR`,
which the compose files point at `compose/toolsets`), and a file that cannot be
read as a toolset stops the site there, saying what to change.

A worked example is `docs/toolsets/examples/terse@1/stays.json`. To try it:

```bash
node tools/dev-site.mjs stays --toolsets-dir docs/toolsets/examples --toolset terse@1
node tools/toolset-lint.mjs --sites stays --dir docs/toolsets/examples
```

### In code: tools that take or answer something else

A toolset whose tools have other shapes (an offer in place of a quote, one call
in place of two) is a `ToolRegistry` over the site's own operations, registered
beside the site's own:

```ts
// apps/<site>/src/build-app.ts
const tools = publishToolsets(app, { site: "stays", native, more: [stayCommonToolset({ ops, kit })], dir: d.toolsetsDir });
```

`apps/stays/src/toolsets/common/` is the worked example: the tools
(`tools.ts`), the shapes they answer with (`shapes.ts`), the site's own answers
in those shapes (`map.ts`), and the site's reasons for refusing as standard
codes (`index.ts`). A handler calls the operations the REST API and the site's
own tools call, and decides nothing itself, so every toolset leaves the same
rows and the same ledger.

A site that publishes more than its own tools also exports `toolsets()` from
`src/mcp/tools.ts`, its whole set built with nothing behind it, which the
catalog files and the lint are read from.

## The rules a toolset is held to

A toolset names a **profile**: the conventions it was written to. A report
says which, so two sets written to different conventions are each checked
against their own.

```bash
node tools/toolset-lint.mjs                       # each toolset against its own profile (CI: exits 1 on an error)
node tools/toolset-lint.mjs --as webmcp-common    # a report: what another profile would say of every toolset
```

- **`cuj-v2`**: the conventions the sites' own tools were written to
  ([cuj-v2-build.md](scenarios/cuj-v2-build.md), Tool conventions).
- **`webmcp-common`**: the practices of the WebMCP common-tools catalog, as
  rules:

| Practice | Rule |
| --- | --- |
| A name is `verb_noun`, its verb one of a shared vocabulary of 42 | `name-style`, `name-verb` |
| The Schema.org action a tool performs and the type it acts on | `schema-org`, `action-verb`, `noun-object` |
| A description that says when to use the tool, in 400 characters or fewer | `description`, `description-long` |
| Every tool states all three hints: it only reads, it is consequential, its answer is other people's words | `posture-stated`, `posture-conflict`, `posture-verb` |
| No credential or secret is an argument | `param-sensitive` |
| Other people's words are marked; a whole account or card number is never answered | `untrusted-content`, `answer-unmasked` |
| Arguments in camelCase, an id spelled `…Id` | `param-case`, `param-id` |
| An argument is described when its name does not say what it is | `param-described` |
| A search or a list can be limited, to fifty at most | `limit` |
| A tool says what it answers with, and shows a call and its answer that fit its schemas | `output-schema`, `examples`, `example-invalid` |
| A page registers a dozen tools at most, about 3,500 tokens | `page-tools`, `page-tokens` |
| A tool that needs a sign-in says so (this repository's rule) | `requires-auth` |
| Every reason a tool refuses for has its standard code (this repository's rule) | `error-codes` |

Held to those practices, the sites' own tools break them where the two designs
differ: verbs outside the vocabulary (`book_`, `quote_`, `sign_`), no
Schema.org mapping, hints left to be read off the effect, passwords and card
codes as arguments, no examples. That report (`--as webmcp-common`) is the list
of what `common@1` does otherwise.

Not yet held: a Schema.org name is checked for its shape, not against the
vocabulary itself; and no planner proves that a journey's path through a
toolset is the shortest.

### How a toolset's tools answer

A toolset is served one of two ways (`serving` in its catalog):

- **`described`**, as every cuj-v2 site has answered so far: a result is JSON
  text; a refusal is `{ error, message, retryable }` with the site's own reason
  code; a page registers a hint only when it is true.
- **`envelope`**, the shape the catalog asks of a site: a result is the JSON
  itself; a refusal is `{ error: { code, message, retryable, field?, reason } }`
  with one of ten standard codes (`NOT_FOUND`, `INVALID_ARGUMENT`,
  `AUTH_REQUIRED`, `PERMISSION_DENIED`, `OUT_OF_STOCK`, `UNAVAILABLE`,
  `CONFLICT`, `RATE_LIMITED`, `USER_ACTION_REQUIRED`, `INTERNAL`) and the
  site's own reason beside it; arguments that do not fit the schema are refused
  the same way, naming the argument; something that went wrong inside the site
  says `INTERNAL` and nothing of what it was; and a page registers all three
  hints on every tool.

## What holds it

- `node tools/tool-catalog.mjs --check`: every toolset's catalog file is what
  the code gives.
- `node tools/toolset-lint.mjs`: every toolset keeps the rules of its own
  profile.
- The sites' unit tests, on real Postgres: `apps/stays/src/toolsets.test.ts`
  holds each figure a `common@1` tool answers (a price, a change, a refund) to
  the figure the site's own tool gives, and what each leaves in the ledger;
  and holds `common-per-page@1` to `common@1` tool for tool, its placement to
  the site's own, and a booking walked page by page to the same rows.
- The gateway's tests hold each toolset's view to its catalog file, and the
  image's copy lines to the catalog files the repository has.
- `node tools/intent-corpus.mjs --check`: every journey's expected calls in
  every toolset are what the sites' translations give, and a translation that
  does not cover a tool a journey calls, or makes a call the toolset's own
  schema refuses, refuses the corpus by name
  (`tools/intent-corpus/cuj2/toolsets.test.mjs` holds the rules).
- The integrity proof's last pass (`tools/intent-integrity/cuj2.mjs`), per
  toolset, against a live stack: in a workspace minted with the toolset, every
  journey it can carry is done by its translated solution through the pages'
  WebMCP tools, each call from a page that registers its tool, in the session
  the person's own sign-in page made. Every state step passes and every write
  came through `webmcp`. A journey with a step the toolset cannot make, or
  whose person has no account to sign in to, is passed over by name.
- `tools/sites-e2e/webmcp-toolsets.spec.ts`, in a browser with WebMCP on: the
  same pages register the toolset's definitions in a workspace minted with it
  and the site's own in one minted with none, and a journey through the
  toolset's tools alone leaves the rows and the ledger the same journey through
  REST leaves. `webmcp-native.spec.ts` holds the sites' own tools as before.

## Not in this change

- `common@1` and `common-per-page@1` for market, when the catalog publishes
  commerce.
- The webmcp-evals suite (`compose/specs/cuj-v2.webmcp-evals.json`) holds the
  sites' own calls only. A toolset's calls are in the corpus, beside them
  (`expectedCallByToolset`).
- The verdict does not say which toolset a workspace was served; a platform
  reads it from the workspace (`GET /api/workspaces/<id>`).
- Toolsets kept as files, for a deployment on Kubernetes: the chart sets
  `BENCHME_TOOLSET`, and mounts no directory yet.
