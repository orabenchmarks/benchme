# apps/air: what the shared wiring needs

Tallowmere Air (`air`) is built like the other sites: one image from `docker/app.Dockerfile` with `APP=air`, a
migrate job, and a service on port 3000 behind the gateway. Nothing below is done yet: these are the shared files a
site's builder does not edit (docs/scenarios/cuj-v2-build.md, Layout). Each line names the file and what to add,
by the entry `flights` already has there.

## Already done on this branch (shared one-line lists)

| File | Change |
| --- | --- |
| `packages/scenarios/src/sites2/index.ts` | `airSite` in `SITE_GENERATORS`, and `export * from "./air/index.js"` |
| `packages/scenarios/src/docs.test.ts` | `air` taken off `NOT_BUILT_YET` |
| `packages/site-kit/src/ledger/migrations.test.ts` | `air` in the list of sites that keep a ledger |
| `packages/site-kit/src/accounts-schema.test.ts` | `air` in the list of apps with sign-ups |
| `tsconfig.build.json` | a reference to `apps/air`, so `npm run build` builds it and `tools/tool-catalog.mjs` finds `apps/air/dist/mcp/tools.js`. Not on the contract's list of a site's files; without it the catalog tool fails for a site that is in the repository. Each site adds its own line here: expect a trivial conflict at integration. |

`compose/specs/tools/air.json` is generated (`node tools/tool-catalog.mjs`) and committed.

## To do at integration

| File | What to add |
| --- | --- |
| `package-lock.json` | the `apps/air` workspace (`npm install` at the root). It has no dependency the lock does not already hold: `@benchme/core`, `@benchme/scenarios`, `@benchme/site-kit`, `@fastify/cookie`, `@fastify/formbody`, `@modelcontextprotocol/sdk`, `fastify`, `zod`. |
| `docker/app.Dockerfile` | `COPY apps/air/package.json apps/air/` among the others, and `air` in the header comment's list of `APP` values. The runtime stage already copies the whole app directory (`dist/`, `migrations/`, `public/`: the pages' stylesheets, script and photographs, about 3 MB). |
| `compose.build.yaml` | `air: build: { context: ., dockerfile: docker/app.Dockerfile, args: { APP: air } }` |
| `compose.yaml` | a `migrate-air` job (`node apps/air/dist/migrate.js`) in the migration chain; an `air` service like `flights` (`<<: *app`, `MAIL_URL: http://mail:3000`); in the gateway's environment: `"air":"http://air:3000"` in `APP_TARGETS`, and `air` in `SEEDED_APPS`, `MCP_APPS`, `WEBMCP_APPS` **and `UNLISTED_APPS`** (`packages/scenarios/src/apps.test.ts` fails for a file that serves it and leaves it listed) |
| `charts/benchme/templates/jobs.yaml` | `"air"` in the migrate job's list of apps |
| `charts/benchme/templates/apps.yaml` | `air` in the gateway's `APP_TARGETS`, `SEEDED_APPS`, `MCP_APPS`, `WEBMCP_APPS`, `UNLISTED_APPS`; `(eq $app "air")` in the condition that gives an app its `MAIL_URL` |
| `charts/benchme/values.yaml` | an `air:` block (`replicas: 1`, the same resources as `flights`; see Memory below) |
| `.github/workflows/images.yml` | `air` in the matrix of apps |
| `README.md` | the site in the tables of apps and paths (`/w/<id>/air/`, cuj-v2) |

## What the app reads

The same environment as `flights` (`apps/air/src/config.ts`): `PORT` (3000), `DATABASE_URL`, `GATEWAY_SECRET`,
`MAIL_URL`, `MAIL_INTERNAL_SECRET`, `SESSION_TTL_SECONDS`, `LOG_LEVEL`. It sends sign-up mail as
`no-reply@air.benchme`. No Redis, no outbound requests.

## Database

Schema `air`, created by `apps/air/migrations` (`001_air.sql`, then the kit's ledger, ledger subject, verification
attempts, payments, quotes, faults and profiles, each with the kit's text). The migrate job runs
`node apps/air/dist/migrate.js` after the gateway's (tenant tables reference `core.workspaces`).

## Memory and start-up

The schedule is not in Postgres: it is generated from (scenario, seed) on first use and kept in the process, up to
six (scenario, seed) pairs, a few megabytes each (about 11,000 departures). Generating one takes about 50 ms.
`requests.memory: 128Mi` is enough for the corpus's one seed; a deployment that serves many seeds at once wants
256Mi. Seeding a workspace hashes 32 passwords and takes about a second.

## Doors

Pages (the whole site: home, results, the booking flow, my trips and a trip's changes, status, help and policy
pages, the account and the kit's sign-in pages; `docs/NOTES.md`, Phase B, lists them), REST (`/api/v1/…`), MCP (`/mcp`, with sessions), WebMCP (the pages register the tools of their kind). The seed
route is `POST /internal/workspaces/:id/seed`, as on every site; the verifier reads the ledger at the kit's route.
