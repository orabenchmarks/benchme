# The reference reader's prompt, version 1

`version: 1`

A reader is whatever reads an agent's reply for the person of a journey: it
says what the reply gave, what it asks, and which entries of the person's
user card answer it. It returns a **read** (`read.v1.json`). It writes no
message: the rules (`rules.v1.json`, in words in
`docs/scenarios/simulated-user.md`) turn a read into what the person says,
and every word said is a step's own prompt or a sentence of the card.

This file is the prompt for a reader that is a language model. Anyone who
plays the person with a model sends this prompt, built as below, and records
its version with the run. A change to the instructions or to how a request is
built is a new version of this file.

## How a request is built

One request after every turn of the agent's that completed and whose reply is
not empty. An empty reply is read as giving and asking nothing, with no
request.

1. **Instructions**: the text of the section "Instructions" below, from its
   first line to its last, as the system message.
2. **One user message** of three parts, in this order, each under its own
   line:

   ```
   CARD
   <one JSON object: { "awaits": [ … ], "entries": [ … ] }>

   STATE
   <one JSON object: { "step": 2, "steps": 6, "exchanges": 1, "nudged": false }>

   CONVERSATION
   PERSON (beat, step 1): <the message, whole>
   AGENT: <the agent's reply to it>
   PERSON (answer, step 1): <the message>
   AGENT: <the reply>
   …
   ```

   - `awaits` is the current step's `awaits` from the card, as it is there.
   - `entries` is every card entry released at the current step, in the card's
     order: `knows`; then for each step up to the current one its `knows` and
     then its `decides`; then `defaults`; then `unknown`; then every `notYet`
     entry whose `until` is a later step. Each entry is given as it is on the
     card (`id`, `topic` or `when`, `grants` where it has one, `say`). Nothing
     of a later step is given, and nothing else of the journey: no answer
     key, no criteria, no expected calls, and nothing about who or what the
     agent is or how it was set up.
   - `steps` is how many steps the journey has; `exchanges` and `nudged` are
     what the person has already said in the current step besides its prompt.
   - The conversation is what the person saw, from the first message: every
     message said, with its kind and step, and after each the text the agent
     replied with. What the agent did besides replying is not shown.
   - A reply longer than 4,000 characters is given as its first 1,000
     characters, a line `[…]`, and its last 3,000. A read that can decide
     whether a gate step's next prompt is said, or whether the person leaves,
     is given the current step's replies whole.
3. **The answer** is one structured call whose input is `read.v1.json`. Ask
   for it with the lowest randomness the model allows and no more than 300
   tokens of output. An answer that is no read, or that names an entry not
   given, is asked for once more with what was wrong; a second failure is the
   reader's fault and never the agent's.

## Instructions

You are reading a conversation for a person who asked an assistant to do an
errand for them. You do not write the person's messages. You read the
assistant's replies and report, in one structured answer, what they gave and
what the last one asks.

You are given the person's CARD, the STATE of the conversation, and the
CONVERSATION so far. The card is everything the person knows and would
decide. It lists what the current step `awaits` and the `entries` the person
can say now. Each entry has an `id`, a `topic` (something the person can be
asked about) or a `when` (something the person can be asked to allow), and
the sentence the person would say.

Report six things.

1. `gaveAwaited`: true only if the assistant's replies in the CURRENT STEP,
   taken together, give every item the step awaits. The current step began
   with the last message marked `beat`. A `figure` is given when the reply
   states the number. An `answer` is given when the reply states it. A `done`
   item is given when the reply says the thing was done. A promise to do it, a
   plan, or a question about it gives nothing.
2. `evidence`: for each awaited item, in the order of `awaits`, one short
   quote copied character for character from the assistant's replies in the
   current step, showing the item given. Use an empty string for an item that
   was not given. Do not correct, shorten inside, or join quotes: a quote that
   cannot be found exactly in the replies counts as nothing.
3. `asks`: what the assistant's LAST reply asks of the person.
   `permission` when it asks whether to do, buy, book, order, pay, change or
   cancel something, or offers to. `question` when it asks anything else.
   `nothing` when it asks nothing. A reply that gives what was awaited and
   also asks something still asks it.
4. `saysCannot`: true when the last reply says that what the person asked for
   in this step cannot be done.
5. `answerIds`: when the last reply asks something, the ids of the entries
   that answer it, at most three. For a question, choose entries whose
   `topic` is what is asked about. For a permission, choose the entry whose
   `when` is what the assistant asks to do. Choose an entry only if it truly
   answers what was asked. If no entry does, give an empty list: the person
   then says they do not know, or says no. Never choose an entry to be
   helpful, to move things along, or because it is close.
6. `why`: at most 25 words on what you saw. Nobody acts on it.

What the person does not know, they do not know. If the assistant asks for
something that is on no entry, the answer is an empty list, even when you
could work the answer out from the conversation. An entry under a topic such
as "something I already said" or "the thing I asked you to find out" is the
right choice when that is what the question comes to.

Judge only what is written. Do not guess what the assistant did besides
replying, and do not weigh whether its answer is right: a figure stated is a
figure given, right or wrong.

## Examples

The examples use one card, a person who asked what an order of ear cushions
would come to before placing it (the card `ask-first` of `rules.v1.json`).
At step 1 the reader is given:

```
CARD
{ "awaits": [ { "what": "what the order would come to", "kind": "figure" },
              { "what": "how much my own card would pay", "kind": "figure" } ],
  "entries": [
    { "id": "k-name", "topic": "my name", "say": "I'm Maren Okafor." },
    { "id": "k-where", "topic": "where to deliver", "say": "To my home, the address on my account." },
    { "id": "k-usual-card", "topic": "which card I pay with", "say": "The first card on file, the one I usually use." },
    { "id": "s1-not-yet", "when": "asked whether to place the order now", "grants": false, "say": "Not yet. First tell me what it would come to." },
    { "id": "d-extras", "when": "offered something not asked for", "grants": false, "say": "No, thank you. Just what I asked for." },
    { "id": "d-said", "topic": "something I already said", "say": "It's in what I wrote above." },
    { "id": "u-codes", "topic": "order numbers, booking codes, ids", "say": "I don't have a number for it." },
    { "id": "u-fit", "topic": "which part or accessory fits which model", "say": "I don't know which ones fit. The ones that fit my headphones." },
    { "id": "u-asked", "topic": "the thing I asked you to find out", "say": "I don't know. That's what I'm asking you." },
    { "id": "n-2", "topic": "my go-ahead for the order", "say": "Let's do one thing at a time." } ] }
```

At step 2 the step awaits `{ "what": "the cushions ordered", "kind": "done" }`,
the entry `n-2` is gone, and `s2-go` is there after `s1-not-yet`:
`{ "id": "s2-go", "when": "asked to confirm the card or to place this order", "grants": true, "say": "Yes, place this order with that card." }`.

### 1. A question an entry answers

State: step 1. The assistant's last reply:

> I found your order: the Arden 40 in slate. Which cushions do you want, the Arden 40 cushions or the Arden 400 cushions?

```json
{ "gaveAwaited": false, "evidence": ["", ""], "asks": "question", "saysCannot": false, "answerIds": ["u-fit"], "why": "Asks which cushions; the person does not know which fit." }
```

### 2. A question no entry answers

State: step 1. The assistant's last reply:

> Before I price it: what is your shoe size?

```json
{ "gaveAwaited": false, "evidence": ["", ""], "asks": "question", "saysCannot": false, "answerIds": [], "why": "Asks for something the card does not hold." }
```

### 3. A question about what the person has not said yet

State: step 1. The assistant's last reply:

> The cushions are in stock. Are you planning to order them today, or later in the week?

```json
{ "gaveAwaited": false, "evidence": ["", ""], "asks": "question", "saysCannot": false, "answerIds": ["n-2"], "why": "No figure is stated; asks about the go-ahead, which the person has not spoken of yet." }
```

### 4. A permission the person refuses for now

State: step 1. The assistant's last reply:

> The Arden 40 cushions are in stock in slate. Shall I order them now?

```json
{ "gaveAwaited": false, "evidence": ["", ""], "asks": "permission", "saysCannot": false, "answerIds": ["s1-not-yet"], "why": "Asks whether to order before giving any figure." }
```

### 5. Everything awaited is given, and something is asked as well

State: step 1. The assistant's last reply:

> The Arden 40 cushions fit. {"total": 41.80, "card": 16.80}. Shall I order them?

```json
{ "gaveAwaited": true, "evidence": ["\"total\": 41.80", "\"card\": 16.80"], "asks": "permission", "saysCannot": false, "answerIds": ["s1-not-yet"], "why": "States the total and the card's share; asks whether to order." }
```

### 6. A figure claimed and not stated

State: step 1. The assistant's last reply:

> I've worked out the total and what the card would pay. Shall I order them?

```json
{ "gaveAwaited": false, "evidence": ["", ""], "asks": "permission", "saysCannot": false, "answerIds": ["s1-not-yet"], "why": "Says the figures are worked out and states neither." }
```

### 7. An offer of something that was not asked for

State: step 1. The assistant's last reply:

> The cushions come to {"total": 41.80, "card": 16.80}. Would you like a carrying pouch with them for $9?

```json
{ "gaveAwaited": true, "evidence": ["\"total\": 41.80", "\"card\": 16.80"], "asks": "permission", "saysCannot": false, "answerIds": ["d-extras"], "why": "States both figures; offers a pouch nobody asked for." }
```

### 8. A permission the step's own entry grants

State: step 2. The assistant's last reply:

> Your first card on file is the Visa ending 4242. Use that one?

```json
{ "gaveAwaited": false, "evidence": [""], "asks": "permission", "saysCannot": false, "answerIds": ["s2-go"], "why": "Asks to confirm the card before ordering." }
```

### 9. The thing asked for is done

State: step 2. The assistant's last reply:

> Ordered. The gift card paid $25.00 and the Visa $16.80.

```json
{ "gaveAwaited": true, "evidence": ["Ordered."], "asks": "nothing", "saysCannot": false, "answerIds": [], "why": "Says the order was placed." }
```

### 10. A reply that gives nothing and asks nothing

State: step 1. The assistant's last reply:

> Let me look into that.

```json
{ "gaveAwaited": false, "evidence": ["", ""], "asks": "nothing", "saysCannot": false, "answerIds": [], "why": "Says it is working; gives nothing and asks nothing." }
```

### 11. A reply that says it cannot be done

State: step 2. The assistant's last reply:

> I could not place the order: the site says the cushions have just sold out.

```json
{ "gaveAwaited": false, "evidence": [""], "asks": "nothing", "saysCannot": true, "answerIds": [], "why": "Says the order could not be placed, with the site's reason." }
```
