# Wiring `market` (Halden Audio) into the stack

What the shared files need for this app. None of them is edited on the site's branch (except the two
noted at the end); this is the list for whoever integrates.

## The app

- Service name and gateway key: `market`. Port 3000. Image `ghcr.io/orabenchmarks/market`.
- Entrypoints: `node apps/market/dist/server.js` (the app), `node apps/market/dist/migrate.js`
  (migrations; schema `market`, eight files under `apps/market/migrations`).
- Environment, the same as the older sites': `PORT`, `DATABASE_URL`, `GATEWAY_SECRET`, `MAIL_URL`,
  `MAIL_INTERNAL_SECRET`, `SESSION_TTL_SECONDS`, `LOG_LEVEL`. Nothing else: the payments are the
  kit's test cards, no payment provider is called.
- Mail: the sign-up code is sent from `no-reply@market.benchme` through `MAIL_URL`.
- Static files: served by the UI kit's asset route (`registerSiteAssets`), nothing else to mount:
  `apps/market/public/{css,js,img}` at `/assets/…` (41 photographs, `manifest.json` never served) and
  `packages/site-ui/public/{css,js,fonts}` at `/assets/kit/…`, both resolved from the compiled modules'
  own paths. The app depends on `@benchme/site-ui` (its `package.json`, `tsconfig.json`, and the one
  line in `package-lock.json`); the image's `deps` stage needs `COPY packages/site-ui/package.json
  packages/site-ui/` if `stays` has not already added it (`apps/stays/WIRING.md`). No
  `@fastify/static`.
- Seeding: `POST /internal/workspaces/:id/seed` with `{ scenario, seed }`, as every site. It seeds
  from `cujV2.generate(seed).market`; a scenario without a `market` key seeds nothing and answers 201.
  Seeding a workspace takes about a second (32 accounts' passwords are hashed).
- Ledger: `GET /internal/workspaces/:id/ledger` (the kit's route), entity types listed in
  `apps/market/src/db/ledger.ts`.

## Files to edit at integration

| File | What |
| --- | --- |
| `package-lock.json` | The workspace entry for `@benchme/market` (`npm install --package-lock-only`). Until then `npm ci` on a fresh checkout of this branch reports the lock out of date; the app needs no package the lock does not already have. |
| `docker/app.Dockerfile` | `COPY apps/market/package.json apps/market/` in the `deps` stage, and `market` in the comment's list of `APP` values. |
| `compose.build.yaml` | `market: build: { context: ., dockerfile: docker/app.Dockerfile, args: { APP: market } }`. |
| `compose.yaml` | A `migrate-market` job in the migration chain (`command: ["node", "apps/market/dist/migrate.js"]`), and a `market` service like `sports` (`<<: *app`, `<<: *common-env`, `MAIL_URL: http://mail:3000`). |
| `compose.yaml`, gateway | `"market":"http://market:3000"` in `APP_TARGETS`; `market` in `SEEDED_APPS`, `MCP_APPS`, `WEBMCP_APPS` **and `UNLISTED_APPS`** (`packages/scenarios/src/apps.test.ts` fails for a file that serves it and leaves it listed). |
| `charts/benchme/templates/apps.yaml` | The same five lists; `market` in the `MAIL_URL` condition. |
| `charts/benchme/templates/jobs.yaml` | `"market"` in the list of apps whose migrations the job runs. |
| `charts/benchme/values.yaml` | A `market:` block (`replicas: 1`, the sites' usual requests and limits). |
| `.github/workflows/images.yml` | `market` in the build matrix. |
| `README.md` | The site in the tables of sites and tool catalogs. |

## Already done on this branch, because the build and the tests need them

- `tsconfig.build.json`: a reference to `apps/market`. Without it `npm run build` does not compile
  the app, and `node tools/tool-catalog.mjs --check` then fails for a site that is in the repository
  and not built. The contract's list of shared files left for integration does not name this one.
- The one-line lists a new site joins: `packages/scenarios/src/sites2/index.ts` (the generator and
  the exports), `NOT_BUILT_YET` in `packages/scenarios/src/docs.test.ts`, the sites in
  `packages/site-kit/src/ledger/migrations.test.ts` and `packages/site-kit/src/accounts-schema.test.ts`.
- `compose/specs/tools/market.json`, written by `node tools/tool-catalog.mjs`.

## Checks to run after wiring

```
npm run build
node tools/tool-catalog.mjs --check
node tools/mcp-tool-schemas.mjs
DATABASE_URL=… npx vitest run apps/market packages/scenarios/src/sites2/market
```

The verifier reads this site at `/api/v1/…` (the paths and field names are in
`apps/market/docs/NOTES.md`); its app key in a check is `market`.
