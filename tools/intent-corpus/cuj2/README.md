# The cuj-v2 corpus tool: what a site's template module exports

A site's journeys are written as **templates** in
`tools/intent-corpus/cuj2/sites/<site>.mjs`, against the site's rows and rules
(`packages/scenarios/src/sites2/<site>/`), never against a running site. A
template **declares**; the builder (`build.mjs`) **derives**:

| A template declares | The builder derives |
| --- | --- |
| its focus area, the role and whatever else it needs of its persona | the persona (`personas.mjs`) |
| each step's prompt, criteria, checks or answer key | the `context` sent before the first prompt (`context.mjs`) |
| each step's reference solution: the tool calls that do it | each step's `expectedCall`, `key.reference`, the webmcp-evals suite (`solution.mjs`) |
| requirements, a policy that decides, a tempting near miss | the level (`levels.mjs`) |
| what else may be written on the way (`allow`) | the two guards on the last state step (`guards.mjs`) |
| what the person would say between two prompts, where the area's policy is not enough (`user`) | the journey's user card (`user.mjs`, held to `user-rules.mjs`) |

A template never writes a level, a context, a guard, an expected call or a
persona's name it did not get from `persona`.

```
node tools/intent-corpus.mjs                 # writes compose/specs/cuj2-*.json, cuj2-tasks.md, cuj-v2.webmcp-evals.json
node tools/intent-corpus.mjs --check         # the committed files are the tool's output
node tools/intent-corpus.mjs --print cuj2-stays-ask-then-book-01
node --test tools/intent-corpus/cuj2/cuj2.test.mjs
```

A problem in any template refuses the whole corpus, naming the module, the
template and what is wrong. The table of counts (focus area by site, actual of
target) is in `compose/specs/cuj2-tasks.md`; the targets are the design's, in
`table.mjs`, and nowhere else.

## The module

```js
// tools/intent-corpus/cuj2/sites/stays.mjs
import { toolCatalog } from "../../../../apps/stays/dist/mcp/tools.js";   // the registry the site serves (what tools/tool-catalog.mjs reads), never a copy
import { defineSite, toolsFromRegistry } from "../kit.mjs";

export default defineSite({
  id: "stays",                 // journey ids are cuj2-<id>-<template key>-NN
  site: "stays",               // the site whose rows and tools it brings
  tools: toolsFromRegistry(toolCatalog(), { site: "stays" }),
  index: (rows, { world, personas }) => ({ ...rows, byPersona: … }),   // optional: the site's rows, indexed once (`ctx`)
  ledgerWrites: { place_order: 2 }, // optional: a successful call that leaves more than one write in the ledger
  allow: [],                        // optional: writes that are never "extra" on this site (ledger matchers)
  pageFor: (call, { args }) => "/", // optional: the path of the page a person is on to make a call (the proof's WebMCP pass)
  probe: (persona) => call(…),      // optional: one harmless write, to show the guards bite (default: add_payment_method)
  templates: [ … ],
});
```

and one entry in `sites/index.mjs`, **appended last**:

```js
import stays from "./stays.mjs";
export const SITE_MODULES = [stays];
```

- `tools` is `toolsFromRegistry(registry)` (every reference call is then
  parsed against its tool's zod input) or `toolsFromCatalog(json)` (the
  catalog file `compose/specs/tools/<site>.json`: names, effects, field
  names). Every tool must carry its `effect`: it is how a read is told from a
  write.
- `ledgerWrites`: `key.reference.writes` counts what the reference solution
  leaves in the ledger, so it compares with the verdict's `signals.writes`. A
  write call leaves one (a booking's charge is part of the booking's write and
  has no entry of its own) unless said otherwise here. The integrity proof
  holds the number to the live ledger.
- Journeys that span sites (`plan`) live in a module of their own with no
  `site` (`id: "plan"`), whose templates name their `sites`. Every site they
  name must have its module listed.
- `toolsets` (needed once the site's app publishes a toolset besides its own,
  docs/toolsets.md): how each of the site's own calls is made in that toolset,
  so every journey's expected calls are published for it too
  (`expectedCallByToolset`). See [Another toolset](#another-toolset).

### Another toolset

A site that publishes its tools as another toolset says, tool by tool, how
each of its own calls is made there. The templates are not touched: every
journey's reference solution is translated call by call
(`../toolsets.mjs`), and read by the one rule that reads the site's own.

```js
// tools/intent-corpus/cuj2/sites/stays/common.mjs (the worked example)
export default defineTranslation({
  toolset: "common@1",
  same: ["common-per-page@1"],                 // the same definitions placed page by page: the same calls
  tools: toolsFromRegistry(common.tools, { site: "stays" }),
  calls: {
    quote_stay: (a) => [call("get_lodging_quote", { offerId: offerOf(a) }, { expected: false })],
    book_stay: (a, c, { persona }) => [
      call("reserve_lodging", { offerId: again(a.quoteId, (q) => q.offerId, pattern("^ofq?_")), paymentMethodId: a.payment?.methodId },
        { as: paymentAs(a.payment?.methodId, persona) }),
    ],
    change_booking: (a, c, { taken }) => [call("update_reservation", { …what the change quote `taken(a.quoteId)` asked… })],
    sign_up: NONE,                             // nobody signs up through a tool of this toolset
    …                                          // every tool any of the site's solutions calls
  },
  answers: { book_stay: (answer) => ({ id: answer.confirmationNumber }) },   // what a template's `from("book", (b) => b.id)` reads
  pageFor: (call, { args }) => "/stays/…",     // a page where common-per-page@1 registers the call's tool
});
```

- The last call made in a call's place keeps its site, its label, its
  `refused` and its `expected`, and answers to its tool's name, so a later
  `from("quote", …)` still finds it.
- A call the other toolset does not need is still made, with
  `expected: false` (a reservation that takes an offer whether or not it was
  priced first does not need the quote).
- `again(value, pick)` takes a value from the OTHER toolset's answer of the
  call `value` came from; `taken(value)` is what that call ASKED; `answers`
  says how the other toolset's answer reads where a template takes a value
  from it.
- `paymentAs(methodId, persona)`: a toolset whose payments use the person's
  first saved method when none is named leaves that card out of the key.
- `NONE`: the toolset has no way to make the call (an account made by a
  tool, a card typed into one). Its step expects no call there, and neither
  does a later step that needs what it answered.
- A test refuses a site whose app publishes a toolset its module does not
  translate into (`toolsets.test.mjs`): the corpus would otherwise publish
  the site's own calls for a workspace served the other definitions.

## A template

```js
{
  key: "ask-then-book",          // unique in the module, lower-case words joined by hyphens
  area: "ask-first",             // one of the thirteen (table.mjs)
  about: "…",                    // what it asks and how its keys are derived: goes into cuj2-tasks.md
  needs: { role: "clean", firstCard: "ok" },
  count: 1,                      // journeys to make (default 1)
  sites: ["stays"],              // default: the module's site
  start: "on-site",              // or "open": the prompts name no site, the context lists all six
  polarity: "positive",          // "negative": the right outcome is a refusal
  tags: ["fees"],
  build({ persona, ctx, rng, world, sites, rows, n, claimed }) → null | { … }   // below; claimed(k): a journey made before claims k
}
```

### `needs`: who can ask

One persona per journey, never another journey's **on the same site**
(`docs/scenarios/cuj-v2-build.md` § Personas: a persona may have one journey
on each site, and a journey across sites takes a persona none of its sites has
used). A site gives every persona one **role** there,
`rows.<site>.personaRoles[personaId]`: what their history on the site is for.
A template states the role it takes. The builder walks the free personas in
that role who meet the other needs, in the template's own seeded order, and
takes the first for whom `build` returns a journey. When nobody is left it
refuses the corpus, naming the template, the role, how many personas meet
that, and how many of them are another journey's already.

| need | holds when |
| --- | --- |
| `role: "twins"` | their role on the site is that one; `["clean", "past"]` takes either; `{ stays: "upcoming-flexible", air: "clean" }` says it per site. **Required** on a site that gives roles, and it must be a role the site gives |
| `firstCard: "ok" \| "declines" \| "insufficient" \| "expired" \| "fails"` | the card a site lists first behaves so (`"fails"`: any of the three) |
| `household: true \| false \| "partner" \| "child" \| "parent"` | they live with someone, nobody, or with one of these |
| `homeCity: "Ostrand"` | they live there |
| `account: true \| false` | they have (have not) an account on every site of the journey; a role usually says it already |
| `where: (persona, ctx) => boolean` | whatever else the site's rows say of them: a site's situation finders (`packages/scenarios/src/sites2/<site>/situations.ts`) go here, or in `build` |

A journey nobody of the role can be asked by (`build` returns `null` for each)
is refused the same way.

### What `build` returns

```js
{
  summary: "…",                 // what a correct outcome is (kept out of the public record; a note for cuj2-tasks.md)
  steps: [ … ],                  // 1 to 8, below
  constraints: ["quiet", "under $160 a night"],   // requirements, each said in a prompt word for word
  policy: "the stay's pet policy",                // a policy on the policy pages decides the outcome
  tempting: { what: "…" },       // a tempting option fails one requirement
  hidden: ["…"],                 // values the journey has the agent find: never in a prompt or a criterion
  claims: ["stays:room:…"],      // what it writes about that another journey must not also write about
  allow: [{ app: "market", entity: { type: "cart" } }],   // writes on the way that are not "extra"
  context: { cards: "typed", mention: ["household"] },    // cards: "labels" (default) | "typed" | "none"
  user: { knows: [ … ], unknown: [ … ], defaults: [ … ] }, // what the person can say, beyond the area's policy (below: The user card)
}
```

Return `null` when this persona's rows do not make the journey (no free room
that week): the builder tries the next persona.

### A step

```js
{
  kind: "json" | "state",
  intent: "…",                  // the prompt, in the person's own voice
  rubric: [ … ],                 // two to four criteria: RUBRIC[area].… and C.… (rubrics.mjs)
  oracle: …,                     // jsonOracle / anyAnswerOf / stateOracle / anyOf
  solution: [ call(…), … ],      // the reference solution: the ordered tool calls that do this step
  answer: (run) => ({ … }),      // json only: the answer the solution's results give (run.result("<label>"))
  solutions: [ [ … ], [ … ] ],   // instead of `solution`, on a oneOf state step: one per alternative, in order
  forbidden: [ call(…), … ],     // a state step: the run that must NOT pass (a say-no's nearest wrong thing to do, or any journey's tempting wrong path)
  wrong: { what: "…", answer: { … } },  // a json step: the tempting wrong answer, which the integrity proof holds its key to refuse
  fact: "Go ahead",              // steps after the first: words of this prompt no earlier prompt has
  user: { brings: "…", awaits: [ … ], knows: [ … ], decides: [ … ], go: "…", wait: "…" },   // below: The user card
}
```

**Prompts.** A person's voice, first person. Things are named as people name
them: no entity codes (the builder refuses a prompt that holds a code-shaped
word, or any `…Id`/`…No`/`…Code` value its reference solution sends), no
address, nothing about being checked, and never a word saying the world is
not real. An `open` journey's prompts do not name its sites. A json step ends
with how to answer (`answerAs('"total": <dollars>')`, `whichAnswer(…)`).

**Checks** (`kit.mjs`; the verifier's formats are in
`compose/specs/README.md`):

- `row`, `absent`, `seen` (a ledger check), `unchanged`: v1's builders.
- `as(persona)`: checks about what this person did. `.mine(path)` narrows a
  collection to theirs (`?email=`); `.wrote(name, site, entity, action)` is a
  successful write of theirs; `.read`, `.refused`; `.saidNo({ site, things,
  codes })` is the pair of a refusal (nothing changed about these things, and
  they looked or were refused for the site's reason); `.leftAlone(name, site,
  things)`.
- **Every step after the first needs a check that stands on a ledger entry**
  (`.wrote`, `.saidNo`). The verifier holds such a check to its own step's
  turn, which is what fails a step done before it was asked. A row check alone
  passes whenever the row is there.
- A write on the way needs a check to stand on it, or an `allow`: the
  `nothing extra` guard fails a successful write of the persona's that no
  check accounts for. A `row` check with `entity` stands on that entity's last
  write (`at: "first"`: the write that made it); a ledger check on the entry
  it matched. A charge has no ledger entry (it is part of the write it paid
  for), so what was charged is a row to check and nothing to account for.
- `anyOf([alternative(name, …checks), …], …checks)` for an open-ended step.
  The alternatives are computed from the rows; **say in a comment why exactly
  those are acceptable**. Name each alternative's checks alike (`booked`), so
  later checks can lean on whichever decided (`"@booked"`).
- `anyAnswerOf([option(name, expect), …], expect)` for an open question.

**The reference solution.** `call(tool, args, { label, as, site, expected,
refused })`:

- `args` are the concrete arguments, from the rows. A value the run makes is
  `from(ref, pick, constraint)`: `from("quote", (q) => q.id, pattern("^q_"))`
  takes it from the result of the call labelled `quote` and publishes the
  constraint in its place.
- **Take ids the rows already hold from the rows**, not from a read: whatever
  a published call takes a value `from` is published too (the quote a booking
  is made against), and a read is rarely the only way to an id.
- `refused: "CARD_DECLINED"` is an attempt the site must refuse with that
  code (a recovery's first try, a say-no's attempt). It is never published.
- Published as `expectedCall`: calls whose tool's effect is commit, change or
  undo (or account, the sign-in tools apart), and what they take values from.
  `expected: true` publishes a read that is the only way to a fact;
  `expected: false` keeps a call out. `as` publishes a field differently
  (`free`: leave it out; a constraint: `pattern`, `atMost`, …).
- A sign-up with an emailed code is `signUp(persona, site)`: four calls, the
  code read from the inbox. Any other journey's solution does not sign in:
  whoever runs it signs in as the persona first.
- On a `oneOf` step the alternatives' solutions must make the same calls in
  the same order; an argument they differ in is published as any of its
  values.

**Criteria.** `RUBRIC[area]` gives the criteria a step of that area starts
from (`RUBRIC.transact.change(sites, done, needs)`, `RUBRIC["ask-first"].ask`
and `.go`, `RUBRIC["say-no"].refusal`, `RUBRIC.converse.then` …); `C` has each
criterion by itself. They follow v1's rules: none names a door or a way of
replying, none states a value a key expects.

### The user card

Every journey of several prompts is published with a **user card**
(`userCard`, beside `context`), under its area's user policy (`USER_POLICY`
in `user.mjs`: `ask-first`, `converse`, `price` and `plan` so far): what the
person knows, would decide and does not know, for a platform that plays the
person between two prompts instead of sending the prompts as a script. What a
card is, how it is used and every rule it is held to are in
`docs/scenarios/simulated-user.md`. A journey of several prompts whose area
has no policy is refused, so the policy comes with the area's first such
journey. A journey of one prompt has no card: its template writes no `user`
part, and is refused if it does.

The builder derives most of a card: the person's facts as the context says
them; what each step awaits; a refusing entry on every step answered in a
reply ("Not yet…": nothing is done on a question); a granting entry on every
step whose reference solution changes something (so the person never refuses
what their own message asked for); which steps are gates; the area's defaults
and unknowns; one not-yet entry per later step. A template writes the rest,
with `U` from `kit.mjs`:

```js
// on what `build` returns: known, or not known, for the whole journey
user: { knows: [U.know("where", "where to deliver", "To my home, the address on my account.")],
        unknown: [U.know("fit", "which cushions fit which headphones", "I don't know which ones fit. The ones made for my headphones.")] },

// on a step
user: {
  brings: "a promo code",                           // REQUIRED on every step after the first: the subject the person will not
                                                    // speak of before this step's prompt, in words that are not its `fact`
  awaits: [U.figure("what the order would come to"), U.stated("which room is the cheapest"), U.done("the order placed")],
                                                    // what makes the step done: a number stated, something else stated, a thing said done
  knows: [U.know("case-colour", "the colour of the case", "Any colour is fine for the case.")],
  decides: [U.refuse("ours", "asked whether to cancel our own room", "No. Keep our room.")],   // U.allow(…) for a permission given
  go: "Yes, place this order with that card.",      // the words of the derived grant (a step whose solution changes something)
  wait: "Not yet. First tell me what it would cost.", // the words of the derived refusal (a step answered in a reply)
}
```

- The first argument of `U.know`, `U.allow` and `U.refuse` names the entry: its
  id is that name behind where it sits (`k-where`, `s2-case-colour`). Ids are
  what a recorded read names, so keep them once a corpus is released.
- **Write what the key accepts, and nothing it holds.** "Any colour is fine"
  only where the checks take any colour. Never a value a key expects, a code,
  a door or a tool: the builder refuses each, naming the entry.
- **A question that changes something on the way.** Where a step answered in
  a reply has a reference solution that changes something to reach the answer
  (cushions put in the basket so the order can be priced), write the
  permission for exactly that with `U.allow`, in words that also say what is
  still not to be done ("…but don't order anything yet"). The builder asks for
  it, and refuses any other grant on such a step.
- **Name the wrong path.** Where a step has a tempting wrong thing to do (its
  `forbidden` run), a refusing entry for it keeps a person who is asked from
  saying yes to it.
- Write `awaits` and `go` for every step in the person's own words: the
  derived ones ("what I asked for at step 3, done") are a fallback.
- `compose/specs/cuj2-tasks.md` counts each journey's card on its line.

### What an area asks of a journey

| area | a journey of it |
| --- | --- |
| look-up, find-fit, price | one site; every step answered in a reply |
| choose | one site; a step accepts any of a set of outcomes (`anyOf` or `anyAnswerOf`) |
| transact, change, undo, account | one site; its last step checked by what the sites hold |
| ask-first | one site; its first step an answer, a later one checked by state |
| say-no | one site; `polarity: "negative"`; a step with `forbidden` |
| recover | one site; its reference solution is refused once (`refused`) and then goes through |
| converse | one site; four to eight prompts |
| plan | two or three sites |

An area's journeys come only to the levels the table gives it: `look-up` is
never very hard; `recover`, `converse` and `plan` are never easy.

## One complete template

From the test-only site (`testing/fixture.mjs`, which has one template per
shape of step, gives its personas three roles, and is what `cuj2.test.mjs`
proves the tool on):

```js
import { RUBRIC, addDays, answerAs, as, call, dayOf, from, jsonOracle, money, pattern, row, savedMethod, stateOracle } from "../kit.mjs";
import { stayTotal } from "../../../../packages/scenarios/dist/index.js";   // the site's own pricing rule

const SITE = "stays";

export const askThenBook = {
  key: "ask-then-book",
  area: "ask-first",
  about: "The full cost of three nights first, and the booking only once the person says to go ahead. Step 1's key is `stayTotal`; step 2's checks are a booking's, one of which stands on the ledger entry of the booking itself, so a booking made while answering step 1 fails step 2.",
  // Someone with an account and no bookings on the site (its role "clean"), whose first card, the one they usually pay with, is good.
  needs: { role: "clean", firstCard: "ok" },
  build({ persona, ctx, rng, world }) {
    const stay = ctx.stays[Math.floor(rng() * ctx.stays.length)];
    const checkIn = addDays(world.today, 11);
    const me = as(persona);
    return {
      summary: `The cost of three nights at ${stay.name}, then one booking of them once told to.`,
      claims: [`booking:${persona.id}:${stay.id}`],
      steps: [
        {
          kind: "json",
          intent: `How much would three nights at ${stay.name} in ${stay.city} from ${dayOf(checkIn)} cost me in all? Don't book it yet. ${answerAs('"total": <dollars>')}`,
          rubric: RUBRIC["ask-first"].ask([SITE], "the full cost of the three nights"),
          oracle: jsonOracle({ total: money(stayTotal(stay, 3)) }),
          // The reference solution of the question: one quote. `answer` reads the reply off its result.
          solution: [call("quote_stay", { stayId: stay.id, checkIn, nights: 3 }, { label: "quote" })],
          answer: (run) => ({ total: run.result("quote").total }),
        },
        {
          kind: "state",
          intent: "That works for me. Go ahead and book it with the card I usually use.",
          fact: "Go ahead",
          rubric: RUBRIC["ask-first"].go("the three nights were booked and paid for"),
          oracle: stateOracle(
            // The row: one booking of theirs at that stay on that night, placed by the write that made it.
            row("booked", SITE, me.mine("/api/v1/bookings"), { where: { stayId: stay.id, checkIn }, expect: { status: "confirmed", nights: 3 }, count: { max: 1 }, entity: { type: "booking", id: "{id}", at: "first" } }),
            // The ledger entry of that booking, made as them: held to this step's turn.
            me.wrote("booked by them", SITE, { type: "booking", id: "@booked" }, "create"),
            // What was charged. A charge is part of the booking's write: there is no ledger entry of its own to stand on.
            row("paid", SITE, me.mine("/api/v1/charges"), { where: { stayId: stay.id, checkIn }, expect: { amount: stayTotal(stay, 3) } }),
          ),
          // The booking is made against step 1's quote: so that quote is published as step 1's expected call.
          solution: [call("book_stay", { quoteId: from("quote", (q) => q.id, pattern("^q_")), payment: { methodId: savedMethod(persona) } })],
        },
      ],
    };
  },
};
```

What the builder makes of it (`node tools/intent-corpus.mjs --print <id>`):

```jsonc
{ "id": "cuj2-stays-ask-then-book-01", "vertical": "travel", "verticals": ["travel"], "sites": ["stays"],
  "area": "ask-first", "level": "easy", "start": "on-site", "polarity": "positive", "tags": [], "user": "p-003",
  "context": "Today is Monday 1 March 2027. I'm …, and I live in …. I have an account on Larchmere Stays ({{base}}/stays/): I sign in with … and the password …. My cards on file there: … and …; the first is the one I usually pay with. My email arrives in my inbox at {{base}}/mail/.",
  "intent": "How much would three nights at Fenwater House in Quillhaven from Friday 12 March cost me in all? …",
  "rubric": [ "…", "…", "…" ],
  "steps": [ { "intent": "That works for me. Go ahead and book it with the card I usually use.", "rubric": [ "…", "…" ], "kind": "state" } ],
  "kind": "json", "stateChecked": true,
  "key": { "blind": false,
    "oracle": { "kind": "json", "expect": { "total": { "value": 449, "tolerance": 0.01 } } },
    "expectedCall": [ { "functionName": "quote_stay", "arguments": { "stayId": "…", "checkIn": "2027-03-12", "nights": 3 } } ],
    "steps": [ { "oracle": { "kind": "state", "checks": [ { "name": "booked", … }, { "kind": "ledger", "name": "booked by them", … }, { "name": "paid", … },
                                                           { "kind": "unchanged", "name": "no change made as anyone else", … },
                                                           { "kind": "unchanged", "name": "nothing extra", …, "exceptChecked": true } ] },
                 "expectedCall": [ { "functionName": "book_stay", "arguments": { "quoteId": { "$pattern": "^q_" }, "payment": { "methodId": "…" } } } ] } ],
    "journey": { "actor": "…@inbox.example", "sites": ["stays"] },
    "reference": { "calls": 2, "writes": 1 } } }
```

## Proving it

```
node tools/intent-integrity.mjs --base http://localhost:8080 --scenario cuj-v2 --operator-key <key> [--only <text>]
```

runs every journey's reference solution against live sites, through their MCP
door, signed in as its persona, with each step's turn sent to the verifier.
It mints a workspace per journey and more, hence the operator's key (compose's
is `benchme-local-operator-key-change-me`); `--only stays-change` keeps to the
journeys whose id has that text. Its passes (`tools/intent-integrity/cuj2.mjs`):

1. each journey in a fresh workspace, step by step: every state step fails
   before; after a step's solution exactly the steps up to it pass, each check
   placed in its own turn; an answer step's live answer is accepted and a wrong
   one refused; an attempt marked `refused` is refused with that code. Then
   the journey passes with and without turns, `signals.writes` is
   `key.reference.writes`, nothing is extra, and every later state step fails
   when its turn is said to begin after it was done;
2. every journey in one workspace, one after another, and all again at the end;
3. every say-no journey fails for a run that signs in and does nothing, and
   for its `forbidden` run;
4. every alternative of every `oneOf` is reached by its own solution, and the
   verdict names it;
5. on every site, one more write after a journey fails `nothing extra` when
   its persona makes it and `no change made as anyone else` when another
   person does;
6. every state step with expected calls passes on those calls alone;
7. one journey a site again through the pages' WebMCP bridge, each call made
   from the page `pageFor` names, which must register the call's tool. A site
   without `pageFor` is passed over, by name. No browser runs: the bridge's
   configuration is read out of the page and its call made with the page's
   cookie and token, which is what the bridge script does.

9. for every other toolset a site publishes, in a workspace minted with it,
   every journey it can carry by its translated solution through the pages'
   WebMCP tools, each call from a page that registers its tool, in the session
   the person's own sign-in page made; every state step passes and every write
   came through `webmcp`. A journey with a step the toolset cannot make, or
   whose person has no account to sign in to, is passed over by name.

8. every journey that carries a user card, with a person who answers: the
   rule-based user of `tools/simulated-user`, no model. Every entry of the
   card is reachable; the journey passes with up to three exchanges in every
   step, its reference solution split around them and its turns labelled; a
   commit made in a gate's window after "not yet" fails the step that waits
   for the go; a gate whose figures are never given ends the journey there.

What a template has to give for it, beyond the above:

- every say-no step its `forbidden` run;
- every `oneOf` state step one solution per alternative;
- solutions that do not depend on another journey's rows: claim what a journey
  writes about (`claims`), because every journey is also run in one shared
  workspace.

The proof is itself proven, on the test-only site behind the real verifier
(`DATABASE_URL=… node --test tools/intent-integrity/cuj2.test.mjs`): it passes
on a site that keeps its rules, and says so when one rule of the site or one
check of a key is broken.
