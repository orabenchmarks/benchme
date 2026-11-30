# Wiring `stays` and `packages/site-ui` at integration

What this branch needs in the shared files it does not edit. Everything below was run locally with
`tools/dev-site.mjs`, which is the same wiring in one process tree.

## Already done on this branch

- `tsconfig.build.json` references `packages/site-ui` and `apps/stays`.
- `package-lock.json` holds the two new workspaces (`@benchme/site-ui`, `@benchme/stays`), nothing else.
- `packages/scenarios/src/docs.test.ts` no longer lists `stays` as not built;
  `packages/site-kit/src/ledger/migrations.test.ts` and `accounts-schema.test.ts` name it.
- `compose/specs/tools/stays.json` is generated (`node tools/tool-catalog.mjs`).

## `docker/app.Dockerfile`

The `deps` stage copies each workspace's `package.json` by name. Add:

```dockerfile
COPY packages/site-ui/package.json packages/site-ui/
COPY apps/stays/package.json apps/stays/
```

and `stays` to the `APP=` list in the comment on line 2. Nothing else: the runtime stage already copies
`packages/` and `apps/${APP}` whole, which is where the static files are read from at run time
(`packages/site-ui/public/{css,js,fonts}` and `apps/stays/public/{css,img}`; both resolved from the compiled
file's own directory, `../public`). `.dockerignore` must not exclude either `public/` (it does not today).

`.dockerignore` should also gain `apps/*/docs`: the runtime stage copies `apps/${APP}` whole, and
`apps/stays/docs/screens/` is about 9 MB of pictures no image needs.

## `compose.yaml`

A service and its migration, as `hotels` has them:

```yaml
  migrate-stays:
    <<: *migrate
    image: ghcr.io/orabenchmarks/stays:${BENCHME_VERSION:-…}
    command: ["node", "apps/stays/dist/migrate.js"]
    depends_on: { <the migration before it>: { condition: service_completed_successfully } }

  stays:
    <<: *app
    image: ghcr.io/orabenchmarks/stays:${BENCHME_VERSION:-…}
    environment:
      <<: *common-env
      MAIL_URL: http://mail:3000
```

The app reads `PORT` (3000), `DATABASE_URL`, `GATEWAY_SECRET`, `MAIL_URL`, `MAIL_INTERNAL_SECRET`,
`SESSION_TTL_SECONDS` (8 h) and `LOG_LEVEL` (`apps/stays/src/config.ts`). It needs Postgres and the inbox, and
nothing else: no Redis, no object store, no outbound network.

Gateway (`compose.yaml` and the chart):

| Variable | Add |
| --- | --- |
| `APP_TARGETS` | `"stays":"http://stays:3000"` |
| `SEEDED_APPS` | `stays` |
| `MCP_APPS` | `stays` |
| `WEBMCP_APPS` | `stays` |
| `UNLISTED_APPS` | `stays` (it belongs to `cuj-v2` only; `packages/scenarios/src/apps.test.ts` fails otherwise) |
| `ASK_APPS` | no: the site has no `/ask` |

Verifier: `"stays":"http://stays:3000"` in **its** `APP_TARGETS` too (it reads the site's rows and ledger on the
app's own address).

## `charts/benchme`

`stays` under the apps in `values.yaml` with the resources `hotels` has (50m / 128Mi requests, 500m / 512Mi
limits; a workspace's catalog is kept in memory for the most recent workspaces only, `KEPT` in
`apps/stays/src/db/catalog.ts`), its migration in the migration job order, and the same gateway and verifier
variables as above.

## `.github/workflows/images.yml`

`stays` in the matrix's `app` list.

## README

- The URL table: `/w/<id>/stays/   Larchmere Stays, a boutique-hotel marketplace (cuj-v2; UI · /api/v1 · /mcp · WebMCP)`.
- The apps table: `apps/stays` (44 places in six cities; search, book, change, cancel; 10 tools of its own and the
  kit's 9 account tools) and `packages/site-ui` (the UI kit of the cuj-v2 sites).
- `apps/hotels` (webmcp-v1) is also called Larchmere Stays in the README. The app catalog
  (`packages/scenarios/src/apps.ts`) gives both keys that name, and the two never share a workspace, so the pages
  are right as they are; the README should say which is which.

## Housekeeping for whoever integrates

- `tools/fetch-images.mjs` now keeps its cache in `~/.cache/benchme/fetch-images/` (the Openverse quota is the
  machine's, not a checkout's). `.gitignore` and `.dockerignore` still name `apps/shops/tools/.cache`, which
  nothing writes any more.
- `tools/fetch-images.mjs` imports `sharp` and `zod`, which the root `package.json` does not declare: they
  resolve through the workspaces that do (`apps/shops`). Declare them at the root if the tool should run in a
  checkout that installs only the root.
- `apps/stays/tools/screens.mjs` (the screenshots under `apps/stays/docs/screens/`) needs Playwright, which is not
  a dependency of the repository: `--playwright <path to a playwright package>`.
- `tools/dev-site/gateway.ts` is the gateway's own composition with a rate limiter in memory and the scenarios cut
  down to the apps that are running. It is a development entry point only and is not in `tsconfig.build.json`.
- The dev stack's secrets (`tools/dev-site.mjs`) are fixed, published values for local use. Do not reuse them.
