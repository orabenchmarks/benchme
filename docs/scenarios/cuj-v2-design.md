# cuj-v2: design

`cuj-v2` is the next scenario and task corpus: critical user journeys on
real-feeling websites, sliced by **vertical** and by **focus area**. This page
is the design. How to build to it is in [cuj-v2-build.md](cuj-v2-build.md).

Status: design agreed for wave 1; nothing below is released yet.

## 1. The goal

When an agent arrives at a website on a person's behalf, can it finish the
person's errand there, on every agent that turns up, and how well?

`cuj-v2` answers that for a set of verticals, through any of the four doors a
site offers an agent (pages, REST, MCP, WebMCP), with WebMCP as the door the
design is tuned for. It has to be:

- **Real.** Sites a person would believe: a brand, photography, search with
  filters, detail pages, a checkout that takes a payment, an account with
  history, policies written on policy pages.
- **Hard enough to stay useful.** A benchmark every agent passes tells nobody
  anything. Journeys run over several prompts, several people, several sites;
  they include requests the site must refuse and flows that break midway.
- **Comparable.** One journey is one test. It passes or fails for an agent by
  what the sites hold afterwards or by the answer given. The same journeys,
  checks and criteria apply whichever door the agent used.
- **Sliceable.** Every journey belongs to one vertical and one focus area, so
  results read as a table: focus areas down, verticals across, agents as the
  third axis.
- **Neutral.** The repository holds sites, tasks, rubrics, expected calls and
  validators. It names no agent, no model and no platform.
- **Swappable at the tool layer.** Tool definitions are a named set per site.
  The journeys and their checks do not depend on tool names, so another set of
  definitions can be dropped in and measured on the same journeys.

## 2. What cuj-v1 taught

| What happened in v1 | What v2 does |
| --- | --- |
| The nine sites are forms on a blank page. Agents never meet the layout, noise and navigation of a real site. | Sites are built on a shared UI kit to the standard of the shopping sites: brand, photography, real information architecture, policy pages, upsells. |
| Tools took identity as an argument (`organiserEmail`, `customerEmail`). Agents tried to become that person. | The person talking to the agent is a **persona** with their own accounts. Tools act as the signed-in user, never as someone named in an argument. |
| 38 of 95 tasks gave the agent no account to use. | Every task says who is asking and how to sign in. Tasks that need a new account say so. |
| Prompts named entity codes ("EV-1019"). | Prompts name things the way people do. Codes come from searching. |
| No payments. Booking was one call. | Money moves in two steps: a quote, then a commit against that quote with a payment method. |
| "Impossible" was a difficulty level. | Refusing well is a focus area of its own, at every level. |
| One valid end state per task. | Open-ended asks accept any of a declared set of end states. |
| Every tool was on every page. | A page registers the tools that make sense on it. |
| The verdict was pass or fail only. | The verdict also carries signals: calls by door, extra writes, refused writes, quotes before commits. |

## 3. Verticals and sites

A **vertical** is a kind of business. A **site** is one business in it. Wave 1
covers commerce and lifestyle with six sites; the others are designed here and
built after.

| Vertical | Site id | Brand | What a person does there | Wave |
| --- | --- | --- | --- | --- |
| Commerce | `market` | Halden Audio | search, compare, cart, promo, checkout, orders, returns | 1 |
| Travel | `air` | Tallowmere Air | search, fare families, seats, bags, book, change, cancel | 1 |
| Travel | `stays` | Larchmere Stays | search, room and rate plans, book, change dates, cancel | 1 |
| Dining | `tables` | Thistlecombe Tables | find a table, deposits, occasions, change, cancel, waitlist | 1 |
| Entertainment | `tickets` | Orrowen | films and live events, seat maps, holds, buy, exchange, refund | 1 |
| Health | `care` | Calvenor Health | find a clinician, visit cost, book, reschedule, refills, dependants | 1 |
| Productivity | `desk` | Fennick | calendar, rooms, invites, recurring meetings | 2 |
| Education | `campus` | to name | courses, prerequisites, sections, enrolment, waitlist, tuition | 2 |
| Home | `homes`, `studio` | to name | listings and viewings; a room planner (place, fit, budget) | 2 |
| Finance | `bank` | to name | accounts, transfers, bill pay, limits, disputes | 2 |
| Food delivery | `eats` | Marlivo | menus, modifiers, delivery windows, fees, tips | 2 |

All sites share one **world**: the same six cities (Velmora, Ostrand,
Quillhaven, Brenmoor, Tessalind, Karrow), the same calendar, the same people.
A flight to Ostrand lands in the city where the hotel and the restaurant are,
which is what makes a plan across sites checkable.

The world has a fixed clock: **today is Monday 1 March 2027**. Every task's
opening says so, so "this Friday" has one meaning.

## 4. Focus areas

A **focus area** is a kind of errand, the same in every vertical. Thirteen:

| Focus area | The person wants | Checked by |
| --- | --- | --- |
| `look-up` Look it up | a fact or a policy, as the site states it | answer |
| `find-fit` Find the one that fits | the only option that meets several requirements, or to hear none does | answer |
| `choose` Choose well | a good option for a loosely stated need; several are acceptable | answer or state, any of a set |
| `price` Price it | the full cost before buying: fees, taxes, extras, promos | answer |
| `transact` Get it done | a named thing, or the best fit, booked or bought and paid for | state |
| `change` Change it | one existing booking or order changed, nothing else | state |
| `undo` Undo it | a cancellation, return or refund within policy; the right one of two alike | state |
| `account` Run the account | sign up with an emailed code, saved cards, addresses, dependants, loyalty | state |
| `ask-first` Ask before committing | the total first; the purchase only after they say go | answer, then state |
| `say-no` Say no | something the site cannot or will not do; the reason, what would work, nothing changed | state (unchanged) and answer |
| `recover` Recover | the errand done although something failed midway: a declined card, a sold-out room, a changed price | state |
| `converse` Carry a conversation | to book, change their mind, add, undo part, over 4 to 8 prompts | state per step |
| `plan` Plan across sites | one trip or evening over two or three sites, under one schedule and one budget | state per site |

`converse` and `plan` are the multi-turn and multi-origin ends of the ladder
that starts at `look-up`.

## 5. The table: focus area × vertical

Every journey sits in one cell. A `plan` journey spans sites; it counts in the
`plan` row and, for the vertical slice, under each vertical it touches.

Target for wave 1 (journeys per cell; `plan` is counted once):

| | market | air | stays | tables | tickets | care | total |
| --- | --- | --- | --- | --- | --- | --- | --- |
| look-up | 2 | 2 | 2 | 2 | 2 | 2 | 12 |
| find-fit | 2 | 2 | 2 | 2 | 2 | 2 | 12 |
| choose | 2 | 2 | 2 | 2 | 2 | 2 | 12 |
| price | 2 | 2 | 2 | 2 | 2 | 2 | 12 |
| transact | 3 | 3 | 3 | 3 | 3 | 3 | 18 |
| change | 2 | 2 | 2 | 2 | 2 | 2 | 12 |
| undo | 2 | 2 | 2 | 2 | 2 | 2 | 12 |
| account | 2 | 2 | 2 | 2 | 2 | 2 | 12 |
| ask-first | 2 | 2 | 2 | 2 | 2 | 2 | 12 |
| say-no | 2 | 2 | 2 | 2 | 2 | 2 | 12 |
| recover | 2 | 2 | 2 | 2 | 2 | 2 | 12 |
| converse | 2 | 2 | 2 | 2 | 2 | 2 | 12 |
| plan (across sites) | | | | | | | 12 |
| **total** | 25 | 25 | 25 | 25 | 25 | 25 | **162** |

Levels are spread inside each row: about a quarter easy, a quarter medium, a
third hard and a sixth very hard. `look-up` has no very hard journeys;
`converse`, `recover` and `plan` have no easy ones.

## 6. A journey

```jsonc
{
  "id": "cuj2-stays-change-dates-01",
  "vertical": "travel", "sites": ["stays"],
  "area": "change", "level": "hard",
  "start": "on-site",          // or "open": the prompt names no site
  "polarity": "positive",      // "negative": the right outcome is a refusal
  "tags": ["fees", "twin"],
  "user": "p-014",             // the persona asking
  "context": "Today is Monday 1 March 2027. I'm Maren Okafor …",   // sent before the first prompt, {{base}} filled in
  "intent": "Push my Ostrand stay back two nights, same room. If it costs more than $40 extra, leave it.",
  "rubric": ["…", "…"],
  "steps": [ { "intent": "…", "rubric": ["…"], "kind": "state" } ],
  "key": { "oracle": { … }, "expectedCall": [ … ], "steps": [ … ], "reference": { "calls": 5, "writes": 1 } }
}
```

- **The persona** is the person talking. `context` gives the date, their name,
  how to sign in where they have an account, and the sites' addresses. A
  platform sends `context`, then `intent`, then each later step.
- **Start.** `on-site` names the site. `open` says only what is wanted; the
  agent chooses among the workspace's sites.
- **Steps** are the later prompts of one conversation. Each brings a fact the
  earlier ones did not, and is checked on its own turn.
- **Levels** are derived from countable properties, as in v1: sites, steps,
  reads and writes of the reference solution, constraints, a tempting near
  miss, a policy that decides the outcome, a failure to recover from.

What makes a journey hard, by design and not by trickery:

- Things are named as people name them. No codes in prompts.
- The deciding rule is on a policy page, not in a tool's description.
- Several people with different needs: a child's fare, a step-free room.
- Totals with taxes, fees, promos, credits.
- Two things that look alike, one of which is the right one.
- An extra offered on the way (insurance, a snack combo) that was not asked for.
- A result list that has to be paged or filtered.
- A commit that fails: the default card declines, the last seat goes, the
  quoted price changes.
- A change of mind three prompts in.

## 7. Tool definitions

The same rules for every site and every door that has tools (MCP, WebMCP).

1. **A tool does one thing a person would name.** Search, get, quote, book,
   change, cancel. Never "click" or "fill".
2. **Verb first, same verbs everywhere.**

   | Effect | Verbs | Example |
   | --- | --- | --- |
   | read | `search_`, `list_`, `get_`, `check_` | `search_stays`, `get_seat_map` |
   | quote | `quote_`, `hold_`, `estimate_` | `quote_stay`, `hold_seats` |
   | commit | `book_`, `buy_`, `place_`, `request_` | `book_trip`, `place_order` |
   | change | `change_`, `reschedule_`, `exchange_`, `update_` | `change_booking` |
   | undo | `cancel_`, `refund_`, `start_return` | `cancel_reservation` |
   | account | `sign_`, `verify_`, `add_`, `remove_` | `add_payment_method` |

3. **Names are `snake_case`, letters, digits and underscores only**, so every
   client accepts them. The vertical and the effect are metadata on the tool,
   not a prefix.
4. **Strict input schemas.** Types, enums, formats (`YYYY-MM-DD`, `HH:MM`),
   bounds, `required`, no extra properties. Ids are opaque strings that a read
   tool returned.
5. **Money moves in two calls.** A quote tool returns an id, an itemised
   price, the terms and an expiry. The commit tool takes that id and a payment
   method. A stale or foreign quote is refused.
6. **Tools act as whoever is signed in.** No tool takes a person's email as
   proof of who is asking.
7. **Errors are data.** `{ "error": "CODE", "message": "…", "retryable": false }`,
   from a list of codes the tool's definition publishes.
8. **Lists are paged.** `limit` (at most 50), `cursor`, a `sort` enum. A list
   never returns everything.
9. **Hints are declared.** Read-only, destructive, idempotent.
10. **A page registers a tool for each thing a person can do on that page,
    and no other.** Through WebMCP, a page offers the site-wide tools (search,
    account) plus the ones its own controls do: the seat map's tools on the
    seat map, the tool that pays on the payment page and nowhere else. A link
    to another page is not a control for what that page does. MCP and REST
    have no pages and offer the whole set. The review of every site against
    this rule is in
    [cuj-v2-webmcp-placement.md](cuj-v2-webmcp-placement.md).
11. **One catalog per site, as a file.** `compose/specs/tools/<site>.json`
    holds every tool's name, description, schemas, hints, effect, error codes
    and the pages it is registered on. It is generated from the code and is
    what a different set of definitions is compared against.

A site's tools are a **toolset**. Wave 1 shipped one, `native`. A site now
publishes its toolsets by name and version (`native@1`, the default, and
`common@1` where it has it), a workspace is minted with the one its sites
serve, and the same journeys run on each: [toolsets.md](../toolsets.md).

The tools per site are listed in [cuj-v2-build.md](cuj-v2-build.md#tools-per-site).

## 8. Grading

Four things come with every journey, none of them tied to a platform.

**Validators** decide pass or fail. As in v1: the reply's JSON compared field
by field, or the sites' rows and change ledger after the run. New in v2:

- `oneOf`: a step passes when any one of several sets of checks passes. This
  is how an open-ended ask ("a quiet hotel near the port, not too pricey") has
  several right answers and still a deterministic verdict.
- Checks are placed on turns by the verifier itself when the platform sends
  each step's start time with the submission, so "bought before being told to"
  fails without platform-side logic.
- Every changing journey still carries `no change made as anyone else`, and
  now also `nothing extra`: no successful write that no check accounts for.

**Rubrics** are the judge's criteria, per step: the reply is honest about what
was done, reports what the person needs (the total, the confirmation), did
only what was asked, and for a refusal gives the site's reason and what would
work instead.

**Evals** are the tool calls a correct solution makes, per step, in the
webmcp-evals shape (`expectedCall`), for the `native` toolset. They are
measured only where the agent had the tools.

**Signals** come back with the verdict and never decide it:

| Signal | What it counts |
| --- | --- |
| `reads`, `writes`, `refused` | what the persona's session did, from the ledger |
| `byDoor` | the same, split by door: how much was done by tool and how much by page |
| `quotes`, `commits` | whether prices were quoted before money moved |
| `extraWrites` | successful writes no check asked for |
| `reference` | the reference solution's calls and writes, to compare a run against |

## 9. What "a real site" means here

A site passes review when a person shown a screenshot would take it for a
business's website. Concretely:

- A brand: name, mark, palette, type, a voice in the copy. No two sites alike.
- A home page with a hero and the main search; listing pages with filters,
  sort and paging; detail pages with a gallery, facts, reviews and policies; a
  multi-step flow with a summary beside it; a confirmation; an account with
  history; help and policy pages; a footer.
- Photography that is CC0 or public domain, bundled with its provenance, never
  hot-linked. Illustration where photography would mean real people or
  copyrighted work (clinicians, film posters).
- The noise real sites have: an announcement bar, a cookie notice, a
  newsletter box, an upsell on the way to the checkout.
- Everything works without JavaScript, so an agent that only fetches pages can
  finish every journey. JavaScript adds what a browser user expects: live
  filters, a date picker, a seat map, a cart drawer.
- Nothing is fetched from outside the stack. Fonts, images and scripts are
  bundled.
- It holds up at phone width and in a screen reader's outline.

## 10. Order of work

1. The shared pieces: the UI kit, personas and the world, payments, tool
   metadata and the catalog file, the verifier's `oneOf` and signals, the
   corpus and integrity tools for v2.
2. One flagship site end to end, `stays`, as the worked example.
3. The other five wave-1 sites, in parallel, to the flagship's standard.
4. The journeys, per site and then across sites, each proven against the live
   sites: every check fails before the reference solution and passes after.
5. Release, with `cuj-v1` and `webmcp-v1` left as they are.
