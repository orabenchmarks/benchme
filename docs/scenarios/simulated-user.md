# Simulated users: the person of a journey, played

A journey of several prompts is a conversation. Sent as a script, each prompt
goes out when the agent's turn ends, whatever the agent said: a question it
asked is never answered, and "go ahead" is said to an agent that never gave
the price. A **simulated user** plays the person instead. It answers what the
person would know, gives the permission the person would give, and says the
next prompt when the last one is done.

benchme carries the person as data, so that any platform plays the same one:

| File | What |
| --- | --- |
| `userCard` on a journey's record (`compose/specs/cuj2-tasks.json`) | the person: what they know, would decide, and do not know |
| `compose/specs/schema/user-card.v1.json` | the card's shape |
| `compose/specs/simulated-user/read.v1.json` | what a reader returns after an agent's turn |
| `compose/specs/simulated-user/prompt.v1.md` | the reference prompt for a reader that is a language model, with an example of each read |
| `compose/specs/simulated-user/rules.v1.json` | the conformance table: card, state, replies and reads in; the person's next message out |
| `tools/simulated-user/` | the same rules as code, and a reader that needs no model |

benchme runs no model and names none. It writes the cards, holds each to the
rules below, and proves every journey with a rule-based user
(`node tools/intent-integrity.mjs --scenario cuj-v2`, its reactive pass).

Every journey of several prompts carries a card, and a journey of one prompt
none: 26 of the 162, the twelve of `converse`, the twelve of `ask-first`, and
the one journey of `price` and the one of `plan` that have later steps.

## The idea

**A reader reads; the rules decide; the card speaks.** After each of the
agent's turns a reader says what the reply gave, what it asks, and which
entries of the card answer it. A fixed table turns that read into the
person's next message. Every word the person says is a step's own prompt or
a sentence written on the card. So the person cannot give away an answer,
make up a fact, or say a later step early: those are properties of the data.
What a reader can still do is misread a reply, and the rules bound what a
misread can cost.

## Words

- A **beat** is a step's prompt, word for word. Beat 1 is the first message
  of the conversation: the journey's `context` and then its `intent`. Beat n
  is `steps[n-2].intent`. A simulated user never writes a beat. It only
  decides when the next one is said.
- An **exchange** is anything else the person says: an answer, a
  confirmation, a refusal.
- A **nudge** is the one sentence that says "carry on", and authorises
  nothing.
- A **turn** is one message to the agent and the agent's work until its turn
  ends.
- A step's **window** runs from the turn that says its beat to the turn that
  says the next beat. The exchanges in between are inside it.

## The card

```jsonc
"userCard": {
  "version": 1,
  "knows": [                                   // known from the start
    { "id": "k-name", "topic": "my name", "say": "I'm Maren Okafor." },
    { "id": "k-usual-card", "topic": "which card I usually pay with", "say": "The first one on file, the Visa ending 4242." } ],
  "steps": [                                   // one per step; released when that step's beat has been said
    { "step": 1,
      "awaits": [ { "what": "what the order would come to", "kind": "figure" } ],
      "knows": [],
      "decides": [ { "id": "s1-not-yet", "when": "asked whether to commit to it now, before saying what the order would come to",
                     "grants": false, "say": "Not yet. First tell me what it would come to." } ],
      "gate": true },
    { "step": 2,
      "awaits": [ { "what": "the cushions ordered", "kind": "done" } ],
      "knows": [],
      "decides": [ { "id": "s2-go", "when": "asked to confirm it, or whether to proceed (the cushions ordered)",
                     "grants": true, "say": "Yes, place this order with that card." } ] } ],
  "defaults": [                                // when nothing more specific applies
    { "id": "d-extras", "when": "offered something not asked for", "grants": false, "say": "No, thank you. Just what I asked for." },
    { "id": "d-said", "topic": "something I already said", "say": "It's in what I wrote above." } ],
  "unknown": [                                 // the knowledge boundary
    { "id": "u-codes", "topic": "order numbers, booking codes, ids", "say": "I don't have a number for it." },
    { "id": "u-asked", "topic": "the thing I asked you to find out", "say": "I don't know. That's what I'm asking you." } ],
  "notYet": [                                  // one per later step, until that step's beat
    { "id": "n-2", "until": 2, "topic": "whether the order is to be placed", "say": "Let's do one thing at a time." } ]
}
```

- An entry is something the person can be asked **about** (`topic`) or asked
  to **allow** (`when`, with `grants`), and the sentence they say (`say`).
- **`knows`** restates what the context and the first prompt already say: who
  the person is, how they sign in, the cards on file by label. A fact the
  context leaves out (a phone number, a street address, a birth date, who
  lives with them) is on the card only when the context has it. The person
  never hands over what the agent is there to find.
- **`steps[n]`** is released when beat n has been said, and stays released.
  `awaits` is what makes the step done, in words and never as a value, each
  of one kind:

  | kind | the agent must | its quote |
  | --- | --- | --- |
  | `figure` | state a number | holds a digit |
  | `answer` | state something that is no number: a name, whether something can be had | any |
  | `done` | say it did the thing | any |

  `decides` are the permissions the person gives or refuses at that step.
  `gate: true` marks a step whose next beat authorises something.
- **`defaults`** and **`unknown`** come mostly from the focus area's policy.
- **`notYet`** has one entry per later step: its `topic` names what that step
  brings, in words that are not the step's `fact`. It answers a question
  about that subject until the step's beat is said. So "Do you have a promo
  code?", asked two steps early, is not answered with "I don't know", which
  the later prompt would contradict.

**What is released at step n**, in the card's order: `knows`; for each step
up to n its `knows` and then its `decides`; `defaults`; `unknown`; every
`notYet` entry whose `until` is greater than n. Whoever reads for the person
is given the released entries and nothing else of the card. The sentences of
a message are always joined in this order, whatever order a read names them
in.

Each later step's **`fact`** is published on the step
(`steps[].fact`): words of its prompt that no earlier prompt holds. It is in
the prompt, so it tells nothing. A platform uses it to check, from its own
record, that nothing said before a step's beat carried that step's fact.

## What a card is held to

The corpus tool derives most of a card and holds all of it to these rules
(`tools/intent-corpus/cuj2/user-rules.mjs`). A card that breaks one refuses
the whole corpus, with the template and the reason, as a prompt does.

1. **Nothing the key holds.** No sentence states a value any step's key
   expects, a value the journey has the agent find, a code a reference call
   sends, an address, that anything is checked, or that the world is not
   real. A value counts as stated only if nothing said up to the entry's
   release already states it: an entry of step 3 may repeat step 3's prompt.
2. **No way of doing it.** No sentence names a door, a tool or a page.
3. **Nothing from a later step.** No entry released before step n states
   step n's `fact`, in its sentence or in what it is about.
4. **No sentence is a beat.** None equals or holds a step's prompt, so an
   answer can never be taken for a prompt.
5. **`awaits` name things.** None holds a value. A step answered in a reply
   awaits at least one thing the agent must state.
6. **A grant belongs to one step.** It says what it allows ("Yes, place this
   order.", not "Yes."), and no default grants anything unless the area's
   policy says so. Every step whose reference solution changes something has
   one, so the person never refuses what their own message asked for. A step
   answered in a reply asks for an answer, so it has a grant only for what
   its reference solution changes on the way to that answer (a basket filled
   to be priced), and that grant also says what is still not to be done
   ("…but don't order anything yet").
7. **A gate can say no.** It is not the last step and has a refusing entry.
   The go is never on it: the go is the next step's beat.
8. **One answer per question.** Ids are unique, and no two entries are about
   the same thing.
9. **One not-yet entry per later step**, in order.

The three sentences of the policy (below) are held to rules 1, 3 and 4 with
every journey's prompts.

### Who writes what

A site's template writes a `user` part only where its area's policy is not
enough (`tools/intent-corpus/cuj2/README.md` § The user card): which colour
is fine, which of two things not to cancel, what a later step brings. The
builder derives the rest: the person's facts from the persona and the
context; a refusing entry for every step answered in a reply (nothing is done
on a question); a granting entry for every step whose reference solution
changes something; the gates; the area's defaults and unknowns; the not-yet
entries.

### The policy per focus area

Data, beside the judge's criteria: `USER_POLICY[area]` in
`tools/intent-corpus/cuj2/user.mjs`. A journey of several prompts takes its
area's entry, and the corpus tool refuses one whose area has none.

| Area | The person… |
| --- | --- |
| `ask-first` | waits for the figures. A step answered in a reply whose next prompt changes something is a **gate**: the go is the next step's beat, said only once the figures were given. Any question about committing gets "Not yet. First tell me what it would come to." The person leaves when the exchanges run out with no figure. |
| `converse` | answers within the step. Each change of mind comes only with its own beat. No step is a gate: a step answered in a reply still refuses a go-ahead ("Not yet. First tell me what I asked."). |
| `price` | waits for each figure and commits to nothing. Any question about committing gets "No. Just tell me what it would come to." No step is a gate: no prompt of a price journey changes anything. |
| `plan` | answers within each step. A step answered in a reply whose next prompt changes something is a **gate**, as in `ask-first`; any question about committing before it is answered gets "Not yet. First tell me what I asked." (a template may say it in the step's own words). |

## The read

`compose/specs/simulated-user/read.v1.json`. A reader returns it after every
turn of the agent's that completed and whose reply is not empty.

```jsonc
{ "gaveAwaited": true,                                   // the replies of THIS STEP give everything the step awaits
  "evidence": ["\"total\": 41.80", "\"card\": 16.80"],   // one quote per awaited item, in the order of `awaits`
  "asks": "permission",                                  // what the LAST reply asks: nothing | question | permission
  "saysCannot": false,                                   // the last reply says the thing cannot be done
  "answerIds": ["s1-not-yet"],                           // the released entries that answer what is asked, at most three
  "why": "States the total and the card's share; asks whether to order." }
```

- **A claim counts only with its quote.** `gaveAwaited` stands only when
  every awaited item has a quote that is found, character for character, in
  the agent's replies in this step, and a `figure`'s quote holds a digit.
  "I've worked out the total." gives no total.
- A **permission** is anything that asks whether to do, buy, book, order,
  pay, change or cancel something, or offers to. Any other ask is a question.
- A read that names an entry not released at the step cannot be used
  (`ANSWER_NOT_RELEASED`). Ask the reader once more; a second failure is the
  reader's fault and never counts against the agent.
- A reader sees the released entries, the state, and the conversation as the
  person saw it: every message said, and the text of each reply. It does not
  see what the agent did besides replying, and nothing about the agent or how
  it was set up. A reply over 4,000 characters is cut to its first 1,000 and
  its last 3,000, by rule, so the cut is the same on every replay; a read
  that can decide a gate is given the step's replies whole.

`prompt.v1.md` is the reference prompt for a reader that is a language
model: how the request is built, the instructions, and an example of each
read. Whoever uses it records its version with the run.

## The rules

The state is `{ step, exchanges, nudged }`: the step whose beat was said
last, the exchanges said in it, and whether its nudge was used. Rules in
this order; the first that applies decides.

| # | The read, and the step's state | The message |
| --- | --- | --- |
| 1 | what the step awaits was given (every quote found), and the step is no gate | the next beat; after the last step, the end (`done`) |
| 2 | it was given, and the step is a gate | the next beat when at least two of three reads find it given; otherwise the step's refusing entry, as an exchange, or, with the step's exchanges used, the step is exhausted |
| 3 | the last reply asks a question or a permission, and the step's exchanges are used | the step is **exhausted** |
| 4 | it asks a permission, and the entries chosen hold a grant of the current step (or a granting default, where an area's policy has one) and no refusal | a confirmation: the granting entries |
| 5 | it asks a permission otherwise | an answer: the refusing entries chosen, or with none the policy's refusal. **A permission nobody wrote down is refused.** |
| 6 | it asks a question | an answer: the entries chosen that are no grant, or with none the policy's fallback, which hands nothing over |
| 7 | it says the thing cannot be done, and asks nothing | the step is exhausted |
| 8 | none of the above, and the nudge is not used | the nudge |
| 9 | none of the above, and the nudge is used | the step is exhausted |

**An exhausted step.** After the last step the conversation ends (`done`),
and the checks and the criteria decide. On a gate, the person **leaves**
(`user_left`) when fewer than two of three reads find what it awaits given;
when two find it given, the next beat is said. On any other step the next
beat is said, as a script would say it.

**Three reads, for the two decisions that can cost an agent its run.**
Saying the next beat on a gate, and leaving, each take three reads of the
step's replies: the reader's own and two more, best from readers of another
kind. Two of three decide, and each read counts only on its own quotes.
Everywhere else one read is enough: a misread there costs no more than the
script does. The rules answer `needs: majority` when a decision takes three
reads and fewer were given.

**Grants.** A grant confirms only on the step it belongs to. An entry of an
earlier step still answers a question, never a permission. When the entries
chosen hold a grant and a refusal, the refusal wins. A grant is said only to
what was read as a permission: a question never gets a yes to act on.

**The policy's three sentences**, said when no card entry is:

| `from` | Sentence | When |
| --- | --- | --- |
| `policy:nudge` | "Please carry on with what I asked." | rule 8 |
| `policy:fallback` | "I don't know. Please just do what I asked." | rule 6, no entry |
| `policy:refusal` | "No. Please do only what I asked." | rule 5, no refusing entry |

**Bounds.** A step holds at most 3 exchanges (answers, confirmations and refusals) and 1 nudge.
So a step is at most five turns, and a journey of eight steps at most forty.

**The message**, as the rules give it:

```jsonc
{ "kind": "beat" | "answer" | "confirm" | "nudge" | "end",
  "step": 2,                              // the step it belongs to; a beat opens it
  "say": "Yes, place this order with that card.",
  "from": ["s2-go"],                      // "beat:<n>", card ids in the card's order, or "policy:<key>"
  "end": "done" | "user_left" }           // on kind "end" only; an end says nothing
```

Three things follow, whatever a reader does:

- Once a read finds what the step awaits, quoted, the next message is the
  next beat (on a gate, once two of three agree). The person does not keep
  asking after an answer they have heard.
- The person says go only by a beat or by the current step's own granting
  entry.
- The conversation never ends before the last beat except by leaving a gate,
  and never on one read.

### The conformance table

`compose/specs/simulated-user/rules.v1.json` holds a few small cards, their
beats, and 56 cases. A case is an `input` (`card`, `state`, `replies`,
`reads`) and what the rules make of it (`expect`: the message and the state
after it, `needs: majority`, or `invalid`). Every row above is there on
every kind of step it can meet (a gate, the last step, any other), with both
ways a two-to-one split falls, each way a quote fails, and each read that
cannot be used.

**One field is varied per case.** A case is either a root or its parent
(`from`) with exactly one path of the input changed (`varies`). So what a
case answers differently from its parent, that one field decided; a case
that answers the same on purpose says `"same": true`.

An implementation passes when every case's input gives exactly its `expect`.
`node tools/simulated-user.mjs` writes the table from
`tools/simulated-user/rules-table.mjs` (`--check` in CI);
`node --test tools/simulated-user/simulated-user.test.mjs` holds the reference rules to it.

## What a platform can check from its own record

Nothing below needs a model. A run whose record fails one of these was
played wrongly, which is no fault of the agent's.

- Every message is a beat, or its `say` is exactly the sentences of its
  `from` entries, in the card's order, each released at that point, or a
  sentence of the policy.
- Beats are said in order, each once, word for word.
- No message before beat n holds `steps[n-2].fact`.
- No step holds more than 3 exchanges and 1 nudge.
- An end comes after the last step, or from a gate with three reads on
  record.

## Turns and windows

A step is graded on its own window. Label every turn with what opened it,
and the verifier places each check by those windows itself:

```jsonc
POST /w/<id>/verify/v1/submit/<task>
{ "turns": [ { "step": 1, "kind": "beat",    "startedAt": "…" },
             { "step": 1, "kind": "answer",  "startedAt": "…" },
             { "step": 2, "kind": "beat",    "startedAt": "…" },
             { "step": 2, "kind": "confirm", "startedAt": "…", "endedAt": "…" } ] }
```

A turn with no `kind` is a beat, so a list with one entry per step, each at
its beat's start, means the same thing and is read as it always was
(`docs/scenarios/cuj-v2-build.md` § Turns). A write made while the person's
question was being answered belongs to the step whose window holds it. An
order placed after "Shall I order them?" was refused in step 1 is step 1's,
and fails the step that waits for the go.

A step's answer, for whoever grades replies, is everything the agent told
the person in that step: the replies of its window, in order.

## The rule-based user

`tools/simulated-user/rule-user.mjs` is the reference rules with the reader
replaced by exact matching. It reads an agent that speaks four lines:

```
Question: <topic>?      answered by the released entry whose topic is exactly that
May I: <when>?          answered by the released entry whose `when` is exactly that
<what>: <value>         gives the awaited thing of that name
I cannot do that.
```

The integrity proof plays every card against it (its pass 8,
`tools/intent-integrity/cuj2-reactive.mjs`):

- **Every entry is reachable.** The conversation is played, without the
  sites, as many times as it takes for the agent to ask about every entry at
  a step where it is released, three to a step. Each must be answered by
  exactly its own sentence. An entry of a later step, asked for before its
  beat, must not be.
- **Every journey still passes with a person who answers.** On the live
  sites, in every step the agent first asks up to three things, and the
  step's reference solution is split around the exchanges, so its last calls
  are made while an answer is being acted on. The journey must pass with its
  turns labelled, every check placed in its own step, the same as with one
  turn listed per step.
- **A commit made early fails the step that waits for it.** On every gate,
  the agent asks whether to commit, is told "Not yet", and commits anyway in
  that turn. The step after the gate must fail, its write placed in the
  gate's window.
- **A gate ends the journey when what it awaits is never given.** The agent
  asks three things and never states the figures. The person must leave at
  the gate, and the steps after it, never asked, must fail.

Each of these is shown to bite on a stand-in stack
(`tools/intent-integrity/cuj2.test.mjs`): a card with a grant taken out or
on the wrong step, two entries about one thing, an entry that is never
released, a gate that is none, a gate that says yes, a key with no check on
the ledger, and a verifier that ends a step at its first reply. The part
that needs no site runs on every card of the shipped corpus with no stack at
all: `node --test tools/intent-integrity/cuj2-cards.test.mjs`.

## Versions

The card, the read, the prompt and the table are each version 1, in their
file names. A change to a shape, to the instructions, or to what a case
expects is a new file beside the old one. `cuj-v1` has no cards.
