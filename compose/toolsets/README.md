# Toolsets kept as files

A folder here is one toolset, named `<name>@<version>`; a file in it, `<site>.json`, is that toolset for one site: another
toolset of the same site with its words changed (names, titles, descriptions, arguments, the pages that register a tool,
or a tool left out). The six cuj-v2 sites read this directory when they start (`BENCHME_TOOLSETS_DIR`, which the compose
files point here) and publish what they find beside the toolsets their code has.

    compose/toolsets/plain-words@1/stays.json      →   mint a workspace with  { "toolset": { "stays": "plain-words@1" } }

Nothing is here by default: a deployment serves the toolsets the sites' code has (`native@1`, and `common@1` where a
site has it). The file's format, what it can and cannot change, and a worked example are in
[docs/toolsets.md](../../docs/toolsets.md); the example is `docs/toolsets/examples/terse@1/stays.json`.

A file that cannot be read as a toolset stops the site at start-up, saying what to change: a deployment never serves half
of what its files say.
