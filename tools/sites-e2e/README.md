# sites-e2e — the cuj-v2 sites in a real browser

Playwright checks of the sites built on the UI kit (`packages/site-ui`), run in Chromium against a stack that is
already up. Not an npm workspace: it has its own `package.json`, like `tools/shops-e2e`.

```
npm run build                                          # at the root: the tests read the scenarios' rows and the sites' tools from dist
DATABASE_URL=postgres://… node tools/dev-site.mjs market air stays tables tickets care --port 18100     # the stack, in another shell
cd tools/sites-e2e && npm install && npx playwright install chromium     # once
BASE=http://localhost:18100 npx playwright test
```

Chromium is started with `--enable-features=WebMCP` (`playwright.config.ts`), so a page's tools are in the browser's
own registry and `page.webmcp` reads them. That needs Playwright 1.64 or later and the Chromium it installs (159 or
later); `package.json` pins the version.

`BASE` is the stack's gateway; `OPERATOR_KEY` the key it mints workspaces with (the dev stack's by default); `SEED`
the scenario's seed (4242). Every test mints a workspace of its own. Playwright writes under `OUT_DIR`
(default `<tmp>/sites-e2e`), never into the checkout.

| Spec | What it proves |
| --- | --- |
| `webmcp-native.spec.ts` | The sites' WebMCP door against the browser's own WebMCP, for all six sites (`SITES=stays,market` for some). On a page of every kind a site has, the tools the browser lists (`page.webmcp.tools()`) are exactly the ones the site's catalog (`compose/specs/tools/<site>.json`) gives that kind and the site-wide ones, each with its annotations (a read only reads, a commit is consequential). One journey per site, driven only by page navigation and the page's own tools (`page.webmcp.callTool()`: sign in, read, quote or hold, commit, undo), leaves the same answers, the same rows and the same ledger counts as the same journey through REST in a second workspace, every write stamped `webmcp`. What the proof knows of a site is one module in `native/sites/` (`native/proof.ts` is the contract). It fails when a page stops registering a tool or registers one its catalog does not give it. |
| `payments.spec.ts` | On Larchmere Stays, with scripts on and with scripts off: a saved card pays (the fields to type another card are never `required` while it is chosen, so the browser sends the form); a card typed in under "another card" pays; and "another card" with nothing typed is held back, by the browser with scripts on (the kit's `choices` script makes the fields required while that choice is chosen) or by the site with scripts off (the form again, with a plain message), with nothing booked. |
