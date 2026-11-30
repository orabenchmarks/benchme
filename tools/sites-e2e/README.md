# sites-e2e — the cuj-v2 sites in a real browser

Playwright checks of the sites built on the UI kit (`packages/site-ui`), run in Chromium against a stack that is
already up. Not an npm workspace: it has its own `package.json`, like `tools/shops-e2e`.

```
npm run build                                          # at the root: the tests read the scenarios' rows from dist
DATABASE_URL=postgres://… node tools/dev-site.mjs stays --port 18100     # the stack, in another shell
cd tools/sites-e2e && npm install && npx playwright install chromium     # once
BASE=http://localhost:18100 npx playwright test
```

`BASE` is the stack's gateway; `OPERATOR_KEY` the key it mints workspaces with (the dev stack's by default); `SEED`
the scenario's seed (4242). Every test mints a workspace of its own. Playwright writes under `OUT_DIR`
(default `<tmp>/sites-e2e`), never into the checkout.

| Spec | What it proves |
| --- | --- |
| `payments.spec.ts` | On Larchmere Stays, with scripts on and with scripts off: a saved card pays (the fields to type another card are never `required` while it is chosen, so the browser sends the form); a card typed in under "another card" pays; and "another card" with nothing typed is held back, by the browser with scripts on (the kit's `choices` script makes the fields required while that choice is chosen) or by the site with scripts off (the form again, with a plain message), with nothing booked. |
