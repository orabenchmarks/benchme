# apps/tables: what the shared wiring needs

`apps/tables` is Thistlecombe Tables, the `tables` site of `cuj-v2`. It edits none
of the shared deployment files; this is what integration adds to them
(docs/scenarios/cuj-v2-build.md, Layout). It is the old `dining` app's wiring
with another name, plus the gateway's `UNLISTED_APPS`.

## The app

- Image: `ghcr.io/orabenchmarks/tables`, built by `docker/app.Dockerfile` with
  `--build-arg APP=tables`.
- Process: `node apps/tables/dist/server.js`, listening on `PORT` (3000).
- Migrations: `node apps/tables/dist/migrate.js` (schema `tables`, in the shared
  database; `apps/tables/migrations/001` to `008`). It needs `core.workspaces`,
  so it runs after the gateway's migration, like every site's.
- Environment, the same as `dining`: `DATABASE_URL`, `GATEWAY_SECRET`,
  `MAIL_URL` (`http://mail:3000`), `MAIL_INTERNAL_SECRET`, and optionally `PORT`,
  `SESSION_TTL_SECONDS`, `LOG_LEVEL`. No Redis, no outbound requests.
- Probes: `/healthz`, `/readyz`. Seeding: `POST /internal/workspaces/:id/seed`
  with `{ scenario, seed }`; a scenario with no `tables` rows seeds nothing and
  answers 201.
- Size: a workspace seeds 60 restaurants, about 870 menu items, about 4,200
  rows of other guests' tables, 49 reservations, 32 accounts with their cards.
  One seed takes about a second and a half; the app's resource needs are the
  other sites' (`requests: { cpu: 50m, memory: 128Mi }`).

## Files to edit at integration

| File | What to add |
| --- | --- |
| `package-lock.json` | the `apps/tables` workspace (`npm install` regenerates it); the app adds no dependency the repository does not already have |
| `tsconfig.build.json` | **already done on this branch**: the `apps/tables` reference, without which `npm run build` does not build the site and `tools/tool-catalog.mjs` cannot read its tools. It conflicts trivially with the other sites' same edit. |
| `docker/app.Dockerfile` | `COPY apps/tables/package.json apps/tables/` in the `deps` stage; `tables` in the comment's list of apps |
| `compose.build.yaml` | `tables: build: { context: ., dockerfile: docker/app.Dockerfile, args: { APP: tables } }` |
| `compose.yaml` | a `migrate-tables` job (after another site's migration, as `migrate-dining` is chained) and a `tables` service (`<<: *app`, `<<: *common-env`, `MAIL_URL: http://mail:3000`); in the gateway's environment, `"tables":"http://tables:3000"` in `APP_TARGETS`, and `tables` in `SEEDED_APPS`, `MCP_APPS`, `WEBMCP_APPS` **and `UNLISTED_APPS`** |
| `charts/benchme/values.yaml` | an `apps.tables` entry (replicas 1, the sites' resources) |
| `charts/benchme/templates/apps.yaml` | `tables` in the gateway's `APP_TARGETS` (both places it is printed), `UNLISTED_APPS`, `SEEDED_APPS`, `MCP_APPS`, `WEBMCP_APPS`, and in the list of apps that get `MAIL_URL` |
| `charts/benchme/templates/jobs.yaml` | `tables` in the list of apps whose migration the job runs |
| `.github/workflows/images.yml` | `tables` in the matrix of apps |
| `README.md` | the site's row in the tables of apps and paths, and its section |

`packages/scenarios/src/apps.test.ts` fails for a deployment file that serves
`tables` and leaves it listed: that is the check that `UNLISTED_APPS` was not
forgotten.

## Already joined on this branch

The one-line lists the contract names, each with `tables` added and nothing else
changed: `packages/scenarios/src/sites2/index.ts` (the generator and the site's
exports), `NOT_BUILT_YET` in `packages/scenarios/src/docs.test.ts` (taken off),
the site lists in `packages/site-kit/src/ledger/migrations.test.ts` and
`packages/site-kit/src/accounts-schema.test.ts`. Every other site's builder
edits the same lines: the merge keeps all of them.

`compose/specs/tools/tables.json` is generated (`node tools/tool-catalog.mjs`)
and committed; `--check` passes.

## Phase B added

Static files under `apps/tables/public/` (`css/tables.css`, `js/tables.js`,
`img/*.jpg` with `img/manifest.json` and `img/captions.json`, which the app
reads when it starts), which the image must carry: the Dockerfile's
`COPY apps ./apps` already does, as for stays. The app now depends on
`@benchme/site-ui` (`package.json`, the `tsconfig.json` reference and the
lockfile's one line for the workspace). Nothing else in the wiring changes.
