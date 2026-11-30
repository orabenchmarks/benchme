# Orrowen (`tickets`): what integration needs

This app does not edit the shared wiring. Everything below is for whoever integrates `cuj2/tickets`: each item is
one more entry in a list that already has `cinema` in it, in the same shape.

## The app

| | |
| --- | --- |
| App key, schema, site id | `tickets` |
| Name (app catalog) | Orrowen |
| Port | `3000` (`PORT`) |
| Start | `node apps/tickets/dist/server.js` |
| Migrate | `node apps/tickets/dist/migrate.js` (schema `tickets`; needs the gateway's `core` schema first, as every site) |
| Doors | pages, `/api/v1/…`, `/mcp`, WebMCP on its pages |
| Seed | `POST /internal/workspaces/:id/seed` with `{ scenario, seed }`; seeds only for a scenario whose rows have `tickets` (cuj-v2), and answers 201 with nothing seeded for any other |
| Health | `/healthz`, `/readyz` |

Environment, the same as `cinema`'s:

| Variable | |
| --- | --- |
| `DATABASE_URL` | the shared Postgres |
| `GATEWAY_SECRET` | the gateway's signing secret |
| `MAIL_URL`, `MAIL_INTERNAL_SECRET` | the inbox app: verification codes, e-tickets, exchange and refund mails go through it |
| `SESSION_TTL_SECONDS` | optional, default 8 hours |
| `PORT`, `LOG_LEVEL` | optional |

It needs no Redis, no volume and no outbound network. It sends mail from `tickets@orrowen.example`.

The pages depend on `@benchme/site-ui` (in the app's `package.json`, the lock's `apps/tickets` entry and its `tsconfig.json` references) and serve `apps/tickets/public` (the stylesheets, the script, the display fonts and the venue photographs), which the image copies with the app as it does every site's: nothing is built for them.

## Lists to add `tickets` to

| File | Where |
| --- | --- |
| `package-lock.json` | `npm install` once at integration: the workspace `apps/tickets` (`@benchme/tickets`) is not in the lock yet, so `npm ci` in a clean checkout fails until it is. It adds no dependency the lock does not already have. |
| `tsconfig.build.json` | **already done on this branch** (`{ "path": "apps/tickets" }`): `npm run build` has to build the app for `tools/tool-catalog.mjs --check` to pass. The contract does not name this file among the lists a site's builder edits; keep or re-do the one line at integration. |
| `docker/app.Dockerfile` | `COPY apps/tickets/package.json apps/tickets/` in the deps stage, and the `APP` list in the header comment. Nothing else: no assets are built, and `apps/tickets/migrations` is copied with the app as every site's is. |
| `.github/workflows/images.yml` | `tickets` in the `app` matrix |
| `compose.yaml` | a `migrate-tickets` job (image `ghcr.io/orabenchmarks/tickets`, command `node apps/tickets/dist/migrate.js`) in the migration chain; a `tickets` service like `cinema`'s (`<<: *app`, `MAIL_URL: http://mail:3000`); and in the gateway's environment: `APP_TARGETS` (`"tickets":"http://tickets:3000"`), `SEEDED_APPS`, `MCP_APPS`, `WEBMCP_APPS` **and `UNLISTED_APPS`** (the app is `unlisted: true` in the catalog: `packages/scenarios/src/apps.test.ts` fails for a deployment file that serves it and leaves it listed) |
| `compose.build.yaml` | the build entry for the image, as `cinema`'s |
| `charts/benchme/values.yaml` | a `tickets:` block like `cinema:` |
| `charts/benchme/templates/jobs.yaml` | `"tickets"` in the migration list |
| `charts/benchme/templates/apps.yaml` | `tickets` in `APP_TARGETS` (both gateways' lists that carry sites), `UNLISTED_APPS`, `SEEDED_APPS`, `MCP_APPS`, `WEBMCP_APPS`, and in the `if or (eq $app …)` list of apps that get `MAIL_URL` |
| `README.md` | the apps table and the workspace URL list |

Already done on this branch, as the contract asks of a site's builder: `packages/scenarios/src/sites2/index.ts`
(the generator and the exports), `NOT_BUILT_YET` in `packages/scenarios/src/docs.test.ts`, and the lists in
`packages/site-kit/src/ledger/migrations.test.ts` and `packages/site-kit/src/accounts-schema.test.ts`. Those three
lists and `sites2/index.ts` are edited by every site's branch on the same lines: expect a conflict there and keep
every site.

## Generated files this branch owns

| File | Written by | Checked by |
| --- | --- | --- |
| `compose/specs/tools/tickets.json` | `node tools/tool-catalog.mjs` | `node tools/tool-catalog.mjs --check`, and `apps/tickets/src/tools.test.ts` |
| `apps/tickets/docs/situations.md` | `node apps/tickets/tools/situations-doc.mjs` | the same with `--check` |

Both are generated from built code: `npm run build` first.

## What a workspace costs here

Seeding one workspace is about 4,400 showings, 21 venues, 70 events, some 60 orders and 32 accounts: under half a
second of inserts for the site's own rows, and about two seconds for the kit's `seedPersonaAccounts` (32 password
hashes), which every cuj-v2 site pays alike. The seed route does both in one request.

## Tests

`DATABASE_URL=… npx vitest run apps/tickets packages/scenarios/src/sites2/tickets`. Each test file of the app seeds
a workspace of its own (`apps/tickets/vitest.config.ts` gives hooks a minute for it) and the files run one after
another. The app's tests import `@benchme/scenarios` and `@benchme/site-kit` as built packages, so a change to the
rules needs `npm run build` (or `npx tsc -b packages/scenarios`) before the app's tests see it.
