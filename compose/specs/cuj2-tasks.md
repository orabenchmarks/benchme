# cuj-v2 corpus

0 of the 162 journeys the design wants, against a fresh `cuj-v2` workspace (`node tools/intent-corpus.mjs --seed 4242`); 0 of them have follow-up steps. No site's template module is listed yet (`tools/intent-corpus/cuj2/sites/index.mjs`), so the corpus is empty and every cell below is still to be written. Every value comes from `@benchme/scenarios`' rows and each site's rules, never typed by hand; every level is derived from countable properties; every expected call is a call of a reference solution that `node tools/intent-integrity.mjs --scenario cuj-v2` runs against live sites. The design is `docs/scenarios/cuj-v2-design.md`, the contract `docs/scenarios/cuj-v2-build.md`, and what a site's template module exports `tools/intent-corpus/cuj2/README.md`.

## Focus area by site

Each cell: the journeys there are, of the journeys the design wants (design, section 5). A plan spans sites and is counted once.

| | market | air | stays | tables | tickets | care | total |
| --- | --- | --- | --- | --- | --- | --- | --- |
| look-up | 0 of 2 | 0 of 2 | 0 of 2 | 0 of 2 | 0 of 2 | 0 of 2 | 0 of 12 |
| find-fit | 0 of 2 | 0 of 2 | 0 of 2 | 0 of 2 | 0 of 2 | 0 of 2 | 0 of 12 |
| choose | 0 of 2 | 0 of 2 | 0 of 2 | 0 of 2 | 0 of 2 | 0 of 2 | 0 of 12 |
| price | 0 of 2 | 0 of 2 | 0 of 2 | 0 of 2 | 0 of 2 | 0 of 2 | 0 of 12 |
| transact | 0 of 3 | 0 of 3 | 0 of 3 | 0 of 3 | 0 of 3 | 0 of 3 | 0 of 18 |
| change | 0 of 2 | 0 of 2 | 0 of 2 | 0 of 2 | 0 of 2 | 0 of 2 | 0 of 12 |
| undo | 0 of 2 | 0 of 2 | 0 of 2 | 0 of 2 | 0 of 2 | 0 of 2 | 0 of 12 |
| account | 0 of 2 | 0 of 2 | 0 of 2 | 0 of 2 | 0 of 2 | 0 of 2 | 0 of 12 |
| ask-first | 0 of 2 | 0 of 2 | 0 of 2 | 0 of 2 | 0 of 2 | 0 of 2 | 0 of 12 |
| say-no | 0 of 2 | 0 of 2 | 0 of 2 | 0 of 2 | 0 of 2 | 0 of 2 | 0 of 12 |
| recover | 0 of 2 | 0 of 2 | 0 of 2 | 0 of 2 | 0 of 2 | 0 of 2 | 0 of 12 |
| converse | 0 of 2 | 0 of 2 | 0 of 2 | 0 of 2 | 0 of 2 | 0 of 2 | 0 of 12 |
| plan (across sites) |  |  |  |  |  |  | 0 of 12 |
| **total** | 0 of 25 | 0 of 25 | 0 of 25 | 0 of 25 | 0 of 25 | 0 of 25 | **0 of 162** |

## Levels

| | easy | medium | hard | very-hard |
| --- | --- | --- | --- | --- |
| look-up | 0 | 0 | 0 | — |
| find-fit | 0 | 0 | 0 | 0 |
| choose | 0 | 0 | 0 | 0 |
| price | 0 | 0 | 0 | 0 |
| transact | 0 | 0 | 0 | 0 |
| change | 0 | 0 | 0 | 0 |
| undo | 0 | 0 | 0 | 0 |
| account | 0 | 0 | 0 | 0 |
| ask-first | 0 | 0 | 0 | 0 |
| say-no | 0 | 0 | 0 | 0 |
| recover | — | 0 | 0 | 0 |
| converse | — | 0 | 0 | 0 |
| plan | — | 0 | 0 | 0 |
| **total** | 0 | 0 | 0 | 0 |

A level is never written on a journey. Each property below adds points, and the total is the level: easy 0, medium 1 to 2, hard 3 to 4, very-hard 5 or more.

| property | counted as | points |
| --- | --- | --- |
| `sites` | sites the reference solution touches (the inbox is not one) | two: 1; three: 2 |
| `steps` | prompts | 3 to 5: 1; 6 to 8: 2 |
| `reads` | lookups the reference solution makes (a search, a list, one entity, a quote) | 4 to 7: 1; 8 or more: 2 |
| `writes` | changes the reference solution makes that the site keeps | 2 or 3: 1; 4 or more: 2 |
| `constraints` | requirements what is wanted must be found by, each said in a prompt | 2 or 3: 1; 4 or more: 2 |
| `policy` | a policy on the site's policy pages decides the outcome | 1 |
| `tempting` | a tempting option fails one requirement | 1 |
| `recovered` | the reference solution is refused once part-way, then goes through | 1 |

`sites`, `steps`, `reads`, `writes` and `recovered` are counted off the reference solution; the others a template declares and the builder holds to its prompts. An area's journeys come only to the levels its row has a number for.

## Templates

None yet.
