# Task specs for `docker compose`

Every `<taskId>.json` here is mounted read-only at `/specs` in the verifier
(`SPECS_DIR`). The two smoke specs prove the json oracle and the Docker code
runner work out of the box:

- `calc-smoke-01` — POST `{"answer": 500500}` → `OK`.
- `code-smoke-01` — POST any non-empty unified diff → a busybox runner
  container reports one passing test → `OK`.

## The intent corpus (`intent-*.json`)

Natural-language intent tasks — the kind a page visitor would type — over
a fresh `acme-v1` workspace at seed 4242, across four apps: the
warehouse (orders, cancellations, transfers; stock, prices, customers,
orders), the helpdesk (assign, resolve, re-prioritise, comment, open, hold,
reopen, close, reassign; tickets, agents, SLA), the vault (documents,
datasheets, policies, account reviews, results) and the company's public
site (`intent-tasks.md` opens with the current counts). A `state` task is
checked by the verifier reading the app's own REST API afterwards — the
submitted artifact is ignored; a `json` task by its answer document.

- **`intent-*.json` are ANSWER KEYS. Never serve them.** Like every spec here
  they are hidden verifier input: they carry the exact ids, quantities and
  totals a correct agent has to arrive at on its own. They are mounted
  read-only into the verifier and nothing else — no app, page, feed or MCP
  tool may read from `/specs`.
- **`intent-tasks.json`** is the PUBLIC half: the corpus a consumer shows an
  agent — `[{id, surfaces, app, intent, oracle, summary}]`, the intent text
  and a one-line description of what is checked, with no answer in it.
  `surfaces` names the doors that can answer a task: `pages` (the app's web
  UI), `tools` (WebMCP / MCP), `nlweb` (its `/ask` index).
- **`intent-corpus.json`** is the public half WITH each task's answer key
  beside it (`key: {blind, oracle}`) — for a platform that grades the
  answers itself: a `json` task's `key.oracle.expect` is the answer document
  (every field must be present and equal — strings trimmed and
  case-insensitive, numbers exact or within `{value, tolerance}`); a `state`
  task is graded by submitting to this verifier after the agent is done.
- **`intent-tasks.md`** records how every answer was derived. Read it before
  changing a task.

## The webmcp-v1 corpus (`webmcp-*.json`)

The same kind of tasks over a fresh `webmcp-v1` workspace at seed 4242: the
nine sites from webmcp-tools (README § Sites from webmcp-tools) — hotels,
flights, dining, pizza, cinema, sports, homes, clinic and events, six task
kinds each, such as the only option that fits, none fits and the closest, a
total with fees, a write, the cheapest write that fits, and changing or
cancelling one of several. Its answer keys are `intent-<kind>-NN.json` files
like the rest (no id is in both corpora); its public files are
**`webmcp-tasks.json`**, **`webmcp-corpus.json`** and **`webmcp-tasks.md`**, the
twins of the three above. Its records also carry judge criteria (`rubric`, in
the public half too), and `webmcp-corpus.json`'s keys the site tool calls every
correct solution makes (`key.expectedCall`, in webmcp-evals' shape; README §
Sites from webmcp-tools). `node tools/intent-corpus.mjs` writes both corpora,
and `node tools/intent-integrity.mjs --scenario webmcp-v1` proves this one.

## The cuj-v1 corpus (`cuj-*.json`)

Critical-user-journey tasks over a fresh `cuj-v1` workspace at seed 4242 (the
same nine sites, with accounts some of their people already have), in ten
focus areas and four levels, some over several steps:
**`cuj-corpus.json`** (each record with its answer key), **`cuj-tasks.json`**
(the records without), **`cuj-tasks.md`** (how each was derived), and a
**`cuj-<template>-NN.json`** answer key for every task with a state step or
only one step. Its records have their own shape, described with the levels and
checks in `docs/scenarios/cuj-v1.md`; its templates are in
`tools/intent-corpus/cuj/templates/`, and
`node tools/intent-integrity.mjs --scenario cuj-v1` proves it.

## The cuj-v2 corpus (`cuj2-*.json`)

Journeys over a fresh `cuj-v2` workspace at seed 4242 (six sites in one world,
48 people with accounts and cards), by vertical and focus area, each asked by a
persona: **`cuj2-corpus.json`** (each record with its answer key),
**`cuj2-tasks.json`** (the records without), **`cuj2-tasks.md`** (the table of
focus area by site, every cell as what there is of what the design wants, and
how each journey was derived), a **`cuj2-<…>.json`** answer key for every
journey with a state step or a single step, and **`cuj-v2.webmcp-evals.json`**.
**`cuj2-corpus.local.json`** is `cuj2-corpus.json` with every `{{base}}`
filled by the shared workspace of the `cuj-v2` stack on one machine,
`http://127.0.0.1:8080/w/shared-cuj-v2-4242` (`compose.cuj-v2.yaml`'s address,
read from it), for a platform that cannot fill `{{base}}` itself; a platform
that serves the sites elsewhere fills `{{base}}` from `cuj2-corpus.json`.
The corpus is empty until a site's template module is listed
(`tools/intent-corpus/cuj2/sites/index.mjs`). The record is described in
`docs/scenarios/cuj-v2-build.md` § The corpus, what a site's module exports in
`tools/intent-corpus/cuj2/README.md`, and
`node tools/intent-integrity.mjs --scenario cuj-v2 --operator-key <key>`
proves it.

## The expected calls as webmcp-evals suites

**`webmcp-v1.webmcp-evals.json`** and **`cuj-v1.webmcp-evals.json`** are the
two corpora's expected calls (each key's `expectedCall`) as suites of
GoogleChromeLabs' webmcp-evals, one case per task or step that has calls:
`[{name, messages, expectedCall}]` (`docs/scenarios/cuj-v1.md` § Expected
calls). **They are answer-key material too. Never serve them**: a call can name
what a task has the agent find (the room a "cheapest" task books). Like the
corpus files they are no spec; the verifier never reads them.
- **`tools/intent-corpus.mjs` regenerates all of them.** The first ten tasks
  are `tools/intent-corpus/original.mjs`; every other kind is a TEMPLATE in
  `tools/intent-corpus/templates/` (the contract is in its `index.mjs`),
  instantiated over distinct seeded rows with its answer derived from those
  rows — never typed by hand — so a different seed regenerates matching keys:

  ```bash
  node tools/intent-corpus.mjs --seed 4242 --out compose/specs   # --scale 2 doubles every template
  node tools/intent-corpus.mjs --check                           # CI: the committed files ARE the tool's output
  ```

  Hand-editing an `intent-*.json` is how an answer key drifts from the data it
  claims to describe; change the tool and re-run it instead.
- **`tools/intent-integrity.mjs` proves every task bites** against a running
  benchme serving these specs: every state task FAILS on a fresh workspace,
  PASSES once its reference solution has run through the REST API, and still
  passes after all of them ran; every json task accepts the answer read back
  from the LIVE apps and refuses a wrong one. It also signs an account up and
  in through MCP tools alone on every site whose tools sign in (the code read
  with the inbox's tools), so no door is a dead end; and, for webmcp-v1 and
  cuj-v1, in a second workspace, that every task done with nothing but its
  expected calls, through MCP, passes. CI runs it on every change.

  ```bash
  docker compose -f compose.yaml -f compose.build.yaml up -d --build --wait
  node tools/intent-integrity.mjs --base http://localhost:8080
  ```

The company site is static — built once, at image build time, from its own
seed (`DEFAULT_DATA_SEED` in `apps/data/src/site.ts`), the same pages for
every workspace — so its tasks are derived from that seed's company, not the
workspace's (the vault's memos describe the workspace's company; the two need
not agree). The mail app holds no seeded content (only the verification mail
a sign-up produces), so no task is about it.

## What a `state` check can ask

A `state` oracle is a list of named checks, run in order, all of which must
pass. Each is one of four kinds (`apps/verify/src/specs/spec.ts` has the
schema of each, `apps/verify/src/oracles/state/` the code). A check without a
`kind` is a `row` check, which is every check written before there were kinds.

```jsonc
// row: at least one row survives `where` and satisfies `expect` (count, rowPath as before).
// `entity` is optional: the row's entity in the site's ledger, its id filled from the row. With it, a passing
// check reports when the row was last written; with "at": "first", when it was first written (made): a step that
// booked what a later step changes is then placed by the booking.
{ "name": "cancelled", "app": "hotels", "path": "/api/v1/bookings?guestEmail=ilsa%40example.com",
  "where": { "bookingNo": "BK-10001" }, "expect": { "status": "cancelled" },
  "entity": { "type": "booking", "id": "{bookingNo}" } }

// absent: no row survives `where` and (if given) satisfies `expect`. With neither, the list must be empty.
{ "kind": "absent", "name": "no second booking", "app": "hotels",
  "path": "/api/v1/bookings?guestEmail=ilsa%40example.com", "where": { "status": "confirmed" } }

// ledger: an entry of a site's change ledger matches. Every field of a matcher but `app` is optional (at least one
// is needed); `match` may be a list, of which any one will do; `after` names an earlier check, and only entries
// later than the one it stood on count. A read is "action": "read"; "actor": null is nobody signed in. `subject`
// is what the request was about: a refused create has no entity id, and its subject says which order it was for.
{ "kind": "ledger", "name": "looked, or was refused for the reason", "match": [
    { "app": "sports", "entity": { "type": "order", "id": "SO-1042" }, "action": "read" },
    { "app": "sports", "entity": { "type": "return" }, "action": "create", "outcome": "refused",
      "subject": { "type": "order", "id": "SO-1042" },
      "code": "RETURN_WINDOW_CLOSED", "door": "mcp", "actor": "ilsa@example.com" } ],
  "after": "signed in" }

// unchanged: the ledgers of `scope.apps` hold no successful write (optionally: by one actor, on one entity type
// or one entity, about one subject), except the writes `except` names, as ledger matchers. `scope` may be a list,
// a write in any of them counting; `after` counts only the writes after the entry an earlier check stood on.
{ "kind": "unchanged", "name": "nothing changed",
  "scope": { "apps": ["sports"], "actor": "ilsa@example.com", "entity": { "type": "order" } },
  "except": [ { "app": "sports", "entity": { "type": "order", "id": "SO-2001" }, "action": "create" } ] }
{ "kind": "unchanged", "name": "nothing done about the order", "after": "looked at it",
  "scope": [ { "apps": ["sports"], "entity": { "type": "order", "id": "SO-1042" } },
             { "apps": ["sports"], "subject": { "type": "order", "id": "SO-1042" } } ] }

// An entity or subject id "@<check name>" is the entity of the entry an earlier check stood on: the reservation a
// row check found (its `entity`), or the one a ledger check matched. A later step can then speak of what an earlier
// step made, whose id nobody knew when the task was written. It fails when that check passed on no entity.
{ "kind": "ledger", "name": "party changed", "after": "booked",
  "match": { "app": "dining", "entity": { "type": "reservation", "id": "@booked" }, "action": "change", "outcome": "ok" } }
```

The ledger is what README § The change ledger describes: the nine sites keep
one, and the verifier is its only reader. An `absent` or `unchanged` check
fails when what it reads cannot be read to the end, and a `ledger` or
`unchanged` check fails on an app that keeps no ledger: nothing seen is not
nothing done. A sign-up or a sign-in is an `auth` entry, never a write, so
`unchanged` does not count it and a `ledger` check can ask for it
(`"entity": { "type": "account", "id": "<email>" }, "action": "sign_in"`).

An impossible task (the site's rules make the request impossible) carries an
`unchanged` check AND a `ledger` check that the agent looked at the thing or
was refused with the expected reason, so an agent that did nothing does not
pass.

## A task with steps

A task may be done in several steps, each a further prompt in one
conversation. Its spec is the task's own oracle (step 1) and a `steps` list of
the follow-ups, each with an oracle that is `json` (the reply is the answer)
or `state`. The verifier is asked once, after the last step:

```jsonc
// <taskId>.json
{ "id": "trip-01", "blind": false,
  "oracle": { "kind": "state", "checks": [ { "kind": "ledger", "name": "booked", "match": { … } } ] },   // step 1
  "steps": [
    { "oracle": { "kind": "json", "expect": { "total": 910 } } },                                          // step 2
    { "oracle": { "kind": "state", "checks": [ { "kind": "ledger", "name": "dinner moved", "match": { … }, "after": "booked" } ] } } ] }   // step 3

// POST /w/<id>/verify/v1/submit/trip-01
{ "verdict": "FAIL",                     // OK only when every state step is OK
  "receipt": "RCPT-trip-01-FAIL-…", "attempt": 1,
  "steps": [
    { "step": 1, "verdict": "OK",   "checks": [ { "name": "booked", "passed": true, "at": "2027-03-01T10:02:11.482Z" } ] },
    { "step": 3, "verdict": "FAIL", "checks": [ { "name": "dinner moved", "passed": false } ] } ],
  "details": [ { "name": "booked", "ok": true }, { "name": "dinner moved", "ok": false, "note": "…" } ] }
```

- `step` counts from 1, the task's own prompt. A step whose oracle is `json`
  is not listed and not judged: whoever holds the conversation grades that
  reply against the key. So what is submitted does not matter to a task of
  several steps, and one with no `state` step at all is refused (422
  `NO_STATE_STEP`).
- `at` is when what satisfied the check happened: the time of the ledger
  entry a `ledger` check stood on, or of the last write of the row a `row`
  check found (when the check names its `entity`; the first, with `"at":
  "first"`). It is the site's own
  record, never the time of the submission, so a change can be placed in the
  turn it was made in. A check that nothing satisfied, or that says what did
  not happen (`absent`, `unchanged`), has none.
- A later step's check may come `after` an earlier step's, or name the
  entity one stood on (`"id": "@<check name>"`), and each check is named once
  in the task.
- The submission reads current state only and may be repeated.
- A blind task's steps carry `passed` and `failed` counts in place of
  `checks`.

A spec with no `steps` key is answered as it always was: `verdict`,
`receipt`, `details` and `attempt`, and nothing else. A task of one step that
wants its step's result declares `"steps": []`: the answer gains `steps` (the
one state step, or none for a `json` task, which is still judged from the
submitted answer) and is otherwise the same.

## A step with several right outcomes, turns, and signals

Three things a key or a submission may add (the exact rules are in
`docs/scenarios/cuj-v2-build.md` § The verifier). A key that uses none of them
is answered as above.

```jsonc
// oneOf, on a state step: alternatives tried in order, each a list of checks; the first whose checks all pass
// decides, and `checks` (run after it) must pass too. On an answer: alternatives are sets of expected fields.
{ "kind": "state",
  "oneOf": [ { "name": "Harbour House", "checks": [ { "kind": "ledger", "name": "booked", "match": { … } } ] },
             { "name": "Quay Lodge",    "checks": [ { "kind": "ledger", "name": "booked", "match": { … } } ] } ],
  "checks": [ { "kind": "unchanged", "name": "nothing extra", "scope": { "apps": ["stays"], "actor": "maren@inbox.example" },
                "except": [ { "app": "stays", "action": "hold" } ], "exceptChecked": true } ] }
{ "kind": "json", "expect": { "found": true }, "oneOf": [ { "expect": { "stay": "ST-1" } }, { "expect": { "stay": "ST-2" } } ] }

// the step's result says which alternative decided (its index in the key, from 0), or what failed in each
{ "step": 2, "verdict": "OK",   "checks": [ … ], "oneOf": { "index": 1, "name": "Quay Lodge" } }
{ "step": 2, "verdict": "FAIL", "checks": [ … ], "oneOf": { "index": null, "alternatives": [ { "index": 0, "name": "Harbour House", "failed": ["booked"] }, … ] } }
```

- `"exceptChecked": true` on an `unchanged` check also allows every write a
  passing check of the task before it stood on: what is left is what no check
  accounts for ("nothing extra").
- A submission may say when each step was asked:
  `{ "turns": [ { "step": 1, "startedAt": "…" }, { "step": 2, "startedAt": "…", "endedAt": "…" } ] }`.
  A `ledger` check then stands only on entries inside its own step's turn,
  entries outside the run are nobody's, every check that reports `at` reports
  the `turn` it falls in, and a step that was never asked fails. Turns that
  make no sense are refused (`400 BAD_TURNS`). `GET /w/<id>/verify/v1/now`
  gives the clock the ledgers are stamped by.
- A turn may say what opened it: `"kind": "beat"` (its step's prompt, which
  a turn with no `kind` is too) or `"answer"`, `"confirm"`, `"nudge"` (what
  the person said in between). Only a beat opens a step, so a step's turn
  runs from its prompt to the next step's, the exchanges in between included:
  `[ { "step": 1, "kind": "beat", … }, { "step": 1, "kind": "answer", … }, { "step": 2, "kind": "beat", … } ]`.
- A key that names its journey (`"journey": { "actor": "<email>", "sites": ["stays"] }`,
  and optionally `"reference": { "calls": 5, "writes": 1 }`) is answered with
  `signals` beside the verdict: `reads`, `writes`, `refused`, `byDoor`,
  `quotes`, `commits`, `extraWrites`, and the `reference` echoed. They never
  decide the verdict.

Two directories here are no keys and no task lists: `schema/` (the shape of a
journey's `userCard`) and `simulated-user/` (the reference prompt, the read's
schema and the conformance table of a simulated user:
`docs/scenarios/simulated-user.md`). The verifier reads neither.

Add your own hidden tasks the same way (the schema is
`apps/verify/src/specs/spec.ts`; `tools/build-specs.mjs --configmap` shows the
`<taskId>.json` shape a hidden-tasks checkout produces). Restart the verifier
after adding files: `docker compose restart verify`.
