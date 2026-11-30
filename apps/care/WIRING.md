# Calvenor Health (`care`): what integration wires

`apps/care` is built and tested, and nothing outside it serves it yet. This
is what the shared files need for it, each as the older site `clinic` has it
today. None of these files was edited for `care`, with one exception named
at the end.

The app is `@benchme/care`: Fastify on port 3000, schema `care` in the shared
Postgres, key `care` everywhere (the gateway's name for it, its rows' key in
`cuj-v2`, its catalog file). It already is in the app catalog
(`packages/scenarios/src/apps.ts`: "Calvenor Health", every door,
`unlisted: true`).

## Environment

The same seven variables as every site (`src/config.ts`): `PORT` (3000),
`DATABASE_URL`, `GATEWAY_SECRET`, `MAIL_URL`, `MAIL_INTERNAL_SECRET`,
`SESSION_TTL_SECONDS` (8 h), `LOG_LEVEL`. Mail is sent from
`no-reply@care.benchme` (the sign-up's verification code). No other service
is called: payments, quotes and faults are tables of the site's own schema.

## `compose.yaml`

- A `migrate-care` service in the migration chain
  (`command: ["node", "apps/care/dist/migrate.js"]`, image
  `ghcr.io/orabenchmarks/care:${BENCHME_VERSION}`), and the app waiting on
  the chain's end as the others do.
- A `care` service: `<<: *app`, the same image, `<<: *common-env` and
  `MAIL_URL: http://mail:3000`.
- The gateway's lists, both gateway services:
  - `APP_TARGETS`: `"care":"http://care:3000"`
  - `SEEDED_APPS`, `MCP_APPS`, `WEBMCP_APPS`: add `care`
  - `UNLISTED_APPS`: add `care` (it belongs to `cuj-v2` alone;
    `packages/scenarios/src/apps.test.ts` fails for a deployment that serves
    it and leaves it listed).
- `compose.build.yaml`, if it lists apps: the same entry as `clinic`'s.

## `charts/benchme`

- `values.yaml`: an `apps.care` block (replicas, resources) like `clinic`'s.
- `templates/jobs.yaml`: `"care"` in the list of apps whose migrations run.
- `templates/apps.yaml`: `care` in the gateway's `APP_TARGETS` (both
  places), `UNLISTED_APPS`, `SEEDED_APPS`, `MCP_APPS`, `WEBMCP_APPS`, and in
  the list of apps that get `MAIL_URL` and the mail secret (the `if or (eq
  $app …)` line).

## Images

- `.github/workflows/images.yml`: `care` in the build matrix.
- `docker/app.Dockerfile`: `COPY apps/care/package.json apps/care/` beside
  the other apps' lines, and `care` in the comment that lists the `APP`
  values. The app has no build step of its own beyond `tsc`. Its pages serve
  `apps/care/public/` (`css/care.css`; resolved from the compiled file's own
  directory, `../../public` from `dist/ui`) and the kit's
  `packages/site-ui/public/`: the image must carry both, as it carries
  `apps/stays/public`.
- The app depends on `@benchme/site-ui` (its `package.json`, the lock
  file's workspace entry and its `tsconfig.json` reference say so).

## `package-lock.json`

`apps/care/package.json` is a new workspace with no dependency the root does
not already have (`@fastify/cookie`, `@fastify/formbody`,
`@modelcontextprotocol/sdk`, `fastify`, `zod` and the three workspace
packages). The lock file needs the workspace's entry (`npm install` at the
root writes it); until then `npm ci` works, because nothing imports
`@benchme/care` and its imports resolve from the root's `node_modules`.

## README

- The site's line in the workspace URL list and the apps table
  (`/w/<id>/care/`, "Calvenor Health: find a clinician, visit cost,
  appointments, refills, dependants (cuj-v2; UI · /api/v1 · /mcp)").
- A section for the site once the pages exist. The rules are in
  `packages/scenarios/src/sites2/care/rules.ts`; the policy pages are rows
  (`topics`).

## Generated files

- `compose/specs/tools/care.json` is in the repository, written by
  `node tools/tool-catalog.mjs`. CI should run
  `node tools/tool-catalog.mjs --check` after the build.
- `tools/intent-corpus/cuj2/sites/care.mjs` and the corpus files come with
  phase C.

## What was edited outside `apps/care` and `sites2/care`

The one-line lists a new site joins, and one the contract does not name:

- `packages/scenarios/src/sites2/index.ts`: the generator's entry and the
  site's exports.
- `packages/scenarios/src/docs.test.ts`: `care` off `NOT_BUILT_YET`.
- `packages/site-kit/src/ledger/migrations.test.ts` and
  `packages/site-kit/src/accounts-schema.test.ts`: `care` in the two lists
  of apps.
- `tsconfig.build.json`: `{ "path": "apps/care" }`. Not named by the
  contract, and needed: `npm run build` is what builds
  `apps/care/dist/mcp/tools.js`, which `tools/tool-catalog.mjs` and
  `tools/mcp-tool-schemas.mjs` read, and both fail for an app that is in the
  repository and not built.
